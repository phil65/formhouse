/**
 * Where the stairs go, and how each storey is divided around them: a hall in which they begin and end, and rooms with a
 * door to it. All that is possible is tried in steps, and the best of it is taken.
 */
import type { P2, Rect } from '../../house/schema.js'
import type { Steps } from '../../steps.js'
import { cm, mm } from '../dice.js'
import { type Edge, EDGES, type Shell, spanOf, turnedPoint, turnedRect, turnedShell } from './shell.js'

/** Of the walls that come into a house. */
export const THIN = 0.12
/** Between things and walls. */
const GAP = 0.01
/** What a door needs of a wall, with its frame. */
export const DOORWAY = 1.06
/** Metres to stand on before the first step, which is also where the flight from below ends. */
const LANDING = 1
/** Where the stairs have no more room than their width: enough for a door beside them. */
const NARROW_LANDING = 1.25
const BEFORE_DOOR = 1
/** Width of the stairs, both flights. */
export const STAIRS_WIDE = 1.8

/** Metres: a room is at least so wide, and one for less, such as a bath. */
const ROOM = 2.3
const CLOSET = 1.45
const LARGE = 7
/** Square metres, walls included: less is no room to live in. */
export const LITTLE = 7.5
/** And more is too much for a bath. */
export const MOST_BATH = 18
/** So far from the middle of a storey a room lies at one of its sides. */
export const ASIDE = 0.2
/** Steps in which places for the stairs and for walls are tried. */
const STEP = 1.2

/** One storey; without a hall it stays one room. */
export interface Divided {
  hall: Rect
  parts: Rect[]
}
export interface Layout {
  stairs: {
    position: P2
    rotation: number
    size: [number, number]
    /** Going up around to the right. */ isMirrored: boolean
  }
  storeys: (Divided | undefined)[]
}
/** What a storey has to have room for: dividing it so that something is missing is worse, but no error. */
export interface Need {
  rooms: number
  /** So many of them are no closets. */
  large: number
  /** So many are no larger than a bath. */
  small: number
  /** A large one is wished at this side. */
  side?: Edge
}
export interface Storey {
  shell: Shell
  need: Need
  /** Under a roof that leaves little room: it is only reached, and stays one room. */
  high?: (p: P2) => number
  /** Only the way up to those above, beside a shop: it stays one hall. */
  isWay?: true
}

/** Whether a wall can end there: at no window, no door, and where nothing begins. */
export const isFree = ({ holes }: Shell, edge: Edge, at: number): boolean =>
  !holes.some((one) => one.edge === edge && one.kind !== 'room' && at > one.from - 0.12 && at < one.to + 0.12)

/** The nearest place in one direction for a wall between two sides. */
function snapped(shell: Shell, edges: readonly Edge[], at: number, way: 1 | -1, most = 1.3): number | undefined {
  for (let by = 0; by <= most; by += 0.05) {
    const there = at + by * way
    if (edges.every((edge) => isFree(shell, edge, there))) return there
  }
  return undefined
}

const exact = (rect: Rect) => rect.map(mm) as Rect
const sizeOf = ([w, s, e, n]: Rect) => (e - w) * (n - s)
const overlap = (a: readonly [number, number], b: readonly [number, number]) =>
  Math.min(a[1], b[1]) - Math.max(a[0], b[0])

/** A hall with the stairs in it, which begin at their south side. */
interface Hall {
  rect: Rect
  /** Where one walks along its sides: beside the stairs only where there is room for it. */
  open: [number, number][]
}
function hallOf(rect: Rect, stairs: Rect): Hall {
  const [w, s, e, n] = rect
  const beside = [stairs[0] - w > 0.95, e - stairs[2] > 0.95]
  const front = stairs[1] - 0.1
  return {
    rect,
    open: [
      [s, beside[0] ? n : front],
      [w, e],
      [s, beside[1] ? n : front],
      !beside[0] && !beside[1] ? [0, 0] : n - stairs[3] > 0.95 ? [w, e] : beside[0] ? [w, stairs[0]] : [stairs[2], e],
    ],
  }
}

