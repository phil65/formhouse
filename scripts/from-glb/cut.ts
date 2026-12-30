/** Cuts through a shape, as lines one can write into a program: closed ones, with few corners. */
import type { Shape, V3 } from './mesh'

export type P2 = [number, number]
export interface Line {
  points: P2[]
  /** Square metres; negative: it goes around a hole. */
  area: number
  /** Its corners west and south, east and north. */
  rect: [number, number, number, number]
}

export const areaOf = (points: readonly P2[]): number =>
  points.reduce((sum, [x, y], i) => {
    const [u, v] = points[(i + 1) % points.length]!
    return sum + (x * v - u * y) / 2
  }, 0)

/** The axis that is cut, and the two along the cut: with x [y, z], with y [x, z], with z [x, y]. */
export const ALONG = [
  [1, 2],
  [0, 2],
  [0, 1],
] as const

/** All closed lines at `at` metres along an axis, the largest first. */
export function cutAt({ corners }: Pick<Shape, 'corners'>, axis: 0 | 1 | 2, at: number): Line[] {
  const [a, b] = ALONG[axis]
  const ends = new Map<string, string[]>()
  const places = new Map<string, P2>()
  const place = (point: P2) => {
    const key = point.map((v) => Math.round(v * 2e4)).join()
    places.set(key, point)
    return key
  }
  // A hair aside: no corner lies on it then.
  const level = at + 1.7e-6
  for (let t = 0; t < corners.length; t += 9) {
    const found: P2[] = []
    for (const [i, j] of [
      [0, 3],
      [3, 6],
      [6, 0],
    ] as const) {
      const [from, to] = [corners[t + i + axis]! - level, corners[t + j + axis]! - level]
      if (from < 0 === to < 0) continue
      const share = from / (from - to)
      found.push([a, b].map((k) => corners[t + i + k]! + (corners[t + j + k]! - corners[t + i + k]!) * share) as P2)
    }
    if (found.length < 2) continue
    const [one, other] = [place(found[0]!), place(found[1]!)]
    if (one === other) continue
    ends.set(one, [...(ends.get(one) ?? []), other])
    ends.set(other, [...(ends.get(other) ?? []), one])
  }
  const lines: Line[] = []
  const open: P2[][] = []
  // Those that end somewhere first, from one end to the other.
  const starts = [...ends].flatMap(([key, next]) => (next.length === 1 ? [key] : []))
  while (ends.size) {
    const start = starts.pop()
    if (start !== undefined && !ends.has(start)) continue
    const first = start ?? ends.keys().next().value!
    const points: P2[] = []
    let last = ''
    let key: string | undefined = first
    while (key !== undefined && ends.has(key)) {
      points.push(places.get(key)!)
      const next: string[] = ends.get(key)!
      ends.delete(key)
      const way: string | undefined = next.find((one) => one !== last && (ends.has(one) || one === first))
      last = key
      key = way === first ? undefined : way
    }
    if (start !== undefined) open.push(points)
    else if (points.length > 2) lines.push(lineOf(points))
  }
  for (const points of joined(open)) if (points.length > 2) lines.push(lineOf(points))
  lines.sort((one, other) => other.area - one.area)
  // One within another goes around a hole.
  return lines.map((line, i) => {
    const around = lines
      .slice(0, i)
      .filter(({ points, rect }) => isWithin(line.points[0]!, rect) && isIn(line.points[0]!, points)).length
    return {
      ...line,
      points: areaOf(line.points) < 0 ? line.points.toReversed() : line.points,
      area: around % 2 ? -line.area : line.area,
    }
  })
}

const lineOf = (points: P2[]): Line => {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)]
  return {
    points,
    area: Math.abs(areaOf(points)),
    rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
  }
}

/** Metres: cloth is often sewn of pieces that don't quite meet, and open where nobody looks. */
const GAP = 0.03

/** Those whose ends are near each other as one. */
function joined(open: P2[][]): P2[][] {
  const all = open.toSorted((a, b) => b.length - a.length)
  for (let i = 0; i < all.length; i++) {
    for (;;) {
      const [x, y] = all[i]!.at(-1)!
      let [near, next, isBack] = [GAP, -1, false]
      for (let k = i + 1; k < all.length; k++)
        for (const back of [false, true]) {
          const [u, v] = all[k]!.at(back ? -1 : 0)!
          const far = Math.hypot(u - x, v - y)
          if (far < near) [near, next, isBack] = [far, k, back]
        }
      const [u, v] = all[i]![0]!
      if (next < 0 || (all[i]!.length > 2 && Math.hypot(u - x, v - y) < near)) break
      const [other] = all.splice(next, 1)
      all[i]!.push(...(isBack ? other!.toReversed() : other!))
    }
  }
  return all
}

const isWithin = ([x, y]: P2, [left, low, right, high]: Line['rect']) =>
  x >= left && x <= right && y >= low && y <= high

function isIn([x, y]: P2, points: readonly P2[]): boolean {
  let inside = false
  for (const [i, [ax, ay]] of points.entries()) {
    const [bx, by] = points.at(i - 1)!
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
  }
  return inside
}

/** The same line with fewer corners, nowhere farther from it than `off`. */
export function simpler(points: readonly P2[], off: number): P2[] {
  const keep = (from: number, to: number): number[] => {
    const [ax, ay] = points[from]!
    const [bx, by] = points[to % points.length]!
    const length = Math.hypot(bx - ax, by - ay)
    let [most, at] = [off, 0]
    for (let i = from + 1; i < to; i++) {
      const [x, y] = points[i]!
      const far = length ? Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / length : Math.hypot(x - ax, y - ay)
      if (far > most) [most, at] = [far, i]
    }
    return at ? [...keep(from, at), at, ...keep(at, to)] : []
  }
  const [x, y] = points[0]!
  const across = points.reduce(
    (far, p, i) => (Math.hypot(p[0] - x, p[1] - y) > Math.hypot(points[far]![0] - x, points[far]![1] - y) ? i : far),
    0,
  )
  const kept = [0, ...keep(0, across), across, ...keep(across, points.length)].map((i) => points[i]!)
  // Where it began need not be a corner.
  const [last, first, next] = [kept.at(-1)!, kept[0]!, kept[1]!]
  const isFlat = Math.abs(areaOf([last, first, next])) * 2 <= off * Math.hypot(next[0] - last[0], next[1] - last[1])
  return isFlat && kept.length > 3 ? kept.slice(1) : kept
}

/** So many points at even distances along it, for a smooth curve. */
export function evenly(points: readonly P2[], count: number): P2[] {
  const lengths = points.map(([x, y], i) => {
    const [u, v] = points[(i + 1) % points.length]!
    return Math.hypot(u - x, v - y)
  })
  const step = lengths.reduce((sum, one) => sum + one, 0) / count
  const found: P2[] = []
  let [i, gone] = [0, 0]
  for (let k = 0; k < count; k++) {
    while (i < points.length - 1 && gone + lengths[i]! < k * step) gone += lengths[i++]!
    const [[x, y], [u, v]] = [points[i]!, points[(i + 1) % points.length]!]
    const share = lengths[i] ? (k * step - gone) / lengths[i]! : 0
    found.push([x + (u - x) * share, y + (v - y) * share])
  }
  return found
}

export const middleOf = ({ low, high }: Pick<Shape, 'low' | 'high'>): V3 => low.map((v, k) => (v + high[k]!) / 2) as V3
