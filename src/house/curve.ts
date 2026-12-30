/** The smooth line through the points of a tube or an outline: what is built follows it, and sizes count it. */

const distance = (a: number[], b: number[]) => Math.hypot(...a.map((v, k) => v - b[k]!))

/**
 * Points along a centripetal Catmull-Rom curve, eight for each given one but at most `most`. Between the given points it
 * bulges out. A `closed` one doesn't repeat its first point at the end.
 */
export function curved(points: number[][], closed: boolean, most: number): number[][] {
  const { length } = points
  if (length < 2) return points
  const count = Math.min(most, length * 8)
  const pieces = closed ? length : length - 1
  // Beyond an open end it goes on as it came.
  const beyond = (end: number[], before: number[]) => end.map((v, k) => 2 * v - before[k]!)
  const at = (i: number): number[] => {
    if (closed) return points[(i + length) % length]!
    if (i < 0) return beyond(points[0]!, points[1]!)
    return points[i] ?? beyond(points[length - 1]!, points[length - 2]!)
  }
  return Array.from({ length: closed ? count : count + 1 }, (_, n) => {
    const along = (n / count) * pieces
    const i = Math.min(pieces - 1, Math.floor(along))
    const t = along - i
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)] as const
    // Doubled points have no distance.
    const b = Math.sqrt(distance(p1, p2)) || 1
    const a = Math.sqrt(distance(p0, p1)) || b
    const c = Math.sqrt(distance(p2, p3)) || b
    const [t2, t3] = [t * t, t * t * t]
    return p1.map((from, k) => {
      const [x0, to, x3] = [p0[k]!, p2[k]!, p3[k]!]
      const start = b * ((from - x0) / a - (to - x0) / (a + b) + (to - from) / b)
      const end = b * ((to - from) / b - (x3 - from) / (b + c) + (x3 - to) / c)
      return (2 * t3 - 3 * t2 + 1) * from + (t3 - 2 * t2 + t) * start + (3 * t2 - 2 * t3) * to + (t3 - t2) * end
    })
  })
}

/** The points of a path without those that are doubled: they have no direction. */
export const distinct = (path: number[][]): number[][] =>
  path.reduce<number[][]>((kept, p) => (kept.length && distance(p, kept.at(-1)!) <= 1e-4 ? kept : [...kept, p]), [])

const minus = (a: number[], b: number[]) => a.map((v, k) => v - b[k]!)
const dot = (a: number[], b: number[]) => a.reduce((sum, v, k) => sum + v * b[k]!, 0)
/** Degrees of a bend that one straight piece takes; of a wide one, as around a pitch, it would be seen. */
const FACET = 12
const FACET_WIDE = 6
/** Metres: files have their numbers to a tenth of a millimetre, so where one bend goes on from another is no closer. */
const NEAR = 2e-4

/** Straight between the points, with every corner rounded by this radius, or by less where there is no room for it. */
export function bentLine(points: number[][], closed: boolean, radius: number): number[][] {
  const { length } = points
  if (length < 3 || radius <= 0) return points
  const corners = points.map((p, i) => {
    const [before, after] = closed ? [points.at(i - 1)!, points[(i + 1) % length]!] : [points[i - 1], points[i + 1]]
    if (!before || !after) return [p]
    const [a, b] = [minus(before, p), minus(after, p)]
    const [la, lb] = [Math.hypot(...a), Math.hypot(...b)]
    const between = Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (la * lb))))
    const turn = Math.PI - between
    // Straight on, or back the same way: there is no corner to round.
    if (turn < 0.01 || between < 0.01) return [p]
    const half = Math.tan(between / 2)
    const share = (i_: number) => (!closed && (i_ === 0 || i_ === length - 1) ? 1 : 0.5)
    const [from, to] = [(i - 1 + length) % length, (i + 1) % length]
    const far = Math.min(radius / half, la * share(from), lb * share(to))
    const own = far * half
    const [ua, ub] = [a.map((v) => v / la), b.map((v) => v / lb)]
    const inward = ua.map((v, k) => v + ub[k]!)
    const size = Math.hypot(...inward)
    const middle = p.map((v, k) => v + (inward[k]! / size) * Math.hypot(far, own))
    const start = p.map((v, k) => v + ua[k]! * far)
    const out = minus(start, middle).map((v) => v / own)
    // Across it, the way the line comes in.
    const on = ua.map((v) => -v)
    const count = Math.max(2, Math.ceil((turn * 180) / Math.PI / (own > 2 ? FACET_WIDE : FACET)))
    return Array.from({ length: count + 1 }, (_, n) => {
      const angle = (turn * n) / count
      return middle.map((v, k) => v + own * (Math.cos(angle) * out[k]! + Math.sin(angle) * on[k]!))
    })
  })
  // What is left between two bends, or before the first, would be a stretch too short to have a direction.
  const line: number[][] = []
  for (const [n, corner] of corners.entries()) {
    const near = corner.length > 1 || (corners[n - 1]?.length ?? 0) > 1 ? NEAR : 1e-6
    for (const [i, p] of corner.entries())
      if (!line.length || distance(p, line.at(-1)!) > (i ? 1e-6 : near)) line.push(p)
  }
  if (closed && line.length > 3 && distance(line[0]!, line.at(-1)!) <= NEAR) line.pop()
  return line.length > 1 ? line : points
}
