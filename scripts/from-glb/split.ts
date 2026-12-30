/** Takes a shape apart that nothing simple fits, though it is one skin: a frame, an open box, a tray on legs. */
import type { Part } from '../../src/house/schema'
import { cutAt, type Line, simpler } from './cut'
import { partShapes, type Shape, shapeOf, type V3 } from './mesh'
import { type Apart, offBetween } from './near'

const AXES = [0, 1, 2] as const
type Box = [low: V3, high: V3]
const mm = (n: number) => Math.round(n * 1000) / 1000 + 0
/** Metres: levels that are nearer to each other are one. */
const NEAR = 0.0015
/** Metres: thinner ones come of faces that don't quite meet. */
const THIN = 0.0015
/** More parts than that are no furniture any more, but a grid of dots. */
const MOST = 40

/** The parts it is made of, as shapes of their own, where they come as near to it as this. */
export function split(shape: Shape, most: Apart): Shape[] | undefined {
  const ways = [boxesIn(shape), ...AXES.map((axis) => slabsIn(shape, axis))]
    .map((parts) => parts.filter(({ size, thick }) => Math.min(...(size ?? [thick as number])) > THIN))
    .filter((parts) => parts.length > 1 && parts.length <= MOST)
    .map((parts) => {
      const shapes = partShapes(parts)
      // Each part has to be worth it.
      const whole = shapeOf('', '', '', shapes.flatMap(({ corners }) => [...corners])) // prettier-ignore
      const { mean, worst } = offBetween(shape, whole, 600)
      return { shapes, mean, worst, cost: mean + 0.03 * worst + 0.00004 * parts.length }
    })
    .toSorted((a, b) => a.cost - b.cost)
  const best = ways[0]
  if (!best || best.mean > most.mean || best.worst > most.worst) return undefined
  return best.shapes.map(({ corners }) => shapeOf(shape.name, shape.color, shape.material, corners, shape.metal))
}

// ── Along the axes: boards and bars ─────────────────────────────────────────

/** Where its faces across an axis lie, the largest ones if there are many. */
function levelsOf({ corners, low, high }: Shape, axis: 0 | 1 | 2, most: number): number[] {
  const [a, b] = AXES.filter((k) => k !== axis) as [0 | 1 | 2, 0 | 1 | 2]
  const found: { at: number; area: number }[] = []
  for (let t = 0; t < corners.length; t += 9) {
    const [p, q, r] = [0, 3, 6].map((i) => corners[t + i + axis]!) as V3
    if (Math.max(p, q, r) - Math.min(p, q, r) > 1e-4) continue
    const [u, v] = [3, 6].map((i) => [corners[t + i + a]! - corners[t + a]!, corners[t + i + b]! - corners[t + b]!])
    const area = Math.abs(u![0]! * v![1]! - u![1]! * v![0]!) / 2
    const same = found.find(({ at }) => Math.abs(at - p) < NEAR)
    if (!same) found.push({ at: p, area })
    else {
      if (area > same.area) same.at = p
      same.area += area
    }
  }
  const inner = found.filter(({ at }) => at > low[axis] + NEAR && at < high[axis] - NEAR)
  const large = inner.toSorted((one, other) => other.area - one.area).filter(({ area }) => area > 2e-5)
  return [low[axis], ...large.slice(0, most).map(({ at }) => at).toSorted((one, other) => one - other), high[axis]] // prettier-ignore
}

/** How often it goes around a place: 1 within, 0 outside, and in between where it has holes. */
export function around({ corners }: Shape, [x, y, z]: V3): number {
  let sum = 0
  for (let t = 0; t < corners.length; t += 9) {
    const [ax, ay, az] = [corners[t]! - x, corners[t + 1]! - y, corners[t + 2]! - z]
    const [bx, by, bz] = [corners[t + 3]! - x, corners[t + 4]! - y, corners[t + 5]! - z]
    const [cx, cy, cz] = [corners[t + 6]! - x, corners[t + 7]! - y, corners[t + 8]! - z]
    const [a, b, c] = [Math.sqrt(ax * ax + ay * ay + az * az), Math.sqrt(bx * bx + by * by + bz * bz), Math.sqrt(cx * cx + cy * cy + cz * cz)] // prettier-ignore
    const volume = ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)
    const flat = a * b * c + (ax * bx + ay * by + az * bz) * c + (bx * cx + by * cy + bz * cz) * a + (cx * ax + cy * ay + cz * az) * b // prettier-ignore
    sum += Math.atan2(volume, flat)
  }
  return Math.abs(sum / (2 * Math.PI))
}