/** How much of a wall two rectangles share has the hall behind it where one can walk. */
function doorTo(part: Rect, { rect, open }: Hall): boolean {
  return EDGES.some((edge) => {
    const across = ((edge + 2) % 4) as Edge
    if (Math.abs(rect[edge] - part[across]) > 0.01) return false
    return (
      overlap(spanOf(part, across), [
        Math.max(open[edge]![0], spanOf(rect, edge)[0]),
        Math.min(open[edge]![1], spanOf(rect, edge)[1]),
      ]) >= DOORWAY
    )
  })
}
/** What a room is good for, by its size: two small ones are less than one of twice that, and two large ones more. */
function goodOf(part: Rect, shell: Shell): number {
  const [wide, deep] = [part[2] - part[0], part[3] - part[1]]
  const [short, long] = [Math.min(wide, deep), Math.max(wide, deep)]
  const size = wide * deep
  if (short < CLOSET || size < 2.6) return -Infinity
  let [isLight, isEntered] = [false, false]
  for (const { edge, from, to, kind, isWayIn } of shell.holes) {
    if (Math.abs(part[edge] - shell.rect[edge]) > 0.01) continue
    const [low, high] = edge % 2 ? [part[0], part[2]] : [part[1], part[3]]
    if (Math.min(high, to) - Math.max(low, from) <= Math.min(0.3, to - from - 0.01)) continue
    if (kind !== 'room') isLight = true
    if (isWayIn) isEntered = true
  }
  if (short < ROOM || size < LARGE) {
    if (long / short > 3 || isEntered) return -Infinity
    return 1.5 - Math.max(0, long / short - 1.6) * 2
  }
  const good =
    size < 16 ? size * 0.9 - 1.5 : size < 24 ? 12.9 + (size - 16) * 0.7 : 18.5 + (Math.min(size, 40) - 24) * 0.3
  return good - Math.max(0, long / short - 1.5) * 5 - (isLight ? 0 : 4)
}

interface Cut {
  good: number
  parts: Rect[]
}
/** Whether it is a room to live in, and no closet. */
const isLarge = ([w, s, e, n]: Rect) => Math.min(e - w, n - s) >= ROOM && (e - w) * (n - s) >= LITTLE

/** What a part may be, the best first: whole, or as two rooms, the best two of all, without a closet, and with one for a bath. */
function cutsOf(part: Rect, shell: Shell, hall: Hall): Cut[] {
  const toHall = doorTo(part, hall)
  const whole = goodOf(part, shell)
  const cuts: Cut[] = toHall && whole > -Infinity ? [{ good: whole, parts: [part] }] : []
  const [wide, deep] = [part[2] - part[0], part[3] - part[1]]
  const across = wide >= deep
  const [from, to] = across ? [part[0], part[2]] : [part[1], part[3]]
  if (to - from < 2 * CLOSET) return cuts
  const ends = across ? ([1, 3] as const) : ([0, 2] as const)
  let [two, large, small]: (Cut | undefined)[] = []
  for (let at = from + CLOSET; at <= to - CLOSET; at += STEP / 3) {
    if (!ends.every((edge) => Math.abs(part[edge] - shell.rect[edge]) > 0.01 || isFree(shell, edge, at))) continue
    const parts: Rect[] = across
      ? [
          [part[0], part[1], at, part[3]],
          [at, part[1], part[2], part[3]],
        ]
      : [
          [part[0], part[1], part[2], at],
          [part[0], at, part[2], part[3]],
        ]
    const doors = parts.map((one) => doorTo(one, hall))
    if (!doors[0] && !doors[1]) continue
    const good = goodOf(parts[0]!, shell) + goodOf(parts[1]!, shell) - (doors[0] && doors[1] ? 0 : 3.5)
    if (good === -Infinity) continue
    if (!two || good > two.good) two = { good, parts }
    if (parts.every(isLarge) && (!large || good > large.good)) large = { good, parts }
    if (parts.some((one) => sizeOf(one) <= MOST_BATH) && (!small || good > small.good)) small = { good, parts }
  }
  cuts.push(...[two, large, small].filter((one) => one !== undefined))
  // Of two that are as good, the one with fewer rooms.
  return cuts.sort((a, b) => b.good - a.good || a.parts.length - b.parts.length)
}

/** Whether a room lies at a side of the storey: at its wall, and in that half. */
function isAt(part: Rect, rect: Rect, side: Edge): boolean {
  const middle = ([w, s, e, n]: Rect) => (side % 2 ? s + n : w + e) / 2
  return Math.abs(part[side] - rect[side]) < 0.01 && (middle(part) - middle(rect)) * (side < 2 ? -1 : 1) > ASIDE
}

