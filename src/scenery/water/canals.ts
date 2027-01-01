/** A level cut with vertical sides. The same offsets give the water's edge and the way along it. */
import { bounds, pointInPolygon } from '../../house/plan.js'
import type { P2 } from '../../house/schema.js'
import { aheadOf, meet } from '../box.js'
import { angleOf, cm, mm, reach, smooth } from '../dice.js'
import { type Heights, nearestOn } from '../ground.js'
import type { Canal } from '../layouts/types.js'
import type { Box, Deck, Way } from '../schema.js'
import { along, crossOf, lengthsOf } from '../ways.js'
import { LEVEL } from './body.js'
import type { Basin } from './index.js'

export function parallel(line: P2[], off: number): P2[] {
  const normals = line.slice(1).map(([x, y], i): P2 => {
    const [a, b] = line[i]!
    const d = reach(x - a, y - b)
    return [(b - y) / d, (x - a) / d]
  })
  return line.map(([x, y], i) => {
    const [a, b] = normals[i - 1] ?? normals[0]!
    const [c, d] = normals[i] ?? normals.at(-1)!
    const k = off / Math.max(0.1, 1 + a * c + b * d)
    return [mm(x + k * (a + c)), mm(y + k * (b + d))]
  })
}

export const banksOf = ({ line, wide }: Canal) => [...parallel(line, -wide / 2), ...parallel(line, wide / 2).reverse()]

/** Split a segment wherever it enters or leaves an outline. */
export function cutsAt(a: P2, b: P2, outlines: P2[][]) {
  const cuts = [0, 1]
  for (const outline of outlines) {
    for (let i = 0; i < outline.length; i++) {
      const hit = crossOf(a, b, outline[i]!, outline[(i + 1) % outline.length]!)
      if (hit) cuts.push(hit[0])
    }
  }
  return cuts.sort((x, y) => x - y)
}
export const between = (a: P2, b: P2, t: number): P2 => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]

/** On a skew crossing one side of the road reaches the bank before the other. */
function wetSpans({ line, wide }: Way, lengths: number[], canals: Canal[], outlines: P2[][]) {
  type Span = { from: number; to: number; water: string }
  const spans: Span[] = []
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!,
      b = line[i]!
    const d = lengths[i]! - lengths[i - 1]!
    const at = (t: number) => lengths[i - 1]! + t * d
    const hits: Span[] = []
    for (const off of [0, -wide / 2, wide / 2]) {
      const shift = ([x, y]: P2): P2 => [x + ((a[1] - b[1]) * off) / d, y + ((b[0] - a[0]) * off) / d]
      const start = shift(a),
        end = shift(b)
      const cuts = cutsAt(start, end, outlines)
      for (let j = 1; j < cuts.length; j++) {
        const lo = cuts[j - 1]!,
          hi = cuts[j]!
        if (hi - lo < 1e-8) continue
        const p = between(start, end, (lo + hi) / 2)
        const k = outlines.findIndex((outline) => pointInPolygon(p, outline))
        if (k >= 0) hits.push({ from: at(lo), to: at(hi), water: canals[k]!.id })
      }
    }
    for (const hit of hits.sort((a, b) => a.from - b.from)) {
      const last = spans.at(-1)
      if (last && hit.from - last.to < 2) last.to = Math.max(last.to, hit.to)
      else spans.push(hit)
    }
  }
  return spans
}

/** One span across the whole wet stretch, even at a confluence or across an intermediate point of the line. */
function acrossCanals(
  way: Way,
  canals: Canal[],
  outlines: P2[][],
  decks: Deck[],
  badCrossings: { id: string; other: string }[],
): Way {
  const { line, wide, id } = way
  let count = decks.filter((deck) => deck.way === id).length
  const lengths = lengthsOf(line)
  const spans = wetSpans(way, lengths, canals, outlines)
  if (!spans.length) return way
  const own: P2[] = []
  let index = 0
  for (const { from, to, water } of spans) {
    if (from < 0.7 || to > lengths.at(-1)! - 0.7 || to - from > 95) {
      badCrossings.push({ id, other: water })
      continue
    }
    const a = along(line, from - 0.65)!.map(mm) as P2
    const b = along(line, to + 0.65)!.map(mm) as P2
    const long = reach(b[0] - a[0], b[1] - a[1])
    while (lengths[index]! < from - 0.651) own.push(line[index++]!)
    while (lengths[index]! <= to + 0.651) {
      if (nearestOn([a, b], line[index]!).far > 0.05) badCrossings.push({ id, other: water })
      index++
    }
    own.push(a, b)
    const half: P2 = [Math.max(3, cm(long / 2 + 0.18)), Math.ceil(wide * 10 + 6) / 20]
    const suffix = ++count > 1 ? '-' + count : ''
    const deck = {
      id: id + '-bridge' + suffix,
      way: id,
      water,
      at: between(a, b, 0.5).map(mm) as P2,
      rotation: angleOf([b[0] - a[0], b[1] - a[1]]),
      half,
      height: 0.13,
      rise: cm(Math.min(1.4, long * 0.058)),
    }
    if (decks.some((other) => meet(deck, other))) badCrossings.push({ id, other: water })
    decks.push(deck)
  }
  return { ...way, line: [...own, ...line.slice(index)] }
}

