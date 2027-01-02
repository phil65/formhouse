/** How many storeys a house probably has where no source says how high it is. */
import type { P2 } from '../house/schema.js'
import { reach } from '../scenery/dice.js'
import { isCanopy } from './canopy.js'
import { frontOf } from './facade.js'
import { closestOnSegment } from './geom.js'
import { clamp, dist, pointsBounds, polygonArea } from './project.js'
import type { GeoBuilding, GeoScene } from './types.js'

const DEPTH = 20

/** Smaller than this and on its own it is a kiosk or a transformer, even at a street. Tokyo's narrow houses begin at about 25 m². */
const HUT = 20

/**
 * What stands in a row of houses and is as high as they are. All else (toilets, houseboats, halls, stations, greenhouses)
 * says nothing of the houses, nor they of it.
 */
const HOUSES = new Set(
  (
    'yes house detached semidetached_house semi terrace residential apartments dormitory mixed_use ' +
    'hotel hostel guest_house office government public commercial retail bank pharmacy clinic doctors dentist ' +
    'school college cafe restaurant pub bar fast_food'
  ).split(' '),
)

/** Look across a street every 2.5 m, as for pavements. Only the first wall on either side belongs to the street. */
function streetHouses({ buildings, ways }: GeoScene): Set<GeoBuilding> {
  const streets = ways.filter((w) => w.is !== 'footpath' && w.is !== 'stairs' && w.line.length > 1)
  // A map of buildings alone gives no reason to put any of them in the back yard.
  if (!streets.length) return new Set(buildings)

  const blocks = buildings
    .filter((b) => b.footprint.length >= 3 && !isCanopy(b))
    .map((b) => ({ b, bounds: pointsBounds(b.footprint) }))
  const found = new Set<GeoBuilding>()
  function along([x, y]: P2, [u, v]: P2) {
    const length = reach(u - x, v - y)
    if (!length) return
    const dx = (u - x) / length,
      dy = (v - y) / length
    const count = Math.min(10000, Math.ceil(length / 2.5)),
      step = length / count
    const hits = new Array<GeoBuilding>(2 * count)
    const best = new Array<number>(2 * count).fill(DEPTH)
    const west = Math.min(x, u) - DEPTH,
      east = Math.max(x, u) + DEPTH
    const south = Math.min(y, v) - DEPTH,
      north = Math.max(y, v) + DEPTH
    for (const { b, bounds } of blocks) {
      if (bounds[0] > east || bounds[2] < west || bounds[1] > north || bounds[3] < south) continue
      // In street coordinates each wall covers a range of samples. Interpolate its distance at each one.
      let a = b.footprint.at(-1)!
      for (const p of b.footprint) {
        const from = (a[0] - x) * dx + (a[1] - y) * dy,
          to = (p[0] - x) * dx + (p[1] - y) * dy
        const low = (a[1] - y) * dx - (a[0] - x) * dy,
          high = (p[1] - y) * dx - (p[0] - x) * dy
        a = p
        if (to === from) continue
        const start = Math.max(0, Math.ceil(Math.min(from, to) / step - 0.5))
        const end = Math.min(count - 1, Math.floor(Math.max(from, to) / step - 0.5))
        for (let k = start; k <= end; k++) {
          const d = low + (high - low) * (((k + 0.5) * step - from) / (to - from))
          const i = d > 0 ? k : k + count
          if (Math.abs(d) < best[i]!) {
            hits[i] = b
            best[i] = Math.abs(d)
          }
        }
      }
    }
    for (const b of hits) if (b) found.add(b)
  }
  for (const { line } of streets) for (let i = 1; i < line.length; i++) along(line[i - 1]!, line[i]!)
  return found
}

function ordinary(b: GeoBuilding): boolean {
  if (b.parts?.length || b.footprint.length < 3 || isCanopy(b)) return false
  if (b.use && !b.use.split(/[;,|]/).some((use) => HOUSES.has(use.trim().toLowerCase()))) return false
  return frontOf(b).front.defaultStoreys === undefined
}

/** Allow three metres per storey and, where only the top is known, a quarter of the height for the roof. */
function stated(b: GeoBuilding): number | undefined {
  if (b.floors !== undefined && !b.floorsGuessed) return b.floors
  const eaves = b.eaves ?? b.roof?.eaves
  if (eaves !== undefined) return eaves / 3
  const top = b.height ?? b.roof?.top
  if (top !== undefined) return top / (b.roof?.type === 'flat' && !b.roof.guessed ? 3 : 4)
}

/** Wedged into a row, a few square metres are a gateway or a stairwell and as high as the row. */
function standsAlone(b: GeoBuilding, others: readonly GeoBuilding[]): boolean {
  const [w, s, e, n] = pointsBounds(b.footprint)
  const beside = ([x, y]: P2) => x > w - 0.5 && x < e + 0.5 && y > s - 0.5 && y < n + 0.5
  const touches = (p: P2, ring: P2[]) => ring.some((q, i) => dist(p, closestOnSegment(p, ring.at(i - 1)!, q)) < 0.5)
  return !others.some((o) => {
    if (o === b || o.footprint.length < 3) return false
    const [west, south, east, north] = pointsBounds(o.footprint)
    if (west > e + 0.5 || east < w - 0.5 || south > n + 0.5 || north < s - 0.5) return false
    return (
      b.footprint.some((p) => touches(p, o.footprint)) || o.footprint.some((p) => beside(p) && touches(p, b.footprint))
    )
  })
}

/** A second source can supply a height, parts or a special use that rules out a guess. */
export function canGuessStoreys(b: GeoBuilding): boolean {
  return stated(b) === undefined && ordinary(b)
}

function usualOf(street: ReadonlySet<GeoBuilding>): number | undefined {
  const counts: number[] = []
  for (const b of street) {
    const count = stated(b)
    if (count !== undefined && count > 0 && ordinary(b)) counts.push(count)
  }
  if (counts.length < 5) return undefined
  counts.sort((a, b) => a - b)
  const i = Math.floor(counts.length / 2)
  return (counts[i]! + counts[counts.length - 1 - i]!) / 2
}

/**
 * Use the median of at least five street houses, unless the host knows the place better. An address of its own
 * also suggests a house, even across a square or behind another one. Keep other yard buildings low.
 */
export function guessStoreys(scene: GeoScene, usual?: number): GeoScene {
  // Building an already prepared scene must keep the host's choice unless it supplies a new one.
  const open = new Set(scene.buildings.filter((b) => (usual !== undefined || !b.floorsGuessed) && canGuessStoreys(b)))
  if (!open.size) return scene
  const street = streetHouses(scene)
  const count = usual ?? usualOf(street)
  if (count === undefined || !Number.isFinite(count) || count <= 0) return scene
  const floors = clamp(Math.round(count), 1, 18)
  return {
    ...scene,
    buildings: scene.buildings.map((b) => {
      if (!open.has(b)) return b
      const main = street.has(b) || (b.name && b.signName === false)
      const area = Math.abs(polygonArea(b.footprint))
      const most = area < HUT && standsAlone(b, scene.buildings) ? 1 : main ? floors : area < 60 ? 1 : 2
      return { ...b, floors: Math.min(floors, most), floorsGuessed: true }
    }),
  }
}