/** What a storey with these rooms lacks. */
function lackOf(parts: readonly Rect[], { rooms, large, small, side }: Need, rect: Rect): number {
  const some = parts.filter(isLarge)
  // One to live in may be a bath, where there are more of them than anybody needs.
  const spare = Math.min(Math.max(0, some.length - large), some.filter((part) => sizeOf(part) <= MOST_BATH).length)
  const few = Math.max(0, large - some.length) * 1.25 + Math.max(0, small - spare - (parts.length - some.length))
  // The largest one is to live in.
  const isLargest = (part: Rect) => !some.some((one) => one !== part && sizeOf(one) >= sizeOf(part))
  const isThere = side === undefined || some.some((part) => isAt(part, rect, side) && !isLargest(part))
  return Math.max(few, rooms - parts.length, 0) * MISSING + (isThere ? 0 : ELSEWHERE)
}

/** One cut of each part, so that the storey as a whole is best. */
function together(all: readonly Cut[][], need: Need, rect: Rect): Cut {
  const first: Cut = { good: 0, parts: [] }
  const joined = (a: Cut, b: Cut): Cut => ({ good: a.good + b.good, parts: [...a.parts, ...b.parts] })
  const usual = all.reduce((sum, [one]) => joined(sum, one!), first)
  usual.good -= lackOf(usual.parts, need, rect)
  if (usual.good === all.reduce((sum, [one]) => sum + one!.good, 0)) return usual
  return all
    .reduce((some, cuts) => some.flatMap((one) => cuts.map((cut) => joined(one, cut))), [first])
    .map((one) => ({ ...one, good: one.good - lackOf(one.parts, need, rect) }))
    .reduce((best, one) => (one.good > best.good + 1e-9 ? one : best), usual)
}

const isEndFree = (part: Rect, shell: Shell): boolean =>
  EDGES.every((edge) => {
    if (Math.abs(part[edge] - shell.rect[edge]) > 0.01) return true
    const around = spanOf(shell.rect, edge)
    return spanOf(part, edge).every((at) => around.some((end) => Math.abs(at - end) < 0.01) || isFree(shell, edge, at))
  })

/** The four sides of a hall with rooms beyond them; each corner of the storey goes to one of the two beside it. */
function* around(hall: Rect, rect: Rect): Generator<Rect[]> {
  const has = EDGES.map((edge) => Math.abs(hall[edge] - rect[edge]) > 0.01)
  const corners = [[0, 1], [2, 1], [2, 3], [0, 3]] as const // prettier-ignore
  const open = corners.flatMap(([a, b], i) => (has[a] && has[b] ? [i] : []))
  for (let bits = 0; bits < 1 << open.length; bits++) {
    /** Whether the side to the west or the east has the corner. */
    const hasIt = corners.map(([a], i) => (open.includes(i) ? (bits & (1 << open.indexOf(i))) > 0 : has[a]!))
    const parts: Rect[] = []
    if (has[0]) parts.push([rect[0], hasIt[0] ? rect[1] : hall[1], hall[0], hasIt[3] ? rect[3] : hall[3]])
    if (has[2]) parts.push([hall[2], hasIt[1] ? rect[1] : hall[1], rect[2], hasIt[2] ? rect[3] : hall[3]])
    if (has[1]) parts.push([hasIt[0] ? hall[0] : rect[0], rect[1], hasIt[1] ? hall[2] : rect[2], hall[1]])
    if (has[3]) parts.push([hasIt[3] ? hall[0] : rect[0], hall[3], hasIt[2] ? hall[2] : rect[2], rect[3]])
    yield parts
  }
}

/** Where the sides of the hall may be, from the stairs outwards. */
function sidesOf(shell: Shell, stairs: Rect, landing: number): [number[], number[], number[], number[]] {
  const { rect, holes } = shell
  const pad = THIN / 2 + GAP
  const needed: Rect = [stairs[0] - pad, stairs[1] - landing - pad, stairs[2] + pad, stairs[3] + pad]
  const ways = holes.filter(({ isWayIn }) => isWayIn)
  return EDGES.map((edge) => {
    const out = edge < 2 ? -1 : 1
    const ends = edge % 2 ? ([0, 2] as const) : ([1, 3] as const)
    const wanted = [needed[edge]]
    // As far as a door to it, and to where one can go past the stairs.
    for (const way of ways)
      if (way.edge % 2 !== edge % 2)
        wanted.push(edge < 2 ? Math.min(needed[edge], way.from - 0.2) : Math.max(needed[edge], way.to + 0.2))
    const all = wanted.flatMap((at) => [ends, [ends[0]], [ends[1]]].map((some) => snapped(shell, some, at, out)))
    const good = all.filter((at) => at !== undefined && (rect[edge] - at) * out >= CLOSET) as number[]
    return [...new Set([...good.map(cm), rect[edge]])]
  }) as [number[], number[], number[], number[]]
}