/** The first point inside the mouth. The natural course was chosen with the unextended cuts as its core. */
function toShore(canal: Canal, other?: Basin): Canal {
  if (!canal.until) return canal
  const water = other?.waters.find((one) => one.id === canal.until)
  if (!water) return canal
  const { line } = canal
  const a = line.at(-2)!,
    b = line.at(-1)!
  const d = reach(b[0] - a[0], b[1] - a[1])
  const end = between(a, b, 1 + 400 / d)
  const cuts = cutsAt(b, end, [water.outline])
  for (let i = 1; i < cuts.length; i++) {
    const t = cuts[i - 1]!,
      u = cuts[i]!
    const p = between(b, end, Math.min(t + 0.01, (t + u) / 2))
    if (pointInPolygon(p, water.outline)) return { ...canal, line: [...line.slice(0, -1), p.map(mm) as P2] }
  }
  return canal
}

export function withCanals(canals: Canal[], ways: Way[], hills: Heights, other?: Basin): Basin {
  const waters = canals
    .map((c) => toShore(c, other))
    .map((c) => ({
      id: c.id,
      kind: 'canal' as const,
      level: LEVEL,
      line: c.line,
      wide: c.line.map(() => c.wide),
      outline: banksOf(c),
    }))
  const outlines = waters.map((w) => w.outline)
  const cuts = outlines.map((outline) => ({ outline, rect: bounds(outline) }))
  const wet = (p: P2) => {
    const [x, y] = p
    for (const {
      outline,
      rect: [w, s, e, n],
    } of cuts)
      if (x >= w && x <= e && y >= s && y <= n && pointInPolygon(p, outline)) return true
    return false
  }
  const rims = outlines.map((outline) => [...outline, outline[0]!])
  const banks = rims.flatMap((line) =>
    line.slice(1).map((b, i) => {
      const a = line[i]!
      return {
        a,
        step: [b[0] - a[0], b[1] - a[1]] as P2,
        west: Math.min(a[0], b[0]),
        east: Math.max(a[0], b[0]),
        south: Math.min(a[1], b[1]),
        north: Math.max(a[1], b[1]),
      }
    }),
  )
  // The hills are flat within nine metres of a wall. Beyond 33 m the wall has no effect.
  const coast = ([x, y]: P2, low = 0, high = Infinity) => {
    let far = high
    for (const { a, step, west, east, south, north } of banks) {
      if (x + far < west || x - far > east || y + far < south || y - far > north) continue
      const dx = step[0],
        dy = step[1]
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)))
      const d = reach(x - (a[0] + t * dx), y - (a[1] + t * dy))
      if (d < far) far = d
      if (far <= low) return low
    }
    return far
  }
  const near = (box: Box, more: number) => {
    const [x, y] = box.at
    const half = box.half.map((d) => d + more) as P2
    const r = reach(...half)
    for (const { a, step, west, east, south, north } of banks) {
      if (x + r < west || x - r > east || y + r < south || y - r > north) continue
      const hit = aheadOf({ ...box, half }, a, step)
      if (hit !== undefined && hit <= 1) return true
    }
    return wet(box.at)
  }
  const bridges = [...(other?.bridges ?? [])]
  const badCrossings: { id: string; other: string }[] = []
  return {
    waters: [...(other?.waters ?? []), ...waters],
    ways: ways.map((way) => acrossCanals(way, canals, outlines, bridges, badCrossings)),
    bridges,
    badCrossings,
    jetties: other?.jetties ?? [],
    hills: (p) => {
      const h = hills(p)
      return h > 0 ? h * smooth((coast(p, 9, 33) - 9) / 24) : h
    },
    off: (p) => Math.min(other?.off(p) ?? Infinity, wet(p) ? -coast(p) : coast(p)),
    isNear: (box, more, quay = more) => near(box, quay) || !!other?.isNear(box, more),
    isWet: (p) => wet(p) || !!other?.isWet(p),
    isBank: (p) => !!other?.isBank(p) || wet(p),
  }
}
