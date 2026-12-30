/** A river: from one edge of the place to the other, past the square, or into the sea. */
import type { P2 } from '../../house/schema.js'
import type { Core } from '../box.js'
import { bumps, mm, reach, smooth, within } from '../dice.js'
import { nearestOn, STEP } from '../ground.js'
import { BEYOND, type Body, fromTowards, LEVEL, seenTowards } from './body.js'

const BANK = 3.5
const DEEPEST = 1.3
/** From the houses around the square to the middle of it, and from there to the edge of the place, at least. */
const OFF = 13
const EDGE = 14
/** So many metres before its mouth it begins to get wider, and how much. */
const MOUTH = 30
const WIDER = 0.7
/** Nothing further away from it matters. */
const FAR = 90

const cut = (into: number): number => {
  if (into <= -BANK) return 0
  const share = (into + BANK) / BANK
  return into <= 0 ? LEVEL * share * (0.4 + 0.6 * share) : LEVEL - Math.min(DEEPEST, 0.5 * into)
}

export interface Course {
  /** The direction it flows, one of the four sides. */
  to: P2
  /** On which side of the square, seen that way. */
  hand: 1 | -1
  /** One of several for the same place. */
  n: number
  /** Keep a strip free on the far bank for streets of its own. */
  span?: number
}

