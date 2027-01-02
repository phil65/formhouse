/** Where a way comes to water: a bridge over a river, a jetty at the end of one that leads into the sea. */
import type { P2 } from '../../house/schema.js'
import { cm, mm, reach, towards } from '../dice.js'
import type { Deck, Way } from '../schema.js'
import { WAY } from '../stand.js'
import { along, lengthOf, turned } from '../ways.js'
import { bridge, jetty, secondJetty } from '../outside/ids.js'
import { type Body, BEYOND } from './body.js'

/** Metres from one look at a way to the next. */
const LOOK = 0.5
/** So far beyond the top of its banks a bridge begins on level ground, and so far it lies on the way. */
const FIRM = 1.5
const LAP = 0.4
/** So much a bridge is wider than its way, and so much higher: nothing flickers, and nobody stumbles. */
const WIDER = 0.5
const OVER = 0.02
/** A longer bridge no village has: the river goes elsewhere. */
const LONGEST = 30
/** How high an arch is, as a share of its length. */
const ARCH = 0.045
/** Metres from the shore a way ends, still on dry sand; the jetty goes on until it is so far in the water. */
const END = 8.6
const OUT = 13
/** Along a shore that draws back it would go on and on. */
const LONGEST_JETTY = 33
const JETTY = 2.2
/** A jetty goes on as its way does, when that leads to the sea at least as much as this (a cosine). */
const AHEAD = 0.82

const angleOf = ([x, y]: P2) => cm(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360)

/** The part of a line from one point on it to another, given as metres from its beginning. One that turns back may lie on its own end: no point comes twice. */
function pieceOf(line: readonly P2[], from: number, to: number): P2[] {
  let run = 0
  const inner = line.filter((p, i) => {
    if (i) run += reach(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1])
    return run > from + 0.3 && run < to - 0.3
  })
  // Subtracting each leg from the full length can leave the last point just out of reach.
  return [along(line, from), ...inner, along(line, to) ?? line.at(-1)]
    .flatMap((p) => (p ? [p.map(mm) as P2] : []))
    .filter((p, i, all) => !i || p[0] !== all[i - 1]![0] || p[1] !== all[i - 1]![1])
}

function deckFrom(id: string, a: P2, b: P2, wide: number): Omit<Deck, 'way' | 'water' | 'height' | 'rise'> {
  const long = reach(b[0] - a[0], b[1] - a[1])
  return {
    id,
    at: [mm((a[0] + b[0]) / 2), mm((a[1] + b[1]) / 2)],
    rotation: angleOf([mm(b[0] - a[0]), mm(b[1] - a[1])]),
    half: [mm(long / 2), mm(wide / 2)],
  }
}

function jettyAt(way: Way, own: P2[], sea: Body, to: P2, id: string): Deck {
  const [before, end] = [own.at(-2)!, own.at(-1)!]
  const long = reach(end[0] - before[0], end[1] - before[1])
  const ahead: P2 = [(end[0] - before[0]) / long, (end[1] - before[1]) / long]
  const [dx, dy] = ahead[0] * to[0] + ahead[1] * to[1] > AHEAD ? ahead : to
  let out = 0
  while (out < LONGEST_JETTY && sea.into([end[0] + dx * out, end[1] + dy * out]) < OUT) out += LOOK
  const tip: P2 = [mm(end[0] + dx * out), mm(end[1] + dy * out)]
  const from: P2 = [mm(end[0] - dx * LAP), mm(end[1] - dy * LAP)]
  return {
    ...deckFrom(id, from, tip, JETTY),
    way: way.id,
    water: sea.water.id,
    // A way with heights of its own doesn't go down with the beach.
    height: mm((way.levels ? 0 : sea.cut(sea.into(end))) + WAY + OVER),
    rise: 0,
  }
}

/** From a wet end, stop at the last sample before dry land. */
function inland(line: P2[], all: number, sea: Body) {
  for (let m = LOOK; m < all; m += LOOK) {
    const p = along(line, m)
    if (p && sea.into(p) < -END) return m - LOOK
  }
  return all
}

/** A way that leads into the sea ends before it, and a jetty goes on. */
export function toShore(given: Way, sea: Body, to: P2, drawn = false): { way: Way; jetties: Deck[] } {
  // One that goes through the whole place goes to the sea, not out of it.
  const isFromIt = given.through && sea.into(given.line[0]!) > -END
  const way = isFromIt ? turned(given) : given
  if (isFromIt && given.is && given.until) delete way.through
  const { line } = way
  const all = lengthOf(line)
  if (drawn && isFromIt && sea.into(line[0]!) >= -END) {
    // Work in from both ends so a dip in the middle cannot cut the way short.
    const from = inland(given.line, all, sea)
    const end = all - inland(line, all, sea)
    if (from >= end) return { way: given, jetties: [] }
    const own = pieceOf(given.line, from, end)
    if (own.length < 2) return { way: given, jetties: [] }
    const cut = { ...given, line: own, until: sea.water.id }
    delete cut.through
    return {
      way: cut,
      jetties: [
        jettyAt(given, own, sea, to, jetty(given)),
        jettyAt(given, own.toReversed(), sea, to, secondJetty(given)),
      ],
    }
  }
  for (let metres = 0; metres < all; metres += LOOK) {
    // Rounding may leave nothing right at its end.
    const p = along(line, metres)
    if (!p || sea.into(p) < -END) continue
    if (way.is && !metres) return { way: given, jetties: [] }
    const own = pieceOf(line, 0, metres)
    return {
      way: { ...way, line: own, until: sea.water.id },
      jetties: [jettyAt(way, own, sea, to, jetty(way))],
    }
  }
  // A turn made to search from the dry end belongs only to a cut that was actually made.
  return { way: isFromIt ? given : away(way, sea), jetties: [] }
}

