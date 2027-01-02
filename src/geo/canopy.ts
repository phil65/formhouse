import { pointInPolygon } from '../house/plan.js'
import type { House, P2, Part } from '../house/schema.js'
import { closestOnSegment, interiorSample, obbOfRing, rotatePoint, simplifyRing } from './geom.js'
import { clamp, cleanPolygon, dist, pointsBounds, polygonArea, roundCm, roundMm, slugId } from './project.js'
import { drivingAngle, type Slab, station } from './pumps.js'
import { signNameOf } from './tenants.js'
import type { BuildHouseContext, GeoBuilding, ImportedHouse } from './types.js'

/** One that is mapped in parts is more than a slab on posts, and is built from those. */
export function isCanopy(building: GeoBuilding): boolean {
  if (building.parts?.length) return false
  const use = building.use?.trim().toLowerCase()
  return use === 'roof' || use === 'carport' || use === 'fuel'
}

function rim(ring: P2[]): P2[] {
  for (let tolerance = 0.04; ring.length > 200; tolerance *= 2) ring = simplifyRing(ring, tolerance)
  return ring
}

function nearEdge(point: P2, ring: P2[], margin: number): boolean {
  return ring.some((a, i) => dist(point, closestOnSegment(point, a, ring[(i + 1) % ring.length]!)) < margin)
}

function openGround(context: BuildHouseContext, ring: P2[], outline: P2[], holes: P2[][], local: (p: P2) => P2) {
  const [west, south, east, north] = pointsBounds(ring)
  const neighbours = context.allFootprints.flatMap((ring, index) => {
    if (index === context.index || !ring.length) return []
    const [left, bottom, right, top] = pointsBounds(ring)
    if (left > east + 1 || bottom > north + 1 || right < west - 1 || top < south - 1) return []
    return [ring.map(local)]
  })
  const roads = context.ways.flatMap(({ line, wide }) => {
    const points = line.map(local)
    return points.slice(1).map((end, i) => ({ start: points[i]!, end, radius: (wide ?? 2) / 2 }))
  })
  const excluded = [...holes, ...neighbours]
  return (point: P2, radius: number) =>
    pointInPolygon(point, outline) &&
    !nearEdge(point, outline, radius) &&
    !excluded.some((ring) => pointInPolygon(point, ring) || nearEdge(point, ring, radius + 0.18)) &&
    !roads.some(({ start, end, radius: lane }) => dist(point, closestOnSegment(point, start, end)) < radius + lane)
}

type Free = ReturnType<typeof openGround>

function supports(outline: P2[], height: number, free: Free): Part[] {
  const feet: P2[] = []
  const put = (point: P2, spacing: number) => {
    // Two parts per post leave room for the roof under the scenery limit of 1,500.
    if (feet.length >= 720 || feet.some((other) => dist(point, other) < spacing)) return
    if (free(point, 0.34)) feet.push(point)
  }
  const [west, south, east, north] = pointsBounds(outline)
  const inset = clamp(Math.min(east - west, north - south) / 10, 0.38, 0.95)
  for (const [i, a] of outline.entries()) {
    const b = outline[(i + 1) % outline.length]!
    const length = dist(a, b)
    const along = (b[0] - a[0]) / length
    const across = (b[1] - a[1]) / length
    const start = Math.min(inset, length / 2)
    const bays = Math.max(1, Math.ceil((length - 2 * start) / 7))
    for (let j = 0; j <= bays; j++) {
      const offset = start + (j * (length - 2 * start)) / bays
      put([roundCm(a[0] + along * offset - across * inset), roundCm(a[1] + across * offset + along * inset)], 1.15)
    }
  }
  const columns = Math.ceil((east - west) / 10)
  const rows = Math.ceil((north - south) / 10)
  for (let i = 1; i < columns; i++)
    for (let j = 1; j < rows; j++)
      put([roundCm(west + ((east - west) * i) / columns), roundCm(south + ((north - south) * j) / rows)], 4)
  if (!feet.length) put(interiorSample(outline), 0)

  // Ground regions count parts touching the ground with an area of at least 0.2 square metres.
  const width = roundCm(clamp(height / 14, 0.16, 0.36))
  return feet.flatMap(([x, y]): Part[] => [
    { shape: 'box', at: [x, y, 0], size: [0.46, 0.46, 0.16], surface: 'stone:#898b88' },
    { shape: 'box', at: [x, y, 0.16], size: [width, width, roundCm(height - 0.16)], surface: '#57626a' },
  ])
}