const HALL_MOST = 24
/** What it is worth that one comes into the house in the hall. */
const AT_DOOR = 11
/** For each room too few to live, cook and sleep, and for each that is wished. */
const MISSING = 8
/** When no room lies where one is wished. */
const ELSEWHERE = 12
/** When there is no way into the room beside this one. */
const CUT_OFF = 30
/** No room is better than that for its size. */
const BEST = 0.81
/** Square metres of the smallest hall there is, and what one is worth. */
const LEAST = 6
const hallGood = (size: number) => 6 - Math.max(0, size - 3) * 0.6
/** No division of a storey is better than that. */
const mostOf = ({ rect, holes }: Shell) =>
  hallGood(LEAST) + (holes.some(({ isWayIn }) => isWayIn) ? AT_DOOR : 0) + BEST * (sizeOf(rect) - LEAST)

/** The best way to divide a storey around stairs that begin at their south side; nothing when none is better than `least`. */
function divided(
  shell: Shell,
  stairs: Rect,
  least: number,
  need: Need,
  landing: number,
): (Divided & { good: number }) | undefined {
  const { rect, holes } = shell
  const [wests, souths, easts, norths] = sidesOf(shell, stairs, landing)
  const ways = holes.filter(({ isWayIn }) => isWayIn)
  let best: (Divided & { good: number }) | undefined
  for (const w of wests)
    for (const e of easts)
      for (const s of souths)
        for (const n of norths) {
          const hall = hallOf([w, s, e, n], stairs)
          const size = sizeOf(hall.rect)
          if (size > HALL_MOST || !isEndFree(hall.rect, shell)) continue
          let good = hallGood(size)
          for (const way of ways) {
            const isIn =
              Math.abs(hall.rect[way.edge] - rect[way.edge]) < 0.01 &&
              overlap(hall.open[way.edge]!, [way.from, way.to]) > Math.min(way.to - way.from, DOORWAY) - 0.02
            good += isIn ? AT_DOOR / ways.length : 0
          }
          if (good + (sizeOf(rect) - size) * BEST <= Math.max(least, best?.good ?? -Infinity)) continue
          for (const all of around(hall.rect, rect)) {
            let sum = good
            let left = sizeOf(rect) - size
            const cuts: Cut[][] = []
            for (const part of all) {
              const some = isEndFree(part, shell) ? cutsOf(part, shell, hall) : []
              const [one] = some
              left -= sizeOf(part)
              if (!one || sum + one.good + left * BEST <= Math.max(least, best?.good ?? -Infinity)) {
                sum = -Infinity
                break
              }
              sum += one.good
              cuts.push(some)
            }
            if (sum === -Infinity) continue
            const { good: rooms, parts } = together(cuts, need, rect)
            sum = good + rooms
            for (const { edge, from, to, kind } of holes) {
              const isThere = (one: Rect) => Math.abs(one[edge] - rect[edge]) < 0.01
              const has = (span: readonly [number, number]) => overlap(span, [from, to]) > DOORWAY + 0.2
              if (kind !== 'room' || (isThere(hall.rect) && has(hall.open[edge]!))) continue
              if (!parts.some((part) => isThere(part) && has(spanOf(part, edge)))) sum -= CUT_OFF
            }
            if (sum > (best?.good ?? -Infinity)) best = { hall: hall.rect, parts, good: sum }
          }
        }
  return best
}

