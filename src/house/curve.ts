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
  path.filter((p, i) => i === 0 || distance(p, path[i - 1]!) > 1e-4)
