/** Convert a normalized GeoBuilding into a validated formhouse House with OBB alignment, roofs and heuristic facades. */
import type { Floor, House, Opening, P2, Rect, Roof, Side, Surface, Wall } from '../house/schema.js'
import { PLINTH, SLAB } from '../house/schema.js'
import { clamp, cleanPolygon, dist, normalizeAngle, pointsBounds, polygonArea, roundCm, slugId } from './project.js'
import type { GeoBuilding, GeoBuildingPart, GeoRoofSpec, GeoWay, ImportedHouse, ImportOptions } from './types.js'

const DEG = Math.PI / 180
const RAD = 180 / Math.PI

function rotatePoint([x, y]: P2, angleDeg: number): P2 {
  const rad = angleDeg * DEG
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  return [x * c - y * s, x * s + y * c]
}

/** Find the orientation (degrees CCW) that yields the minimum-area bounding box of a polygon. */
function dominantAngle(ring: readonly P2[], preferredAngle?: number): number {
  const candidates: number[] = []
  if (preferredAngle !== undefined && Number.isFinite(preferredAngle)) candidates.push(preferredAngle)
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % ring.length]!
    if (dist(a, b) < 0.2) continue
    candidates.push(Math.atan2(b[1] - a[1], b[0] - a[0]) * RAD)
  }
  if (!candidates.length) return 0

  let bestAngle = 0
  let bestArea = Infinity
  for (const angle of candidates) {
    const rotated = ring.map((p) => rotatePoint(p, -angle))
    const [w, s, e, n] = pointsBounds(rotated)
    const boxArea = (e - w) * (n - s)
    if (boxArea < bestArea - 1e-4) {
      bestArea = boxArea
      bestAngle = angle
    }
  }
  return normalizeAngle(bestAngle)
}

/** Choose a rotation in 90° steps from `baseAngle` so the house front (-y) faces the nearest street (or preferred side). */
function pickFrontRotation(
  center: P2,
  baseAngle: number,
  frontAngle: number | undefined,
  ways: readonly GeoWay[],
): number {
  // At rotation R, local front (0, -1) points in world direction (sin R, -cos R).
  let targetVec: P2 | undefined
  if (frontAngle !== undefined && Number.isFinite(frontAngle)) {
    const r = frontAngle * DEG
    targetVec = [Math.sin(r), -Math.cos(r)]
  } else if (ways.length) {
    let bestDist = Infinity
    let nearest: P2 | undefined
    for (const way of ways) {
      for (let i = 1; i < way.line.length; i++) {
        const p = closestOnSegment(center, way.line[i - 1]!, way.line[i]!)
        const d = dist(center, p)
        if (d < bestDist) {
          bestDist = d
          nearest = p
        }
      }
    }
    if (nearest && bestDist > 0.1 && bestDist < 80) {
      targetVec = [(nearest[0] - center[0]) / bestDist, (nearest[1] - center[1]) / bestDist]
    }
  }
  if (!targetVec) return normalizeAngle(baseAngle)

  let bestRot = baseAngle
  let bestDot = -Infinity
  for (let k = 0; k < 4; k++) {
    const rot = normalizeAngle(baseAngle + k * 90)
    const rad = rot * DEG
    const dot = Math.sin(rad) * targetVec[0] - Math.cos(rad) * targetVec[1]
    if (dot > bestDot) {
      bestDot = dot
      bestRot = rot
    }
  }
  return bestRot
}

function closestOnSegment(p: P2, a: P2, b: P2): P2 {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-9) return a
  const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2, 0, 1)
  return [a[0] + t * dx, a[1] + t * dy]
}

function segmentMidpoint(a: P2, b: P2): P2 {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
}

