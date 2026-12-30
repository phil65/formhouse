/** What of a piece goes where when it gets wider, deeper or higher: boards get longer and not thicker, legs stay at the corners. */
import type { Part } from '../../src/house/schema'
import { areaOf } from './cut'
import type { Furniture } from './furniture'
import type { V3 } from './mesh'
import { type Code, isNear, minus, plus, type Sum, sum, textOf, times } from './sums'

export type Axis = 0 | 1 | 2
/** Where something begins and ends along the three axes. */
export type Ends = [[Sum, Sum], [Sum, Sum], [Sum, Sum]]
export interface Room {
  low: V3
  high: V3
}
export interface Thing extends Room {
  what: string
  part: Part
}
export const NAMES = ['width', 'depth', 'height'] as const

export interface Stretch {
  /** The option for each axis: a round piece has `width` for both. */
  names: (string | undefined)[]
  ends(thing: Thing): Ends
}

const ROUND = new Set(['cylinder', 'ring', 'turned', 'sphere'])
const across = ({ low, high }: Room, k: Axis) => high[k] - low[k]
const middle = ({ low, high }: Room, k: Axis) => (low[k] + high[k]) / 2

const isOn = (one: Room, other: Room) =>
  ([0, 1, 2] as const).every((k) => one.low[k] < other.high[k] + 0.004 && one.high[k] > other.low[k] - 0.004)

/** As wide as deep, and round or with many corners. */
export function isRound(things: readonly Thing[], whole: Room): boolean {
  const [w, d] = [across(whole, 0), across(whole, 1)]
  return (
    Math.abs(w - d) < 0.03 * w &&
    things.some(
      (one) =>
        across(one, 0) > 0.6 * w &&
        across(one, 1) > 0.6 * d &&
        (ROUND.has(one.part.shape) || (one.part.flat && (one.part.outline?.length ?? 0) > 5)),
    )
  )
}

export function stretchOf(things: readonly Thing[], whole: Room, grows: Furniture['grows'], isTable: boolean): Stretch {
  const round = isRound(things, whole)
  const names = NAMES.map((name, k) => (round && k === 1 ? grows.width && 'width' : grows[name] && name))
  const tall = across(whole, 2)
  // Up to there nothing moves: feet and plinths are as high as they are.
  const feet = things
    .filter(({ what, high }) => ['leg', 'plinth'].includes(what) && high[2] < 0.35 * tall)
    .reduce((most, { high }) => Math.max(most, high[2]), 0.04 * tall)
  // Lamp heads (shade, bulb, rim) and table tops with aprons move rigidly together at the top.
  const shadeLow = things
    .filter(({ what }) => ['shade', 'bulb'].includes(what))
    .reduce((least, { low }) => Math.min(least, low[2]), tall)
  const head = isTable ? Math.max(feet + 0.1 * tall, Math.min(tall * 0.65, shadeLow - 0.02)) : tall * 0.95
  /** How much of what is added to the size a place moves along. */
  const share = (k: Axis, at: number): number => {
    if (k === 2) return Math.min(1, Math.max(0, (at - feet) / (head - feet)))
    const half = across(whole, k) / 2
    if (Math.abs(at) < 0.005) return 0
    const edge = round ? 0 : Math.min(0.12, 0.35 * half)
    return Math.min(0.5, Math.max(-0.5, (0.5 * at) / (half - edge)))
  }
  const place = (k: Axis, at: number, much: number): Sum =>
    names[k] && Math.abs(much) > 0.001 ? sum(at - much * across(whole, k), { [names[k]]: much }) : sum(at)
  const isRoundPart = ({ part }: Thing) =>
    ROUND.has(part.shape) ||
    (part.shape === 'body' &&
      (part.sections?.length ?? 0) > 0 &&
      part.sections!.every(([, w, d]) => Math.abs(w! - d!) < 0.03 * Math.max(w!, d!, 0.001)))
  const isRigid = (one: Thing, k: Axis) => {
    const long = across(one, k)
    const size = across(whole, k)
    if (long < Math.max(0.05, 0.06 * size)) return true
    if (one.what === 'handle') return long < 0.25 * size
    if (k < 2 && isRoundPart(one)) return long < 0.5 * size
    if (one.part.shape === 'body' || one.part.rotate) return long < 0.35 * size
    return k < 2 && one.what === 'leg' && long < 0.35 * size
  }
  // What lies on the feet stays there.
  const shareOf = (one: Thing, k: Axis) => (k === 2 && one.low[2] < feet + 0.004 ? 0 : share(k, middle(one, k)))
  const isTiny = (one: Thing) =>
    !['handle', 'leg'].includes(one.what) && Math.max(...one.high.map((v, k) => v - one.low[k]!)) < 0.06
  // What is thin has one place; what ends there goes along with it.
  const posts = ([0, 1, 2] as const).map((k) =>
    things
      .filter((one) => isRigid(one, k) && one.what !== 'handle' && !isTiny(one))
      .map((one) => ({ one, from: one.low[k], to: one.high[k], much: shareOf(one, k) })),
  )
  const shareAt = (k: Axis, at: number) =>
    // What is round gets larger evenly.
    (round && k < 2 ? [] : posts[k]!).find(({ from, to }) => at > from - 0.003 && at < to + 0.003)?.much ?? share(k, at)
  return {
    names,
    ends: (one) =>
      ([0, 1, 2] as const).map((k) => {
        if (isRigid(one, k)) {
          // A fitting goes where that goes on which it sits.
          const post = isTiny(one) ? posts[k]!.find((other) => isOn(one, other.one)) : undefined
          const much = post?.much ?? shareOf(one, k)
          return [place(k, one.low[k], much), place(k, one.high[k], much)]
        }
        return [place(k, one.low[k], shareAt(k, one.low[k])), place(k, one.high[k], shareAt(k, one.high[k]))]
      }) as Ends,
  }
}

