/** What a map says about the two sides of a way, and what the houses tell us where it is silent. */
import type { P2, Surface } from '../house/schema.js'
import { reach } from '../scenery/dice.js'
import type { Pavement, Way } from '../scenery/schema.js'
import { isCanopy } from './canopy.js'
import { interiorSample } from './geom.js'
import { pointsBounds } from './project.js'
import type { GeoBuilding, GeoScene, GeoWay, GeoWalk } from './types.js'

const materials: Record<string, Surface> = {
  asphalt: 'asphalt',
  paved: 'asphalt',
  concrete: 'concrete',
  'concrete:plates': 'concrete',
  'concrete:lanes': 'concrete',
  sett: 'sett',
  cobblestone: 'sett',
  'cobblestone:flattened': 'sett',
  unhewn_cobblestone: 'sett',
  paving_stones: 'paving',
  paving: 'paving',
  bricks: 'paving',
  flagstone: 'paving',
  gravel: 'gravel',
  fine_gravel: 'gravel',
  compacted: 'gravel',
  pebblestone: 'gravel',
  sand: 'sand',
  dirt: 'earth',
  earth: 'earth',
  ground: 'earth',
  unpaved: 'earth',
}

function pair<T>(left: T, right: T): T | [T, T] {
  return left === right ? left : [left, right]
}

export function streetTags(
  tags: Record<string, string>,
  kind: GeoWay['is'],
  metres: (s?: string) => number | undefined,
): Partial<GeoWay> {
  const way: Partial<GeoWay> = {}
  if ((metres(tags.width) ?? 0) > 0) way.measured = true
  if (kind === 'stairs') return way
  const get = (key: string) => tags[key]?.trim().toLowerCase()
  const surface = get('surface')
  if (surface && Object.hasOwn(materials, surface)) way.surface = materials[surface]
  if (kind === 'footpath') return way
  function read(side: 'left' | 'right'): GeoWalk | undefined {
    const key = 'sidewalk:' + side
    for (const prefix of [key, 'sidewalk:both', 'sidewalk']) {
      const value = get(prefix)
      if (value === 'no' || value === 'none') return 0
      if ((value === 'left' || value === 'right') && value !== side) return 0
      const width = metres(get(prefix + ':width'))
      if (width !== undefined && width >= 0 && width <= 250) return width
      if (value === 'yes' || value === 'both' || value === 'separate' || value === side) return true
    }
  }
  const walk = pair(read('left'), read('right'))
  if (walk !== undefined) way.walk = walk
  return way
}

const sides = ({ walk }: GeoWay) => (Array.isArray(walk) ? walk : ([walk, walk] as const))

/** A width wins over a pavement nobody measured. Where one stretch has a pavement and the other none, the longer one decides for both. */
export function joinStreets(a: GeoWay, b: GeoWay, loose: boolean, preferB: boolean): boolean {
  const [first, second] = preferB ? [b, a] : [a, b]
  const x = sides(first),
    y = sides(second)
  if (!loose) {
    if (a.surface && b.surface && a.surface !== b.surface) return false
    if (a.kerb !== undefined && b.kerb !== undefined && a.kerb !== b.kerb) return false
    if (x.some((s, i) => s != null && s !== true && y[i] != null && y[i] !== true && s !== y[i])) return false
  }
  const side = (i: number) => (x[i] === true ? y[i] || true : (x[i] ?? y[i]))
  const walk = pair(side(0), side(1))
  if (walk !== undefined) a.walk = walk
  const surface = first.surface ?? second.surface
  if (surface) a.surface = surface
  const kerb = first.kerb ?? second.kerb
  if (kerb !== undefined) a.kerb = kerb
  if (b.measured && (!a.measured || preferB)) {
    a.wide = b.wide
    a.measured = true
  }
  return true
}

function median(values: number[]) {
  if (!values.length) return Infinity
  values.sort((a, b) => a - b)
  const i = Math.floor(values.length / 2)
  return (values[i]! + values[values.length - 1 - i]!) / 2
}

export function frontsOf(footprints: readonly (readonly P2[])[]) {
  return footprints.map((ring) => ({ ring, box: pointsBounds(ring) }))
}

/** Cast in both directions together. A long stretch weighs more than a short one. */
function fronts(way: GeoWay, footprints: ReturnType<typeof frontsOf>) {
  const distances: [number[], number[]] = [[], []]
  const spans: number[] = []
  let near = false
  for (let i = 1; i < way.line.length; i++) {
    const [x, y] = way.line[i - 1]!,
      [u, v] = way.line[i]!
    const length = reach(u - x, v - y)
    if (!length) continue
    const dx = (u - x) / length,
      dy = (v - y) / length
    const n = Math.min(10000, Math.ceil(length / 2.5)),
      step = length / n
    const left = Array<number>(n).fill(Infinity),
      right = Array<number>(n).fill(Infinity)
    for (const {
      ring,
      box: [w, s, e, north],
    } of footprints) {
      // A distant wall can still count towards the median. Reject only boxes outside
      // the sweep and the 30 m neighbourhood of the ends, allowing for rounded boxes.
      const first = ((dx < 0 ? e : w) - x) * dx + ((dy < 0 ? north : s) - y) * dy
      const last = ((dx < 0 ? w : e) - x) * dx + ((dy < 0 ? s : north) - y) * dy
      const extra = near ? 0.001 : 30.001
      if (last < -extra || first > length + extra) continue
      let a = ring.at(-1)
      if (!a) continue
      for (const b of ring) {
        const from = (a[0] - x) * dx + (a[1] - y) * dy,
          to = (b[0] - x) * dx + (b[1] - y) * dy
        const low = (a[1] - y) * dx - (a[0] - x) * dy,
          high = (b[1] - y) * dx - (b[0] - x) * dy
        if (!near && Math.abs(low) <= 30 && reach(low, Math.max(0, -from, from - length)) <= 30) near = true
        const start = Math.max(0, Math.ceil(Math.min(from, to) / step - 0.5))
        const end = Math.min(n - 1, Math.floor(Math.max(from, to) / step - 0.5))
        if (to !== from)
          for (let k = start; k <= end; k++) {
            const d = low + ((high - low) * ((k + 0.5) * step - from)) / (to - from)
            if (d > 0) left[k] = Math.min(left[k]!, d)
            else right[k] = Math.min(right[k]!, -d)
            if (Math.abs(d) <= 30) near = true
          }
        a = b
      }
    }
    for (let j = 0; j < n; j++) {
      const span = left[j]! + right[j]!
      if (Number.isFinite(span)) spans.push(span)
    }
    distances[0].push(...left)
    distances[1].push(...right)
  }
  return { distances, near, span: median(spans) }
}