/** Check whether a world-space exterior wall segment abuts another building's footprint (party wall). */
function isSharedWall(a: P2, b: P2, selfIndex: number, allFootprints: readonly (readonly P2[])[]): boolean {
  const mid = segmentMidpoint(a, b)
  const len = dist(a, b)
  if (len < 0.2) return false
  const dir: P2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
  for (let i = 0; i < allFootprints.length; i++) {
    if (i === selfIndex) continue
    const ring = allFootprints[i]!
    for (let j = 0; j < ring.length; j++) {
      const p = ring[j]!
      const q = ring[(j + 1) % ring.length]!
      const nearest = closestOnSegment(mid, p, q)
      if (dist(mid, nearest) > 0.4) continue
      const qLen = dist(p, q)
      if (qLen < 0.2) continue
      const dot = Math.abs(dir[0] * ((q[0] - p[0]) / qLen) + dir[1] * ((q[1] - p[1]) / qLen))
      if (dot > 0.85) return true
    }
  }
  return false
}

/** Decompose an axis-aligned-ish L/T/U footprint into 1-3 covering axis-aligned rectangles for Roofs. */
function roofRectsFor(localRing: readonly P2[], outerRect: Rect): Rect[] {
  const [w, s, e, n] = outerRect
  const width = e - w
  const depth = n - s
  const boxArea = width * depth
  const polyArea = Math.abs(polygonArea(localRing))
  // If the polygon fills >= 82% of its OBB, a single roof rect fits cleanly.
  if (polyArea >= boxArea * 0.82 || localRing.length <= 4) return [outerRect]

  // Try splitting along interior horizontal or vertical vertex coordinates (handles L, T, U shapes cleanly).
  const xs = uniqueCoords(localRing.map((p) => p[0])).filter((x) => x > w + 0.8 && x < e - 0.8)
  const ys = uniqueCoords(localRing.map((p) => p[1])).filter((y) => y > s + 0.8 && y < n - 0.8)

  let best: Rect[] = [outerRect]
  let bestWaste = boxArea - polyArea

  const evaluateSplit = (strips: Rect[]) => {
    const fitted: Rect[] = []
    let coveredArea = 0
    for (const strip of strips) {
      const sub = clipRectByPolygon(strip, localRing)
      if (!sub) continue
      const [sw, ss, se, sn] = sub
      if (se - sw < 1.2 || sn - ss < 1.2) continue
      fitted.push(sub)
      coveredArea += (se - sw) * (sn - ss)
    }
    if (!fitted.length || fitted.length > 3) return
    const waste = Math.abs(coveredArea - polyArea)
    if (waste < bestWaste * 0.75) {
      bestWaste = waste
      best = fitted
    }
  }

  for (const x of xs) {
    evaluateSplit([
      [w, s, x, n],
      [x, s, e, n],
    ])
  }
  for (const y of ys) {
    evaluateSplit([
      [w, s, e, y],
      [w, y, e, n],
    ])
  }
  return best
}

function uniqueCoords(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b)
  const out: number[] = []
  for (const v of sorted) {
    if (!out.length || Math.abs(v - out.at(-1)!) > 0.4) out.push(roundCm(v))
  }
  return out
}