/** Seen from above. */
function isCircle({ part, low, high }: Thing): boolean {
  const [w, d] = [high[0] - low[0], high[1] - low[1]]
  if (Math.abs(w - d) > 0.02 * w) return false
  if (part.shape !== 'outline') return ROUND.has(part.shape) && !part.rotate
  return (
    part.flat === true && part.outline!.length > 7 && Math.abs(areaOf(part.outline!) / (w * d) - Math.PI / 4) < 0.07
  )
}

const SIZED = new Set(['box', 'cushion', 'cylinder', 'sphere', 'turned', 'ring'])
/** Metres from an end within which a line keeps its form: the round corner of a headboard. */
const CORNER = 0.12

/** The fields of a part for other ends than those it has; nothing where its shape can't follow. */
export function placed(thing: Thing, ends: Ends, keepsCorners = true): Record<string, Code> | undefined {
  const place = placedBy(thing, ends, keepsCorners)
  if (!place) return undefined
  if (!thing.part.cut?.length) return { ...looksOf(thing.part), ...place }
  const cuts = placedCuts(thing, ends)
  return cuts ? { ...looksOf(thing.part), ...place, cut: cuts } : undefined
}

/** Shifts or stretches cuts that belong to a fitted part (such as the hollow core of a lampshade). */
function placedCuts(thing: Thing, ends: Ends): string | undefined {
  const { part, low, high } = thing
  const delta = ([0, 1, 2] as const).map((k) => minus(ends[k][0], sum(low[k])))
  const stretched = ([0, 1, 2] as const).filter((k) => !isNear(minus(ends[k][1], ends[k][0]), sum(high[k] - low[k])))
  const items: string[] = []
  for (const cut of part.cut ?? []) {
    if (stretched.length && (cut.rotate || cut.shape !== 'cylinder')) return undefined
    const cutAt = (cut.at ?? [0, 0, 0]) as V3
    const nextAt = ([0, 1, 2] as const).map((k) =>
      stretched.includes(k)
        ? k === 2
          ? plus(ends[k][0], sum(cutAt[k] - low[k]))
          : times(plus(...ends[k]), 0.5)
        : plus(sum(cutAt[k]), delta[k]!),
    )
    const size = cut.size
      ? ([0, 1, 2] as const).map((k) =>
          stretched.includes(k)
            ? plus(minus(ends[k][1], ends[k][0]), sum(cut.size![k]! - (high[k] - low[k])))
            : sum(cut.size![k]!),
        )
      : undefined
    const fields: Record<string, Code> = {
      ...looksOf(cut as Part),
      ...(size && { size }),
      at: nextAt,
    }
    items.push(
      `{ ${Object.entries(fields)
        .map(([k, v]) => `${k}: ${textOf(v)}`)
        .join(', ')} }`,
    )
  }
  return `[${items.join(', ')}]`
}