/** Where the shops are that people walk to: those in a house, and houses that are one. */
export function shopsOf(buildings: readonly GeoBuilding[]): P2[] {
  return buildings.flatMap(({ tenants = [], shop, footprint }) => [
    ...tenants.map(({ at }) => at),
    ...(shop && footprint.length > 2 ? [interiorSample(footprint)] : []),
  ])
}

/** At least one for each 50 m of that side, in the first 20 m from the middle of the road. */
function shopping({ line }: GeoWay, shops: readonly P2[]): [boolean, boolean] {
  const found: [Set<P2>, Set<P2>] = [new Set(), new Set()]
  let all = 0
  for (let i = 1; i < line.length; i++) {
    const [x, y] = line[i - 1]!,
      [u, v] = line[i]!
    const length = reach(u - x, v - y)
    if (!length) continue
    all += length
    const west = Math.min(x, u) - 20,
      east = Math.max(x, u) + 20,
      south = Math.min(y, v) - 20,
      north = Math.max(y, v) + 20
    for (const shop of shops) {
      if (shop[0] < west || shop[0] > east || shop[1] < south || shop[1] > north) continue
      const along = ((shop[0] - x) * (u - x) + (shop[1] - y) * (v - y)) / length
      const off = ((shop[1] - y) * (u - x) - (shop[0] - x) * (v - y)) / length
      if (along >= 0 && along <= length && Math.abs(off) <= 20) found[off > 0 ? 0 : 1].add(shop)
    }
  }
  const enough = ({ size }: Set<P2>) => size > 0 && size * 50 >= all
  return [enough(found[0]), enough(found[1])]
}

export function streetFrom(
  raw: GeoWay,
  footprints: ReturnType<typeof frontsOf>,
  shops: readonly P2[] = [],
): GeoWay & Pick<Way, 'walk'> {
  const { walk, ...way } = raw
  const kind = way.is ?? 'lane'
  if (kind === 'footpath' || kind === 'stairs') return way
  const { distances, near, span } = fronts(raw, footprints)
  const usual = kind === 'street' ? 5.5 : kind === 'lane' ? 4.5 : 3
  const room = Math.min(...distances.map((side) => median(side.filter(Number.isFinite)))) - 1
  const target = Math.min(usual, Math.floor(room * 200) / 100)
  const wide = way.measured && way.wide !== undefined ? way.wide : Math.max(way.wide ?? 1.2, target)
  const flush = kind !== 'street' && span < 9
  const given = sides(raw)
  const within = (i: number, metres: number) => {
    // Without a house on either side the map says nothing: a long street goes on where the loaded houses end.
    const built = distances[i]!.filter((d, k) => Math.min(d, distances[1 - i]![k]!) <= 30)
    return built.length > 0 && built.filter((d) => d <= wide / 2 + metres).length * 2 >= built.length
  }
  const visited = shopping(raw, shops)
  let raised = false
  const side = (i: number): Pavement => {
    const said = given[i]
    if (typeof said === 'number' && said > 0) {
      raised = true
      return said
    }
    // A close wall without a separate pavement takes the road surface.
    if (flush || ((said === 0 || (said == null && kind === 'alley')) && within(i, 3))) return 'fronts'
    if (said === 0 || (kind === 'alley' && said !== 'fronts')) return 0
    // A pavement looks 16 m from the middle of the road for its houses.
    if (said === 'fronts' || within(i, visited[i] ? 16 - wide / 2 : 8)) {
      raised = true
      return 'fronts'
    }
    if (said !== true && !(kind === 'street' && near)) return 0
    raised = true
    return 2
  }
  const result: GeoWay & Pick<Way, 'walk'> = { ...way, wide }
  const left = side(0),
    right = side(1)
  if (!raised && (left || right)) result.kerb = 0
  if (kind === 'street') result.surface ??= 'asphalt'
  if (walk !== undefined || left || right || result.kerb !== undefined) result.walk = pair(left, right)
  if (
    way.wide !== wide ||
    way.surface !== result.surface ||
    way.kerb !== result.kerb ||
    given.some((s, i) => s !== sides(result)[i])
  )
    result.guessed = true
  return result
}

/** Use the whole line of each street. Building footprints and the source scene stay as they are. */
export function guessStreets(scene: GeoScene): GeoScene {
  const houses = frontsOf(scene.buildings.filter((b) => !isCanopy(b)).map((b) => b.footprint))
  const shops = shopsOf(scene.buildings)
  return { ...scene, ways: scene.ways.map((w) => streetFrom(w, houses, shops)) }
}
