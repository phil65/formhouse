/**
 * The corridors of a large building before it has rooms: a spine along the street and wings back from it, as data. Beside each
 * corridor lie rows to put rooms in, as plots lie beside a way.
 */
import type { Rect } from '../../house/schema.js'
import { cm } from '../dice.js'
import type { BuildingKind, Lie } from './kinds.js'

/**
 * Where the spine has rooms, from left to right: before, between and after the places where a wing leaves it. 1: some,
 * 0: none, so the wing stands at the end. A bar has one such place and no wing there.
 */
export const SHAPES = {
  bar: { spine: [1, 1], wings: false },
  L: { spine: [0, 1], wings: true },
  T: { spine: [1, 1], wings: true },
  U: { spine: [0, 1, 0], wings: true },
  comb: { spine: [0, 1, 1, 0], wings: true },
} as const
export type Shape = keyof typeof SHAPES
export const SHAPE_NAMES = Object.keys(SHAPES) as Shape[]

/** A skeleton counted in bays, the width of a usual room. */
export interface Frame {
  shape: Shape
  /** Bays of the spine before, between and after its crossings. */
  spine: number[]
  /** Bays of the wing at each crossing, beyond the spine. A bar has none. */
  wings: number[]
  /** The crossing with the front door. */
  door: number
}

/** 0 south, where the street is, then east, north and west. */
export type Facing = 0 | 1 | 2 | 3

/** A stretch beside a corridor: its rooms lie side by side along it, with their doors to `face`. */
export interface Row {
  rect: Rect
  face: Facing
  /** The corridor it lies at, by its place in `lanes`. */
  lane: number
  at: Lie
  /** A wing stands behind it: no room there has a window. */
  inner?: true
  /** The second of the two rows where a wing leaves: what belongs there goes to the first row of every wing before it. */
  second?: true
}

/** Where a corridor ends at an outer wall with nothing beside it: a hall can stand across it. */
export interface End {
  lane: number
  /** The way out. */
  side: Facing
  /** The outer wall there, a rectangle without depth. */
  rect: Rect
  /** The part of the building that would go on, by its place in `parts`. */
  part: number
}

export interface Skeleton {
  /** The corridors, the spine first. */
  lanes: Rect[]
  rows: Row[]
  ends: End[]
  /** The spine and each wing with their rooms: what one roof covers. */
  parts: Rect[]
}

/** The least bays a stretch of the spine has: between two wings there is a court that needs light. */
const least = (template: readonly number[], i: number, wings: boolean): number =>
  !template[i] || !wings ? 0 : i > 0 && i < template.length - 1 ? 2 : 1

/** All ways to spread bays over the stretches of the spine. */
function splits(bays: number, template: readonly number[], wings: boolean, from = 0): number[][] {
  const low = least(template, from, wings)
  if (from === template.length - 1) return bays >= low && (template[from] || !bays) ? [[bays]] : []
  const most = template[from] ? bays : 0
  const found: number[][] = []
  for (let n = low; n <= most; n++)
    for (const rest of splits(bays - n, template, wings, from + 1)) found.push([n, ...rest])
  return found
}

/** How many ends a shape has for halls. Where a wing stands at the end of the spine, the spine has none. */
export function endsOf(shape: Shape): number {
  const { spine, wings } = SHAPES[shape]
  if (!wings) return 2
  return spine.length - 1 + (spine[0] ? 1 : 0) + (spine.at(-1) ? 1 : 0)
}

/**
 * All skeletons of a shape that have so many bays on each side of their corridors, mirrored ones as well. Wings have two
 * bays at least, are all as long, and none is longer than the spine without its last crossing.
 */
export function framesOf(shape: Shape, pairs: number, { bay, deep, corridor }: BuildingKind): Frame[] {
  const { spine: template, wings } = SHAPES[shape]
  const crossings = template.length - 1
  const count = wings ? crossings : 0
  const frames: Frame[] = []
  const seen = new Set<string>()
  for (let far = count ? 2 : 0; far * count <= pairs; far++) {
    const rest = pairs - far * count
    if (far * bay > rest * bay + (crossings - 1) * (2 * deep + corridor)) break
    for (const spine of splits(rest, template, wings))
      for (const one of [spine, spine.toReversed()]) {
        if (seen.has(one.join())) continue
        seen.add(one.join())
        for (let door = 0; door < crossings; door++)
          frames.push({ shape, spine: one, wings: Array.from({ length: count }, () => far), door })
      }
    if (!count) break
  }
  return frames
}

/** The corridors, rows and ends of a frame in metres, the street in the south and the first corner at 0, 0. */
export function skeletonOf({ spine, wings, door }: Frame, { bay, deep, corridor }: BuildingKind): Skeleton {
  const across = cm(2 * deep + corridor)
  const north = cm(deep + corridor)
  const lanes: Rect[] = [[0, deep, 0, north]]
  const rows: Row[] = []
  const ends: End[] = []
  const parts: Rect[] = [[0, 0, 0, across]]
  const row = (rect: Rect, face: Facing, lane: number, at: Lie, more?: Pick<Row, 'inner' | 'second'>) => {
    if (rect[2] > rect[0] && rect[3] > rect[1]) rows.push({ rect, face, lane, at, ...more })
  }
  let x = 0
  for (const [i, bays] of spine.entries()) {
    const to = cm(x + bays * bay)
    row([x, 0, to, deep], 2, 0, 'corridor')
    row([x, north, to, across], 0, 0, 'corridor')
    x = to
    if (i === spine.length - 1) break
    const [a, b, end] = [cm(x + deep), cm(x + north), cm(x + across)]
    row([x, 0, end, deep], 2, 0, i === door ? 'door' : 'corridor')
    const far = wings[i]
    if (far === undefined) row([x, north, end, across], 0, 0, 'junction')
    else {
      const top = cm(across + far * bay)
      const lane = lanes.push([a, north, b, top]) - 1
      row([x, north, a, across], 0, 0, 'junction', { inner: true })
      row([b, north, end, across], 0, 0, 'junction', { inner: true, second: true })
      row([x, across, a, top], 1, lane, 'corridor')
      row([b, across, end, top], 3, lane, 'corridor')
      ends.push({ lane, side: 2, rect: [x, top, end, top], part: parts.push([x, across, end, top]) - 1 })
    }
    x = end
  }
  lanes[0]![2] = parts[0]![2] = x
  if (!wings.length || spine[0]) ends.unshift({ lane: 0, side: 3, rect: [0, 0, 0, across], part: 0 })
  if (!wings.length || spine.at(-1)) ends.push({ lane: 0, side: 1, rect: [x, 0, x, across], part: 0 })
  return { lanes, rows, ends, parts }
}