function pointInRing(p: P2, ring: readonly P2[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0]
    const yi = ring[i]![1]
    const xj = ring[j]![0]
    const yj = ring[j]![1]
    const intersect = yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/** Sample a strip on a coarse grid to find the tightest bounding rect of points inside the polygon. */
function clipRectByPolygon([w, s, e, n]: Rect, ring: readonly P2[]): Rect | undefined {
  const steps = 10
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let hits = 0
  for (let ix = 0; ix < steps; ix++) {
    const x = w + ((ix + 0.5) / steps) * (e - w)
    for (let iy = 0; iy < steps; iy++) {
      const y = s + ((iy + 0.5) / steps) * (n - s)
      if (!pointInRing([x, y], ring)) continue
      hits++
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  if (hits < 4) return undefined
  const padX = ((e - w) / steps) * 0.5
  const padY = ((n - s) / steps) * 0.5
  return [
    roundCm(Math.max(w, minX - padX)),
    roundCm(Math.max(s, minY - padY)),
    roundCm(Math.min(e, maxX + padX)),
    roundCm(Math.min(n, maxY + padY)),
  ]
}

function defaultPitchFor(type: Roof['type']): number {
  switch (type) {
    case 'flat':
      return 0
    case 'shed':
      return 15
    case 'mansard':
    case 'gambrel':
      return 24
    case 'barrel':
      return 55
    case 'hip':
      return 32
    case 'gable':
    default:
      return 36
  }
}

function resolveFall(fallAngle: number | undefined, houseRotation: number): Side {
  if (fallAngle === undefined) return 'south'
  const rel = (((fallAngle - houseRotation) % 360) + 360) % 360
  if (rel >= 45 && rel < 135) return 'east'
  if (rel >= 135 && rel < 225) return 'north'
  if (rel >= 225 && rel < 315) return 'west'
  return 'south'
}

function resolveRidge(ridgeAngle: number | undefined, houseRotation: number, rect: Rect): 'x' | 'y' {
  if (ridgeAngle !== undefined && Number.isFinite(ridgeAngle)) {
    const rel = Math.abs(normalizeAngle(ridgeAngle - houseRotation))
    const mod90 = rel % 180
    return mod90 <= 45 || mod90 >= 135 ? 'x' : 'y'
  }
  const [w, s, e, n] = rect
  return e - w >= n - s ? 'x' : 'y'
}

function makeRoof(
  id: string,
  rect: Rect,
  eaves: number,
  spec: GeoRoofSpec | undefined,
  houseRotation: number,
  defaultSurface: Surface,
): Roof {
  const [w, s, e, n] = rect
  const span = Math.min(e - w, n - s)
  let type: Roof['type'] = spec?.type ?? (span > 18 ? 'flat' : 'gable')
  const surface = spec?.surface ?? defaultSurface
  const safeEaves = roundCm(clamp(eaves, 1.8, 58))
  const ridge =
    type === 'gable' || type === 'gambrel' || type === 'barrel'
      ? resolveRidge(spec?.ridgeAngle, houseRotation, rect)
      : undefined
  const fall = type === 'shed' ? resolveFall(spec?.fallAngle, houseRotation) : undefined
  let pitch = spec?.pitch !== undefined ? clamp(spec.pitch, 0, 72) : defaultPitchFor(type)

  if (spec?.pitch === undefined && spec?.top !== undefined && spec.top > safeEaves + 0.2 && type !== 'flat') {
    const horizontalRun =
      type === 'shed'
        ? fall === 'south' || fall === 'north'
          ? n - s
          : e - w
        : ridge === 'x'
          ? (n - s) / 2
          : ridge === 'y'
            ? (e - w) / 2
            : span / 2
    pitch = clamp(Math.atan2(spec.top - safeEaves, Math.max(0.5, horizontalRun)) * RAD, 8, 65)
  }

  if (type === 'flat') pitch = 0
  if (type === 'barrel' && pitch < 10) pitch = 55
  if ((type === 'mansard' || type === 'gambrel') && span < 3) type = 'gable'

  const roof: Roof = {
    id,
    type,
    rect: [roundCm(w), roundCm(s), roundCm(e), roundCm(n)],
    eaves: safeEaves,
    pitch: roundCm(pitch),
    overhang: roundCm(clamp(spec?.overhang ?? (type === 'flat' ? 0.1 : 0.35), 0, 1.5)),
    surface,
    items: [],
  }

  if (type === 'gable' || type === 'gambrel' || type === 'barrel') {
    roof.ridge = ridge ?? resolveRidge(spec?.ridgeAngle, houseRotation, rect)
  }
  if (type === 'shed') {
    roof.fall = fall ?? resolveFall(spec?.fallAngle, houseRotation)
  }
  if (type === 'mansard' || type === 'gambrel') {
    const steep = clamp(spec?.steep ?? 70, 50, 82)
    if (roof.pitch >= steep - 5) roof.pitch = roundCm(steep - 15)
    roof.steep = roundCm(steep)
    const half = (type === 'mansard' ? Math.min(e - w, n - s) : roof.ridge === 'x' ? n - s : e - w) / 2
    const maxKink = Math.floor((half - 0.25) * Math.tan(steep * DEG) * 100) / 100
    const kink = clamp(spec?.kink ?? Math.min(2.0, maxKink), 0.3, Math.max(0.3, maxKink))
    if (maxKink < 0.35) {
      roof.type = 'gable'
      delete roof.steep
    } else {
      roof.kink = roundCm(kink)
    }
  }

  return roof
}

/** Generate clean heuristic door/window openings on an exposed exterior wall. */
function makeWallOpenings(
  wallId: string,
  length: number,
  floorIndex: number,
  floorHeight: number,
  isFront: boolean,
  isCommercial: boolean,
): Opening[] {
  if (length < 2.2) return []
  const margin = 0.65
  const usable = length - 2 * margin
  if (usable < 0.9) return []

  const openings: Opening[] = []
  const winHeight = roundCm(clamp(floorHeight - 1.35, 0.9, 1.65))
  const winSill = roundCm(clamp(0.88, 0.5, floorHeight - winHeight - 0.2))
  const doorHeight = roundCm(clamp(Math.min(2.15, floorHeight - 0.25), 1.85, 2.3))

  const baySpacing = isCommercial ? 2.8 : 2.6
  const bays = Math.max(1, Math.min(12, Math.floor(usable / baySpacing)))
  const step = usable / bays
  const doorBay = floorIndex === 0 && isFront ? Math.floor(bays / 2) : -1

  for (let i = 0; i < bays; i++) {
    const at = roundCm(margin + (i + 0.5) * step)
    if (i === doorBay) {
      const width = roundCm(clamp(isCommercial ? 1.4 : 1.0, 0.85, step - 0.45))
      if (at - width / 2 >= 0.25 && at + width / 2 <= length - 0.25) {
        openings.push({
          id: `${wallId}-door`,
          type: isCommercial ? 'glassdoor' : 'door',
          at,
          width,
          height: doorHeight,
          sill: 0,
        })
      }
      continue
    }
    const width = roundCm(clamp(isCommercial && floorIndex === 0 ? 1.7 : 1.15, 0.65, step - 0.5))
    const h = isCommercial && floorIndex === 0 ? roundCm(clamp(floorHeight - 0.75, 1.2, 2.2)) : winHeight
    const sill = isCommercial && floorIndex === 0 ? 0.45 : winSill
    if (at - width / 2 < 0.25 || at + width / 2 > length - 0.25) continue
    if (sill + h > floorHeight - 0.05) continue
    openings.push({
      id: `${wallId}-w${i + 1}`,
      type: 'window',
      at,
      width,
      height: h,
      sill,
      panes: width >= 1.3 ? 2 : 1,
    })
  }
  return openings
}

/** Infer storey count and per-storey wall height from total height, eaves, and floor count. */
function resolveStoreys(
  building: Pick<GeoBuilding, 'height' | 'eaves' | 'floors' | 'roof'>,
  defaultStoreyHeight: number,
): { count: number; storeyHeight: number; eaves: number } {
  const roofType = building.roof?.type
  const isFlat = roofType === 'flat'

  let eaves = building.eaves ?? building.roof?.eaves
  if (eaves === undefined && building.height !== undefined) {
    if (isFlat) {
      eaves = building.height
    } else if (building.floors && building.floors >= 1) {
      eaves = Math.min(building.height - 0.4, building.floors * defaultStoreyHeight)
    } else {
      // Reserve ~30% of height (capped at 4.5 m) for a pitched roof when only ridge height is given.
      const roofAllowance = clamp(building.height * 0.28, 1.2, 4.5)
      eaves = building.height > 4.2 ? building.height - roofAllowance : building.height * 0.8
    }
  }

  let count = building.floors && building.floors >= 1 ? Math.round(building.floors) : undefined
  if (count === undefined && eaves !== undefined) {
    count = Math.max(1, Math.round(eaves / defaultStoreyHeight))
  }
  count = clamp(count ?? 2, 1, 18)

  let storeyHeight: number
  if (eaves !== undefined) {
    const net = Math.max(count * 2.2, eaves - PLINTH - (count - 1) * SLAB)
    storeyHeight = clamp(net / count, 2.2, 5.5)
  } else {
    storeyHeight = clamp(defaultStoreyHeight, 2.4, 4.5)
  }

  const computedEaves = PLINTH + count * storeyHeight + (count - 1) * SLAB
  return {
    count,
    storeyHeight: roundCm(storeyHeight),
    eaves: roundCm(clamp(eaves ?? computedEaves, computedEaves - 0.05, 58)),
  }
}

export interface BuildHouseContext {
  index: number
  allFootprints: readonly (readonly P2[])[]
  ways: readonly GeoWay[]
  options: ImportOptions
}

/** Convert a single normalized GeoBuilding into an ImportedHouse. Returns undefined if the footprint is degenerate. */
export function buildGeoHouse(building: GeoBuilding, ctx: BuildHouseContext): ImportedHouse | undefined {
  const worldRing = cleanPolygon(building.footprint, 0.25, 0.04)
  if (worldRing.length < 3) return undefined
  if (Math.abs(polygonArea(worldRing)) < 3) return undefined

  const { options, allFootprints, ways, index } = ctx
  const wallThickness = clamp(options.wallThickness ?? 0.3, 0.12, 0.6)
  const storeyDefault = clamp(options.storeyHeight ?? 3.0, 2.4, 4.5)
  const wallSurface = building.wallSurface ?? options.wallSurface ?? 'plaster:#ece6da'
  const roofSurface = building.roof?.surface ?? building.roofSurface ?? options.roofSurface ?? 'terracotta'

  const baseAngle = dominantAngle(worldRing, building.roof?.ridgeAngle)
  const preliminRotated = worldRing.map((p) => rotatePoint(p, -baseAngle))
  const [pw, ps, pe, pn] = pointsBounds(preliminRotated)
  const approxCenter = rotatePoint([(pw + pe) / 2, (ps + pn) / 2], baseAngle)

  const rotation = pickFrontRotation(approxCenter, baseAngle, building.frontAngle, ways)

  // Rotate world ring into local frame so house front faces south (-y), then center at [0, 0].
  const rotated = worldRing.map((p) => rotatePoint(p, -rotation))
  const [rw, rs, re, rn] = pointsBounds(rotated)
  const localMid: P2 = [(rw + re) / 2, (rs + rn) / 2]
  const at = rotatePoint(localMid, rotation).map(roundCm) as P2
  const half: P2 = [roundCm((re - rw) / 2), roundCm((rn - rs) / 2)]

  if (half[0] < 1.0 || half[1] < 1.0 || half[0] > 95 || half[1] > 95) return undefined

  const localRing = rotated.map(([x, y]): P2 => [roundCm(x - localMid[0]), roundCm(y - localMid[1])])
  // Re-check local ring after rounding.
  const cleanedLocal = cleanPolygon(localRing, 0.25, 0.03)
  if (cleanedLocal.length < 3) return undefined

  // Map each local edge back to world space to detect party walls and front-most wall.
  const edgeWorld = cleanedLocal.map((p, i): [P2, P2] => {
    const q = cleanedLocal[(i + 1) % cleanedLocal.length]!
    const toWorld = (pt: P2): P2 => {
      const r = rotatePoint([pt[0] + localMid[0], pt[1] + localMid[1]], rotation)
      return [r[0], r[1]]
    }
    return [toWorld(p), toWorld(q)]
  })
  const shared = edgeWorld.map(([a, b]) => isSharedWall(a, b, index, allFootprints))

  // Identify front wall(s): outward normal pointing predominantly south (-y).
  let frontEdgeIdx = -1
  let bestSouth = 0.45
  for (let i = 0; i < cleanedLocal.length; i++) {
    if (shared[i]) continue
    const a = cleanedLocal[i]!
    const b = cleanedLocal[(i + 1) % cleanedLocal.length]!
    const len = dist(a, b)
    if (len < 1.8) continue
    // For CCW polygon, outward normal of edge a->b is (dy, -dx) / len.
    const ny = -(b[0] - a[0]) / len
    if (-ny > bestSouth) {
      bestSouth = -ny
      frontEdgeIdx = i
    }
  }

  const { count: floorCount, storeyHeight, eaves } = resolveStoreys(building, storeyDefault)
  const isCommercial = Boolean(building.use && /commercial|retail|shop|office|cafe|restaurant/i.test(building.use))
  const addOpenings = options.openings !== false

  const floors: Floor[] = []
  for (let f = 0; f < floorCount; f++) {
    const floorId = f === 0 ? 'ground' : `floor-${f}`
    const walls: Wall[] = cleanedLocal.map((from, i) => {
      const to = cleanedLocal[(i + 1) % cleanedLocal.length]!
      const wallId = `${floorId}-w${i + 1}`
      const len = dist(from, to)
      const openings =
        addOpenings && !shared[i]
          ? makeWallOpenings(wallId, len, f, storeyHeight, i === frontEdgeIdx, isCommercial)
          : []
      return {
        id: wallId,
        from,
        to,
        thickness: wallThickness,
        exterior: true,
        surface: wallSurface,
        openings,
      }
    })
    floors.push({
      id: floorId,
      name: f === 0 ? 'Ground floor' : `Floor ${f}`,
      height: storeyHeight,
      walls,
      rooms: [
        {
          id: `${floorId}-room`,
          name: f === 0 ? 'Main space' : `Upper space ${f}`,
          outline: cleanedLocal,
          floor: 'wood',
          walls: 'plaster:#f6f3ec',
        },
      ],
    })
  }

  // Build roofs from explicit multi-part definitions if available, else decompose the main footprint.
  const roofs = buildRoofs(
    building,
    cleanedLocal,
    [-half[0], -half[1], half[0], half[1]],
    eaves,
    rotation,
    localMid,
    roofSurface,
    storeyDefault,
  )

  const pad = Math.max(1.5, Math.min(4, Math.max(half[0], half[1]) * 0.2))
  const plotRect: Rect = [
    roundCm(-half[0] - pad),
    roundCm(-half[1] - pad),
    roundCm(half[0] + pad),
    roundCm(half[1] + pad),
  ]

  const id = slugId(building.id, `house-${index + 1}`)
  const name = building.name?.trim() || `Building ${index + 1}`

  const house: House = {
    version: 1,
    name,
    scene: {
      time: 'day',
      season: 'summer',
      snowfall: false,
      ground: 'grass',
      plot: plotRect,
      zones: [],
    },
    materials: {},
    floors,
    roofs,
    objects: [],
  }

  return {
    id,
    sourceId: building.id,
    name,
    at,
    rotation: normalizeAngle(rotation),
    half,
    height: roundCm(clamp(building.ground ?? 0, -2, 60)),
    house,
  }
}

function buildRoofs(
  building: GeoBuilding,
  localRing: readonly P2[],
  outerRect: Rect,
  mainEaves: number,
  rotation: number,
  localMid: P2,
  defaultRoofSurface: Surface,
  storeyDefault: number,
): Roof[] {
  const parts: GeoBuildingPart[] = building.parts ?? []
  if (parts.length >= 2) {
    const out: Roof[] = []
    for (const [idx, part] of parts.entries()) {
      const partClean = cleanPolygon(part.footprint, 0.2, 0.04)
      if (partClean.length < 3) continue
      const partLocal = partClean.map((p): P2 => {
        const r = rotatePoint(p, -rotation)
        return [roundCm(r[0] - localMid[0]), roundCm(r[1] - localMid[1])]
      })
      const rect = pointsBounds(partLocal)
      if (rect[2] - rect[0] < 1.0 || rect[3] - rect[1] < 1.0) continue
      const partSpec: GeoRoofSpec | undefined = part.roof ?? building.roof
      const partEaves =
        partSpec?.eaves ??
        (part.height !== undefined
          ? partSpec?.type === 'flat'
            ? part.height
            : Math.max(2.2, part.height - 1.5)
          : part.floors
            ? PLINTH + part.floors * storeyDefault
            : mainEaves)
      out.push(
        makeRoof(
          `roof-${idx + 1}`,
          rect,
          partEaves,
          partSpec,
          rotation,
          part.roofSurface ?? partSpec?.surface ?? defaultRoofSurface,
        ),
      )
    }
    if (out.length) return out
  }

  const rects = roofRectsFor(localRing, outerRect)
  return rects.map((rect, idx) =>
    makeRoof(`roof-${idx + 1}`, rect, mainEaves, building.roof, rotation, defaultRoofSurface),
  )
}