/** Boxes that fill the same room, the largest first. */
function boxesIn(shape: Shape): Part[] {
  const levels = AXES.map((axis) => levelsOf(shape, axis, 18))
  const middle = (axis: number, i: number) => (levels[axis]![i]! + levels[axis]![i + 1]!) / 2
  return filledBy(levels, (x, y, z) => around(shape, [middle(0, x), middle(1, y), middle(2, z)]) > 0.5).map(boxPart)
}

export const boxPart = ([low, high]: Box): Part => ({
  shape: 'box',
  size: high.map((v, k) => mm(v - low[k]!)) as V3,
  at: [mm((low[0] + high[0]) / 2), mm((low[1] + high[1]) / 2), mm(low[2])],
})

/** The cells of a grid that are full, joined to as few and as large boxes as one easily finds. */
export function filledBy(levels: readonly number[][], isFull: (x: number, y: number, z: number) => boolean): Box[] {
  const [nx, ny, nz] = levels.map((all) => all.length - 1) as V3
  const at = (x: number, y: number, z: number) => (z * ny + y) * nx + x
  const full = new Uint8Array(nx * ny * nz)
  const open = new Set<number>()
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++)
        if (isFull(x, y, z)) {
          full[at(x, y, z)] = 1
          open.add(at(x, y, z))
        }
  const cells = (from: V3, to: V3, each: (i: number) => boolean) => {
    for (let z = from[2]; z <= to[2]; z++)
      for (let y = from[1]; y <= to[1]; y++) for (let x = from[0]; x <= to[0]; x++) if (!each(at(x, y, z))) return false
    return true
  }
  /** As far as it goes, one axis after the other. */
  const grown = (cell: V3, order: readonly number[]): [V3, V3] => {
    const [from, to] = [[...cell] as V3, [...cell] as V3]
    for (const k of order)
      for (const [end, step] of [
        [from, -1],
        [to, 1],
      ] as const) {
        // prettier-ignore
        for (;;) {
          const next = end[k]! + step
          if (next < 0 || next >= levels[k]!.length - 1) break
          const [a, b] = [[...from] as V3, [...to] as V3]
          a[k] = b[k] = next
          if (!cells(a, b, (i) => full[i] === 1)) break
          end[k] = next
        }
      }
    return [from, to]
  }
  const long = (k: number, i: number) => levels[k]![i + 1]! - levels[k]![i]!
  const news = ([from, to]: [V3, V3]) => {
    let sum = 0
    for (let z = from[2]; z <= to[2]; z++)
      for (let y = from[1]; y <= to[1]; y++)
        for (let x = from[0]; x <= to[0]; x++) if (open.has(at(x, y, z))) sum += long(0, x) * long(1, y) * long(2, z)
    return sum
  }
  const boxes: Box[] = []
  while (open.size && boxes.length <= MOST) {
    let [best, most] = [undefined as [V3, V3] | undefined, 0]
    const tried = new Set<string>()
    for (const i of open) {
      const cell: V3 = [i % nx, Math.floor(i / nx) % ny, Math.floor(i / nx / ny)]
      for (const order of ORDERS) {
        const box = grown(cell, order)
        const key = box.join()
        if (tried.has(key)) continue
        tried.add(key)
        const size = news(box)
        if (size > most * 1.0001) [best, most] = [box, size]
      }
    }
    if (!best) break
    const [from, to] = trimmed(best, (i) => open.has(i), cells)
    cells(from, to, (i) => (open.delete(i), true))
    boxes.push([from.map((i, k) => levels[k]![i]!) as V3, to.map((i, k) => levels[k]![i + 1]!) as V3])
  }
  return boxes
}
const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]] as const // prettier-ignore

/** Without the ends that are already in another one. */
function trimmed(
  [from, to]: [V3, V3],
  isOpen: (i: number) => boolean,
  cells: (from: V3, to: V3, each: (i: number) => boolean) => boolean,
): [V3, V3] {
  for (const k of AXES)
    for (const end of [from, to]) {
      const layer = () => [from, to].map((one) => one.map((v, i) => (i === k ? end[k] : v)) as V3) as [V3, V3]
      while (from[k] < to[k] && cells(...layer(), (i) => !isOpen(i))) end[k] += end === from ? 1 : -1
    }
  return [from, to]
}

// ── Any outline, as long as it goes straight on ─────────────────────────────

const STEPS = 64