/** What there is of the ways with a river: they go straight over its bridges. */
export interface Brook {
  ways: Way[]
  bridges: Deck[]
}

/** Whether a jetty would stand in it, or beside it as near as a boat is wide. */
const isAt = (river: Body, { at: [x, y], half, rotation }: Deck) => {
  const [c, s] = towards(rotation)
  return [-1, -0.5, 0, 0.5, 1].some((t) => river.into([x + c * half[0] * t, y + s * half[0] * t]) > -6)
}

/** The samples are the same for every course, even at a bend and at the last fraction of a metre. */
export function samplesOf(ways: readonly Way[]) {
  return ways.map(({ line }) => {
    const all = lengthOf(line)
    const samples = []
    for (let metres = 0; metres < all; metres += LOOK) {
      const p = along(line, metres)
      const q = along(line, metres + 0.1) ?? along(line, metres - 0.1)
      if (p && q) samples.push({ metres, p, dx: (q[1] - p[1]) * 10, dy: (p[0] - q[0]) * 10 })
    }
    return { all, samples }
  })
}

/**
 * Nothing when one of them can't get over it, for it would go along in it or meet it again and again. Nor when a bridge would
 * begin on the beach, where the ground goes down already, or when a jetty is in its mouth.
 */
export function overIt(
  ways: readonly Way[],
  river: Body,
  steps: ReturnType<typeof samplesOf>,
  sea?: Body,
  jetties: readonly Deck[] = [],
): Brook | undefined {
  if (jetties.some((one) => isAt(river, one))) return undefined
  const found: Brook = { ways: [], bridges: [] }
  for (const [i, way] of ways.entries()) {
    const { line, wide } = way
    const { all, samples } = steps[i]!
    let [from, to]: (number | undefined)[] = []
    for (const { metres, p, dx, dy } of samples) {
      if (river.nearBank && !river.nearBank(p, wide / 2 + FIRM + 0.001)) continue
      const isOn = (aside: number) => river.into([p[0] + dx * aside, p[1] + dy * aside]) > -river.bank - FIRM
      if (!isOn(0) && !isOn(wide / 2) && !isOn(-wide / 2)) continue
      from ??= metres
      if (to !== undefined && metres - to > LOOK * 1.5) return undefined
      to = metres
    }
    if (from === undefined || to === undefined) {
      found.ways.push(away(way, river))
      continue
    }
    if (from < 10 || to > all - 6 || to - from > LONGEST) return undefined
    const [a, b] = [along(line, from)!.map(mm) as P2, along(line, to)!.map(mm) as P2]
    const middle: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    // One that only comes near has no use for a bridge.
    if (river.into(middle) < 0) return undefined
    if (sea && [a, b].some((p) => sea.into(p) > -sea.bank)) return undefined
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]].map((n) => n / reach(b[0] - a[0], b[1] - a[1])) as P2
    const ends = [
      [a, -LAP],
      [b, LAP],
    ] as const
    const [start, end] = ends.map(([p, by]): P2 => [p[0] + dx * by, p[1] + dy * by]) as [P2, P2]
    const deck = deckFrom(bridge(way), start, end, wide + WIDER)
    found.bridges.push({
      ...deck,
      way: way.id,
      water: river.water.id,
      height: mm(WAY + OVER),
      rise: cm(2 * deck.half[0] * (way.levels ? 0.025 : ARCH)),
    })
    if (
      way.is &&
      line.some((p) => {
        if (!ways.some((other) => other !== way && other.line.some((q) => q[0] === p[0] && q[1] === p[1]))) return false
        return Math.abs(p[0] - deck.at[0]) < deck.half[0] + wide && Math.abs(p[1] - deck.at[1]) < deck.half[0] + wide
      })
    )
      return undefined
    const whole = [...pieceOf(line, 0, from).slice(0, -1), a, b, ...pieceOf(line, to, all - 0.001).slice(1)]
    if (way.is) whole[whole.length - 1] = line.at(-1)!
    found.ways.push(away({ ...way, line: whole }, river))
  }
  return found
}

/**
 * Beyond the edge of the place a way goes straight on. Where that would lead into water, which goes on beside it, it turns
 * at the edge and goes away from the place as the water does.
 */
function away(way: Way, body: Body): Way {
  if (way.is && way.through) {
    const reversed = turnEnd({ ...way, line: way.line.toReversed() }, body)
    way = { ...way, line: reversed.line.toReversed() }
  }
  return way.until ? way : turnEnd(way, body)
}

function turnEnd(way: Way, body: Body): Way {
  const [before, last] = [way.line.at(-2)!, way.line.at(-1)!]
  const long = reach(last[0] - before[0], last[1] - before[1])
  const step: P2 = [(last[0] - before[0]) / long, (last[1] - before[1]) / long]
  for (let far = 0; far < BEYOND; far += 4) {
    if (body.into([last[0] + step[0] * far, last[1] + step[1] * far]) < -END) continue
    const isX = Math.abs(last[0]) > Math.abs(last[1])
    const out: P2 = isX ? [Math.sign(last[0]), 0] : [0, Math.sign(last[1])]
    const line = [...way.line]
    let at = last
    for (const share of [0.34, 0.67, 1]) {
      const [dx, dy] = [step[0] * (1 - share) + out[0] * share, step[1] * (1 - share) + out[1] * share]
      at = [mm(at[0] + dx * 4), mm(at[1] + dy * 4)]
      line.push(at)
    }
    return { ...way, line }
  }
  return way
}