/** Whether stairs may stand there: before no door, with room to step on and off. */
function costOf({ rect, holes, depth }: Shell, stairs: Rect): number {
  const [w, s, e, n] = stairs
  const wanted: Rect = [w, s - LANDING, e, n]
  if (EDGES.some((edge) => (edge < 2 ? wanted[edge] - rect[edge] : rect[edge] - wanted[edge]) < depth[edge] - 0.001))
    return Infinity
  let cost = 0
  for (const { edge, from, to, kind } of holes) {
    if (kind === 'room') continue
    const off = Math.abs(stairs[edge] - rect[edge]) - depth[edge]
    const covered = overlap(spanOf(stairs, edge), [from, to])
    if (kind === 'window') cost += off < 0.45 && covered > 0.1 ? 9 * Math.min(1, covered / (to - from)) : 0
    else if (off < BEFORE_DOOR && covered > -0.1) return Infinity
  }
  return cost
}

/** What a storey is worth that stays one room around the stairs. */
const UNDIVIDED = -8
/** So few rooms a storey of several has at least. */
export const FEW = 2
/** Metres from one step to the next, up and along. */
const RISE = 0.18
const TREAD = 0.24
/** As deep as stairs in two flights have to be to get so high. */
const deepFor = (rise: number): number => {
  const walked = (rise / RISE) * TREAD
  const half = STAIRS_WIDE / 2
  return cm(Math.min(3, Math.max(2.05, half + (walked - (Math.PI * half) / 2) / 2)))
}
/** So high it has to be where one steps off them. */
const HEADROOM = 1.9

interface Best {
  good: number
  quarters: number
  stairs: Rect
  divided: Layout['storeys']
  isMirrored: boolean
}

/**
 * `storeys`: from the one with the door to the last one that is to be reached. The stairs go up in one place, one flight over
 * the other. Nothing when they have no room.
 */
export function* layoutOf(storeys: readonly Storey[], rise: number): Steps<Layout | undefined> {
  const size: [number, number] = [STAIRS_WIDE, deepFor(rise)]
  let best: Best | undefined
  const landing = storeys.some(({ isWay }) => isWay) ? NARROW_LANDING : LANDING
  const isReached = storeys.map(({ high, isWay }) => !!high || !!isWay)
  /** Where one is like another below it, that has been divided already. */
  const texts = storeys.map(({ shell, need }) => JSON.stringify([shell, need]))
  const alike = texts.map((text) => texts.indexOf(text))
  /** One that stays a single room lacks all the others, too. */
  const undivided = storeys.map(({ need }) => UNDIVIDED - Math.max(0, need.rooms - FEW) * MISSING)
  const needs = [0, 1, 2, 3].map((quarters) =>
    storeys.map(({ need: { side, ...need } }): Need => {
      return side === undefined ? need : { ...need, side: ((side + quarters) % 4) as Edge }
    }),
  )
  const turned = [0, 1, 2, 3].map((quarters) => storeys.map(({ shell }) => turnedShell(shell, quarters)))
  function* attempt(quarters: number, places: Rect[]): Steps {
    const shells = turned[quarters]!
    for (const stairs of places) {
      yield
      let good = 0
      for (const shell of shells) good -= costOf(shell, stairs)
      if (good === -Infinity) continue
      const sides = [false, true].filter((isMirrored) =>
        storeys.every(({ high }, i) => {
          if (!high || !i) return true
          // They end at the left of where they began.
          const x = isMirrored ? stairs[2] - 0.45 : stairs[0] + 0.45
          return [0.1, -0.5].every((off) => high(turnedPoint([x, stairs[1] + off], (4 - quarters) % 4)) >= HEADROOM)
        }),
      )
      if (!sides.length) continue
      /** The best that can still come of the storeys that are left. */
      let hope = 0
      for (const [i, shell] of shells.entries()) hope += isReached[i] ? 0 : mostOf(shell)
      const made: ((Divided & { good: number }) | undefined)[] = []
      for (const [i, shell] of shells.entries()) {
        const isWhole = isReached[i]!
        if (!isWhole) hope -= mostOf(shell)
        const least = (best?.good ?? -Infinity) - good - hope
        const one =
          isWhole || least > mostOf(shell)
            ? undefined
            : (made[alike[i]!] ?? divided(shell, stairs, Math.max(least, undivided[i]!), needs[quarters]![i]!, landing))
        made.push(one)
        good += one?.good ?? (isWhole ? 0 : undivided[i]!)
      }
      if (!best || good > best.good + 1e-6)
        best = {
          good,
          quarters,
          stairs,
          isMirrored: sides[0]!,
          divided: made.map((one) => one && { hall: one.hall, parts: one.parts }),
        }
    }
  }
  for (const [quarters, shells] of turned.entries()) {
    // One can't walk around stairs that fill the way up: they begin on the side of the door.
    const isBehind = storeys.some(
      ({ isWay }, i) => isWay && !shells[i]!.holes.some((one) => one.isWayIn && one.edge === 1),
    )
    if (!isBehind) yield* attempt(quarters, placesFor(shells, size))
  }
  // And a step less far around the best one.
  if (best) {
    const { quarters, stairs } = best as Best
    const near = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => [(x * STEP) / 2, (y * STEP) / 2] as const))
    const places = near.map(([x, y]) => [stairs[0] + x, stairs[1] + y, stairs[2] + x, stairs[3] + y].map(cm) as Rect)
    yield* attempt(
      quarters,
      places.filter((_, k) => k !== 4),
    )
  }
  if (!best) return undefined
  const { quarters, stairs, divided: made, isMirrored } = best as Best
  const back = (4 - quarters) % 4
  const [w, s, e, n] = stairs
  return {
    stairs: {
      position: turnedPoint([(w + e) / 2, (s + n) / 2], back).map(cm) as P2,
      rotation: back * 90,
      size,
      isMirrored,
    },
    storeys: made.map(
      (one) =>
        one && {
          hall: exact(turnedRect(one.hall, back)),
          parts: one.parts.map((part) => exact(turnedRect(part, back))),
        },
    ),
  }
}