function placedBy(thing: Thing, ends: Ends, keepsCorners = true): Record<string, Code> | undefined {
  const { part, low, high } = thing
  const own = (part.at ?? [0, 0, 0]) as V3
  const isMoved = (k: Axis) => isNear(minus(ends[k][1], ends[k][0]), sum(high[k] - low[k]))
  /** Where a place of the model is now. */
  const spot = (k: Axis, at: number): Sum => {
    const [from, to] = ends[k]
    const long = high[k] - low[k]
    if (isMoved(k) || long < 1e-6) return plus(from, sum(at - low[k]))
    const corner = keepsCorners ? Math.min(CORNER, 0.25 * long) : 0
    if (at - low[k] <= corner) return plus(from, sum(at - low[k]))
    if (high[k] - at <= corner) return plus(to, sum(at - high[k]))
    const share = (at - low[k] - corner) / (long - 2 * corner)
    const [a, b] = [plus(from, sum(corner)), plus(to, sum(-corner))]
    return plus(a, minus(b, a), share)
  }
  const fixed = ([0, 1, 2] as const).filter((k) => !isMoved(k))
  const shifted = () => ([0, 1, 2] as const).map((k) => plus(sum(own[k]), minus(ends[k][0], sum(low[k])))) as Code
  if (!fixed.length) {
    // A rod or curved shell says best where its points lie.
    if (part.path && !part.rotate)
      return {
        ...sameOf(part),
        path: part.path.map((point) => ([0, 1, 2] as const).map((k) => spot(k, point[k]! + own[k]))),
      }
    if (part.lines && !part.rotate)
      return {
        ...sameOf(part),
        lines: part.lines.map((line) =>
          line.map((point) => ([0, 1, 2] as const).map((k) => spot(k, point[k]! + own[k]))),
        ),
      }
    return { ...sameOf(part), at: shifted() }
  }
  const tilt = Array.isArray(part.rotate) ? part.rotate : [0, 0, part.rotate ?? 0]
  // One that only leans back still gets wider.
  const isAcross = !tilt[1] && !tilt[2] && fixed.every((k) => k === 0)
  // And one that is only turned gets higher.
  const isUp = !tilt[0] && !tilt[1] && fixed.every((k) => k === 2)
  // What is round stays round.
  if (isCircle(thing) && !isNear(minus(ends[0][1], ends[0][0]), minus(ends[1][1], ends[1][0]), 0.02, 0.02))
    return undefined
  if (SIZED.has(part.shape) && (!part.rotate || isAcross || isUp)) {
    const size = ([0, 1, 2] as const).map((k) =>
      fixed.includes(k) ? minus(ends[k][1], ends[k][0]) : sum(part.size![k]!),
    )
    const at = ([0, 1, 2] as const).map((k) =>
      fixed.includes(k)
        ? k === 2
          ? ends[k][0]
          : times(plus(...ends[k]), 0.5)
        : plus(sum(own[k]), minus(ends[k][0], sum(low[k]))),
    )
    return { ...sameOf(part), size, at }
  }
  if (part.path && !part.rotate)
    return {
      ...sameOf(part),
      path: part.path.map((point) => ([0, 1, 2] as const).map((k) => spot(k, point[k]! + own[k]))),
    }
  if (part.lines && !part.rotate)
    return {
      ...sameOf(part),
      lines: part.lines.map((line) =>
        line.map((point) => ([0, 1, 2] as const).map((k) => spot(k, point[k]! + own[k]))),
      ),
    }
  if (part.shape === 'body') return bodied(part, own, spot, fixed, shifted)
  if (part.shape === 'outline') return outlined(part, own, low, high, spot, fixed, shifted, ends)
  return undefined
}

/** Which axis of the piece each of its own three goes along, and which way: a body lies, too. */
const LYING: Record<string, [Axis, 1 | -1][]> = {
  '0,0,0': [[0, 1], [1, 1], [2, 1]],
  '180,0,0': [[0, 1], [1, -1], [2, -1]],
  '0,90,0': [[2, -1], [1, 1], [0, 1]],
  '90,0,0': [[0, 1], [2, 1], [1, -1]],
} // prettier-ignore