/** Nothing where it would come too near to `core`: the houses around the square, or all of a city. */
export function riverAt(
  { to, hand, n, span }: Course,
  name: string | undefined,
  { seed, size, core }: { seed: number; size: number; core: Core },
  sea?: Body,
): Body | undefined {
  const half = size / 2
  const near = core.out(fromTowards([0, hand], to)) + OFF
  const room = Math.min(span ?? Infinity, half - EDGE - near)
  if (room < 1) return undefined
  const who = [seed, 'river', to[0], to[1], hand, n]
  const bends = Math.min(9, room / 2)
  const [bend, breadth] = [bumps(52, ...who, 'bend'), bumps(40, ...who, 'wide')]
  // Beside the square it is as near as it may be, and at the edge somewhere else.
  const ends = [-1, 1].map((end) =>
    within([core.isRound ? Math.max(0, near - 45) : near, near + room], ...who, 'end', end),
  ) as P2
  const usual = within([6, 9], seed, 'river', 'wide')
  /** Its middle, so many metres ahead of the square. At the edge it goes straight on, as the ground does beyond it. */
  const aside = (ahead: number) => {
    const far = Math.min(half, Math.abs(ahead))
    const end = ends[ahead < 0 ? 0 : 1]
    const own = near + bends + (end - near - bends) * smooth((far - 28) / (half - 28))
    const calm = 1 - smooth((far - half + 34) / 26)
    return mm(hand * (own + 2 * bends * calm * (bend(Math.max(-half, Math.min(half, ahead)), 0) - 0.5)))
  }
  const shore = sea && ((ahead: number) => sea.into(fromTowards([ahead, aside(ahead)], to)))
  const count = Math.round(size / STEP)
  const along = [-half - BEYOND, ...Array.from({ length: count + 1 }, (_, i) => mm((i / count - 0.5) * size))]
  if (!sea) along.push(half + BEYOND)
  // In the sea its bed goes on for some metres.
  const middle = along.filter((ahead) => !shore || shore(ahead) < 14).map((ahead): P2 => [ahead, aside(ahead)])
  const mouth = shore ? middle.find(([ahead]) => shore(ahead) >= 0)?.[0] : undefined
  const wideAt = (ahead: number) => {
    const more = mouth === undefined ? 0 : WIDER * smooth((ahead - mouth + MOUTH) / MOUTH)
    return mm(usual * (0.85 + 0.3 * breadth(Math.max(-half, Math.min(half, ahead)), 0)) * (1 + more))
  }
  if (middle.some((p) => core.off(fromTowards(p, to)) < OFF)) return undefined
  const first = middle[1]![0]
  const step = size / count
  const into = (p: P2): number => {
    const [ahead, left] = seenTowards(p, to)
    const off = Math.abs(left - aside(ahead))
    if (off > FAR) return -FAR
    // The nearest piece of it is no further ahead or behind than it is aside.
    const at = (ahead - first) / step + 1
    const pieces = Math.ceil(off / step) + 1
    const from = Math.min(middle.length - 2, Math.max(0, Math.floor(at) - pieces))
    const end = Math.min(middle.length, Math.max(from + 2, Math.ceil(at) + pieces + 1))
    const near = nearestOn(middle, [ahead, left], from, end)
    return wideAt(near.at[0]) / 2 - near.far
  }
  // Any point on the bank has a piece of the centre line within half the widest mouth plus BANK.
  // Include even the submerged end, which the visible outline leaves out.
  const strip = 12
  const bands = new Map<number, P2>()
  const radius = 9 + BANK
  for (let i = 1; i < middle.length; i++) {
    const a = middle[i - 1]!,
      b = middle[i]!
    for (let k = Math.floor((a[0] - radius) / strip); k <= Math.floor((b[0] + radius) / strip); k++) {
      const [low, high] = bands.get(k) ?? [Infinity, -Infinity]
      bands.set(k, [Math.min(low, a[1], b[1]), Math.max(high, a[1], b[1])])
    }
  }
  const nearBank = (p: P2, margin: number) => {
    const ahead = p[0] * to[0] + p[1] * to[1],
      left = p[1] * to[0] - p[0] * to[1]
    for (let k = Math.floor((ahead - margin) / strip); k <= Math.floor((ahead + margin) / strip); k++) {
      const band = bands.get(k)
      if (band && left >= band[0] - radius - margin && left <= band[1] + radius + margin) return true
    }
    return false
  }
  // Told as far as it is one: to the shore of the sea.
  const told: { at: P2; wide: number }[] = []
  const banks: [P2[], P2[]] = [[], []]
  const cutAt = (p: P2, q: P2): P2 | undefined => {
    if (!sea) return undefined
    const [a, b] = [p, q].map((one) => sea.into(fromTowards(one, to))) as P2
    const t = a / (a - b)
    return a < 0 && b >= 0 ? [mm(p[0] + (q[0] - p[0]) * t), mm(p[1] + (q[1] - p[1]) * t)] : undefined
  }
  const isLand = (p: P2) => !sea || sea.into(fromTowards(p, to)) < 0
  let last: [P2, P2, P2] | undefined
  for (const [i, p] of middle.entries()) {
    const [before, after] = [middle[Math.max(0, i - 1)]!, middle[Math.min(middle.length - 1, i + 1)]!]
    const long = reach(after[0] - before[0], after[1] - before[1])
    const [dx, dy] = [(after[0] - before[0]) / long, (after[1] - before[1]) / long]
    const wide = wideAt(p[0])
    const sides = [1, -1].map((side): P2 => [mm(p[0] - (dy * side * wide) / 2), mm(p[1] + (dx * side * wide) / 2)])
    const now: [P2, P2, P2] = [p, sides[0]!, sides[1]!]
    for (const [k, one] of now.entries()) {
      const end = last && cutAt(last[k]!, one)
      const found = isLand(one) ? one : end
      if (!found) continue
      if (k === 0) told.push({ at: found, wide })
      else banks[k - 1]!.push(found)
    }
    last = now
  }
  return {
    water: {
      id: 'river',
      kind: 'river',
      ...(name !== undefined && { name }),
      outline: [...banks[1], ...banks[0].toReversed()].map((p) => fromTowards(p, to)),
      line: told.map(({ at }) => fromTowards(at, to)),
      wide: told.map(({ wide }) => wide),
    },
    into,
    bank: BANK,
    nearBank,
    cut,
    clear: 4.5,
  }
}