/** Along the walls, and so far from them that a room fits between. */
function placesFor(shells: readonly Shell[], [wide, deep]: [number, number]): Rect[] {
  const most = (edge: Edge) => {
    const all = shells.map(({ rect, depth }) => rect[edge] + (edge < 2 ? 1 : -1) * (depth[edge] + GAP))
    return edge < 2 ? Math.max(...all) : Math.min(...all)
  }
  const [w, s, e, n] = EDGES.map(most) as Rect
  const between = (from: number, to: number, room: number, first: number) => {
    const all: number[] = []
    for (let at = from + room; at <= to - room; at += STEP) all.push(at)
    return [...new Set([first, ...all].map(cm))]
  }
  const xs = [...between(w, e - wide, ROOM, w), e - wide]
  const ys = between(s + LANDING, n - deep, CLOSET, n - deep)
  /** First where most of them are good: then many others need no closer look. */
  const inside = (x: number, y: number) => Number(x > w && x < e - wide) + Number(y < n - deep)
  return xs
    .flatMap((x) => ys.map((y): Rect => [x, y, x + wide, y + deep]))
    .sort((a, b) => inside(a[0], a[1]) - inside(b[0], b[1]))
}

/** No room is made smaller than half of that where there are no stairs, and so no hall. */
const DIVISIBLE = 24

/** A storey without stairs as two rooms, or as many as are needed as long as they are large; they lead into each other. */
export function partsOf(shell: Shell, { rooms }: Pick<Need, 'rooms'>): Rect[] {
  const parts = [shell.rect]
  while (parts.length < Math.max(2, rooms)) {
    const largest = parts.reduce((a, b) => (sizeOf(b) > sizeOf(a) ? b : a))
    const two = parts.length === 1 || sizeOf(largest) >= DIVISIBLE ? halvesOf(shell, largest) : undefined
    if (!two) break
    parts.splice(parts.indexOf(largest), 1, ...two)
  }
  return parts
}

function halvesOf(shell: Shell, rect: Rect): [Rect, Rect] | undefined {
  let best: { good: number; two: [Rect, Rect] } | undefined
  for (const across of [true, false]) {
    const [from, to] = across ? [rect[0], rect[2]] : [rect[1], rect[3]]
    for (let at = from + ROOM; at <= to - ROOM; at += STEP / 8) {
      if (
        !(across ? ([1, 3] as const) : ([0, 2] as const)).every(
          (edge) => Math.abs(rect[edge] - shell.rect[edge]) > 0.01 || isFree(shell, edge, at),
        )
      )
        continue
      const two: [Rect, Rect] = across
        ? [[rect[0], rect[1], cm(at), rect[3]], [cm(at), rect[1], rect[2], rect[3]]]
        : [[rect[0], rect[1], rect[2], cm(at)], [rect[0], cm(at), rect[2], rect[3]]] // prettier-ignore
      const good = goodOf(two[0], shell) + goodOf(two[1], shell)
      if (good > (best?.good ?? -Infinity)) best = { good, two }
    }
  }
  return best?.two
}