function bodied(
  part: Part,
  own: V3,
  spot: (k: Axis, at: number) => Sum,
  fixed: readonly Axis[],
  shifted: () => Code,
): Record<string, Code> | undefined {
  const axes = LYING[String(part.rotate ?? [0, 0, 0])]
  if (!axes) return undefined
  const at = shifted() as Sum[]
  for (const k of fixed) at[k] = sum(0)
  /** A place along one of its own axes, in its own frame. */
  const own1 = (i: number, v: number): Sum => {
    const [k, way] = axes[i]!
    return fixed.includes(k) ? times(spot(k, way * v + own[k]), way) : sum(v)
  }
  const sections = part.sections!.map(([z, w, d, x = 0, y = 0]) => {
    const [a, b] = [own1(0, x - w! / 2), own1(0, x + w! / 2)]
    const [c, e] = [own1(1, y - d! / 2), own1(1, y + d! / 2)]
    return [own1(2, z!), minus(b, a), minus(e, c), times(plus(a, b), 0.5), times(plus(c, e), 0.5)]
  })
  return { ...sameOf(part), sections, at }
}

function outlined(
  part: Part,
  own: V3,
  low: V3,
  high: V3,
  spot: (k: Axis, at: number) => Sum,
  fixed: readonly Axis[],
  shifted: () => Code,
  ends: Ends,
): Record<string, Code> | undefined {
  const tilt = Array.isArray(part.rotate) ? part.rotate : [0, 0, part.rotate ?? 0]
  // A flat outline leaning purely back still stretches in width; a nearly-upright flat outline stretches in height.
  const leanAcross = part.flat && !tilt[1] && !tilt[2] && fixed.every((k) => k === 0)
  const smallTiltUp = part.flat && fixed.every((k) => k === 2) && Math.abs(tilt[0]!) <= 10 && Math.abs(tilt[1]!) <= 10
  if (part.rotate && part.rotate !== 90 && !leanAcross && !smallTiltUp) return undefined
  // Which axes its two numbers go along, and which it is thick along.
  const [a, b, c]: [Axis, Axis, Axis] = part.flat ? [0, 1, 2] : part.rotate === 90 ? [1, 2, 0] : [0, 2, 1]
  const at = shifted() as Sum[]
  const next: Record<string, Code> = { ...sameOf(part), at }
  if (fixed.includes(c)) {
    if (smallTiltUp && (tilt[0] || tilt[1])) {
      const scale = 1 / (Math.cos((tilt[0]! * Math.PI) / 180) * Math.cos((tilt[1]! * Math.PI) / 180))
      const grow = minus(minus(ends[c][1], ends[c][0]), sum(high[c] - low[c]))
      next.thick = plus(sum(part.thick as number), times(grow, scale))
    } else {
      next.thick = minus(ends[c][1], ends[c][0])
      at[c] = part.flat ? ends[c][0] : times(plus(...ends[c]), 0.5)
    }
  }
  if (!fixed.includes(a) && !fixed.includes(b)) return next
  for (const k of [a, b]) if (fixed.includes(k)) at[k] = sum(0)
  const line = (points: readonly (readonly number[])[]) =>
    points.map(([x, y]) => [
      fixed.includes(a) ? spot(a, x! + own[a]) : sum(x!),
      fixed.includes(b) ? spot(b, y! + own[b]) : sum(y!),
    ])
  next.outline = line(part.outline!)
  if (part.holes) next.holes = part.holes.map(line)
  return next
}

/** Its lists and its size as they are. */
const sameOf = ({ size, outline, holes, sections, profile, path, lines, thick, widths }: Part): Record<string, Code> =>
  Object.fromEntries(
    Object.entries({ size, outline, holes, sections, profile, path, lines, thick, widths }).filter(
      ([, value]) => value !== undefined,
    ),
  ) as Record<string, Code>

/** What of a part has nothing to do with its place. */
const looksOf = ({
  shape,
  round,
  top,
  bend,
  closed,
  foot,
  smooth,
  flat,
  square,
  hollow,
  sharp,
  half,
  rotate,
}: Part): Record<string, Code> =>
  Object.fromEntries(
    Object.entries({
      shape: `'${shape}'`,
      round,
      top,
      bend,
      closed,
      foot,
      smooth,
      flat,
      square,
      hollow,
      sharp,
      half,
      rotate,
    })
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, typeof value === 'boolean' ? String(value) : value]),
  ) as Record<string, Code>
