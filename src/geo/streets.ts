/** What a map says about the two sides of a way, and what the houses tell us where it is silent. */
import type { P2, Surface } from '../house/schema.js'
import { reach } from '../scenery/dice.js'
import type { Pavement, Way } from '../scenery/schema.js'
import { isCanopy } from './canopy.js'
import type { GeoScene, GeoWay, GeoWalk } from './types.js'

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

/** A width or an explicit absence wins over an unmeasured pavement. */
export function joinStreets(a: GeoWay, b: GeoWay, loose: boolean, preferB: boolean): boolean {
  const [first, second] = preferB ? [b, a] : [a, b]
  const x = sides(first),
    y = sides(second)
  if (!loose) {
    if (a.surface && b.surface && a.surface !== b.surface) return false
    if (a.kerb !== undefined && b.kerb !== undefined && a.kerb !== b.kerb) return false
    if (x.some((s, i) => s != null && s !== true && y[i] != null && y[i] !== true && s !== y[i])) return false
  }
  const side = (i: number) => (x[i] === true ? (y[i] ?? true) : (x[i] ?? y[i]))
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

/** Cast in both directions together. A long stretch weighs more than a short one. */
function fronts(way: GeoWay, footprints: readonly (readonly P2[])[]) {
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
    for (const ring of footprints) {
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

export function streetFrom(raw: GeoWay, footprints: readonly (readonly P2[])[]): GeoWay & Pick<Way, 'walk'> {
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
    const hits = distances[i]!
    return hits.length > 0 && hits.filter((d) => d <= wide / 2 + metres).length * 2 >= hits.length
  }
  let raised = false
  const side = (i: number): Pavement => {
    if (flush) return 'fronts'
    const said = given[i]
    // No pavement beside a wall this close means that the road itself goes up to it, not that there is a lawn.
    if ((said === 0 || (said == null && kind === 'alley')) && within(i, 3)) return 'fronts'
    raised ||= said !== 0 && said != null
    if (said != null && said !== true) return said
    if (kind === 'alley') return 0
    raised = true
    if (within(i, 8)) return 'fronts'
    return said === true || (kind === 'street' && near) ? 2 : 0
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
  const houses = scene.buildings.filter((b) => !isCanopy(b)).map((b) => b.footprint)
  return { ...scene, ways: scene.ways.map((w) => streetFrom(w, houses)) }
}