/** Where a cut across an axis suddenly looks different: a rim ends there, or a rail begins. */
function stepsOf(shape: Shape, axis: 0 | 1 | 2): number[] {
  const [low, high] = [shape.low[axis], shape.high[axis]]
  const seenAt = (at: number) => {
    const lines = cutAt(shape, axis, at).filter(({ area }) => Math.abs(area) > 2e-5)
    return { count: lines.length, area: lines.reduce((sum, { area }) => sum + area, 0) }
  }
  type Seen = ReturnType<typeof seenAt>
  const differs = (a: Seen, b: Seen) =>
    a.count !== b.count || Math.abs(a.area - b.area) > 0.06 * Math.max(a.area, b.area)
  const found: number[] = []
  let [from, before] = [low + 0.0005, seenAt(low + 0.0005)]
  for (let i = 1; i <= STEPS; i++) {
    const to = low + 0.0005 + ((high - low - 0.001) * i) / STEPS
    const after = seenAt(to)
    if (differs(before, after)) {
      let [a, b] = [from, to]
      while (b - a > 0.0004) {
        const middle = (a + b) / 2
        if (differs(before, seenAt(middle))) b = middle
        else a = middle
      }
      found.push((a + b) / 2)
    }
    ;[from, before] = [to, after]
  }
  return [low, ...found, high]
}

/** Cut into slabs between its faces across an axis; in each what one sees in a cut, as a board as thick as the slab. */
function slabsIn(shape: Shape, axis: 0 | 1 | 2): Part[] {
  const levels = stepsOf(shape, axis)
  if (levels.length > 12) return []
  const slabs = levels.slice(1).flatMap((to, i) => {
    const from = levels[i]!
    return to - from < 0.002 ? [] : [{ from, to, lines: cutAt(shape, axis, (from + to) / 2) }]
  })
  // What goes on behind the next level is one part.
  const [done, open]: [Run[], Run[]] = [[], []]
  for (const { from, to, lines } of slabs) {
    const outer = lines.filter(({ area }) => area > 2e-5)
    const runs = outer.map((line): Run => ({
      from,
      to,
      line,
      holes: lines.filter((hole) => hole.area < -2e-5 && isWithin(hole, line)),
    }))
    for (const run of open.splice(0)) {
      const next = runs.findIndex((one) => Math.abs(one.from - run.to) < NEAR && isSame(one, run))
      if (next < 0) done.push(run)
      else open.push({ ...run, to: runs.splice(next, 1)[0]!.to })
    }
    open.push(...runs)
  }
  const isFilled = (run: Run, from: number, to: number) =>
    slabs
      .filter((slab) => slab.from > from - NEAR && slab.to < to + NEAR)
      .every(({ lines }) => lines.some((line) => line.area > 0 && isWithin(run.line, line, 0.002)))
  return throughOthers([...done, ...open], isFilled).map((run) => boardOf(axis, run))
}

interface Run {
  from: number
  to: number
  line: Line
  holes: Line[]
}

/** A leg that a rail or a board meets halfway up is one leg all the same. */
function throughOthers(runs: Run[], isFilled: (run: Run, from: number, to: number) => boolean): Run[] {
  const rest = runs.toSorted((a, b) => a.from - b.from)
  const all: Run[] = []
  while (rest.length) {
    let run = rest.shift()!
    for (;;) {
      const next = rest.findIndex(
        (one) => one.from > run.to - NEAR && isSame(one, run) && isFilled(run, run.to, one.from),
      )
      if (next < 0) break
      run = { ...run, to: rest.splice(next, 1)[0]!.to }
    }
    all.push(run)
  }
  return all
}

const isWithin = ({ rect: [a, b, c, d] }: Line, { rect: [w, s, e, n] }: Line, slack = 0) =>
  a >= w - slack && b >= s - slack && c <= e + slack && d <= n + slack
const isSame = (one: Pick<Run, 'line' | 'holes'>, other: Pick<Run, 'line' | 'holes'>) =>
  one.holes.length === other.holes.length &&
  one.line.rect.every((v, k) => Math.abs(v - other.line.rect[k]!) < NEAR) &&
  Math.abs(one.line.area - other.line.area) < 0.08 * one.line.area

function boardOf(axis: 0 | 1 | 2, { from, to, line, holes }: Run): Part {
  const off = Math.max(0.0008, Math.max(line.rect[2] - line.rect[0], line.rect[3] - line.rect[1]) * 0.003)
  const cornersOf = ({ points }: Line) => simpler(points, off).map((point) => point.map(mm) as [number, number])
  const part: Part = {
    shape: 'outline',
    outline: cornersOf(line),
    ...(holes.length && { holes: holes.map(cornersOf) }),
    thick: mm(to - from),
  }
  if (axis === 2) return { ...part, flat: true, at: [0, 0, mm(from)] }
  const middle = mm((from + to) / 2)
  return axis === 1 ? { ...part, at: [0, middle, 0] } : { ...part, at: [middle, 0, 0], rotate: 90 }
}