function measures(building: GeoBuilding, use: string | undefined, span: number) {
  const fuel = use === 'fuel'
  const usual = fuel ? 4.95 : use === 'carport' ? 2.65 : clamp(2.6 + span * 0.16, 2.8, 5.5)
  const depth = fuel ? 0.82 : clamp(span * 0.025, 0.16, 0.38)
  const top = clamp(
    building.height ?? building.roof?.top ?? (building.eaves === undefined ? usual : building.eaves + depth),
    2.3,
    100,
  )
  const clearance = building.eaves ?? building.roof?.eaves
  const height = roundCm(
    clamp(
      clearance !== undefined && clearance >= 2.1 && clearance < top - 0.1 ? clearance : top - depth,
      2.1,
      top - 0.1,
    ),
  )
  const thick = roundCm(top - height)
  return { height, thick }
}

export function buildCanopy(building: GeoBuilding, context: BuildHouseContext): ImportedHouse | undefined {
  const ring = rim(cleanPolygon(building.footprint))
  if (ring.length < 3 || polygonArea(ring) < 0.5) {
    context.onFailure?.('too little roof after cleaning')
    return
  }
  // The importer also offers the closed outlines of squares for choosing a house front.
  const ways = context.ways.filter(({ is, line }) => is || (line.length > 1 && dist(line[0]!, line.at(-1)!) > 0.01))
  const box = obbOfRing(ring)
  const use = building.use?.trim().toLowerCase()
  const fuel = use === 'fuel'
  const rotation = fuel ? drivingAngle(box.center, ways, box.angleDeg + (box.width < box.depth ? 90 : 0)) : box.angleDeg
  const at = box.center.map(roundCm) as P2
  const local = ([x, y]: P2) => rotatePoint([x - at[0], y - at[1]], -rotation).map(roundMm) as P2
  const outline = ring.map(local)
  const holes = (building.holes ?? [])
    .map((hole) => rim(cleanPolygon(hole)).map(local))
    .filter((hole) => hole.length >= 3)
    .slice(0, 60)
  const [west, south, east, north] = pointsBounds(outline)
  const half: P2 = [roundCm(Math.max(-west, east)), roundCm(Math.max(-south, north))]
  if (Math.max(...half) > 195) {
    context.onFailure?.('canopy wider than 390 m')
    return
  }
  const free = openGround({ ...context, ways }, ring, outline, holes, local)
  const { height, thick } = measures(building, use, Math.min(box.width, box.depth))
  const surface = building.roof?.surface ?? building.roofSurface ?? context.options.roofSurface ?? '#a7afb2'
  const roof: Slab = {
    shape: 'outline',
    outline,
    ...(holes.length ? { holes } : {}),
    flat: true,
    thick,
    at: [0, 0, height],
    surface,
  }
  const parts: Part[] = fuel ? station(roof, signNameOf(building), free) : [roof]
  if (!parts.some((part) => part.at?.[2] === 0)) parts.push(...supports(outline, height, free))
  const id = slugId(building.id, `house-${context.index + 1}`)
  const name = building.name?.trim() || `Building ${context.index + 1}`
  const [x, y] = half.map((value) => roundCm(value + 2)) as P2
  const house: House = {
    version: 1,
    name,
    scene: {
      time: 'day',
      season: 'summer',
      snowfall: false,
      ground: 'grass',
      plot: [-x, -y, x, y],
      zones: fuel ? [{ id: 'forecourt', name: 'Forecourt', outline, surface: 'concrete:#969695' }] : [],
    },
    materials: {},
    floors: [{ id: 'ground', name: 'Ground floor', height: 3, walls: [], rooms: [] }],
    roofs: [],
    objects: [{ id: 'canopy', type: 'custom', name, position: [0, 0], rotation: 0, solid: false, parts }],
  }
  return {
    id,
    sourceId: building.id,
    name,
    at,
    rotation,
    half,
    height: roundCm(clamp(building.ground ?? 0, -2, 60)),
    house,
  }
}
