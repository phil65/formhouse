/** Takes a shape apart that nothing simple fits, though it is one skin: a frame, an open box, a tray on legs. */
import type { Part } from '../../src/house/schema'
import { cutAt, type Line, simpler } from './cut'
import { fitsOf, quickFitOf } from './fit'
import { apart, partShapes, type Shape, shapeOf, type V3 } from './mesh'
import { type Apart, offVisible, placesOn, Surface } from './near'

const AXES = [0, 1, 2] as const
type Box = [low: V3, high: V3]
const mm = (n: number) => Math.round(n * 1000) / 1000 + 0
/** Metres: levels that are nearer to each other are one. */
const NEAR = 0.0015
/** Metres: thinner ones come of faces that don't quite meet. */
const THIN = 0.0015
/** More parts than that are no furniture any more, but a grid of dots. */
const MOST = 40
/** Metres: clipped fragments smaller than that are slivers. */
const SLIVER = 0.025

/** The parts it is made of, as shapes of their own, where they come as near to it as this. */
export function split(shape: Shape, most: Apart, canSlice = true, perPart = 0.0004): Shape[] | undefined {
  const surface = new Surface([shape])
  const allPoints = placesOn([shape], 300)
  const visible = allPoints.filter((at) => surface.isSeen(at))
  const given = { surface, points: visible.length ? visible : allPoints }
  const ways = [
    ...(flatShare(shape) >= 0.2 ? [{ parts: boxesIn(shape), each: Math.min(perPart, 0.0003) }] : []),
    ...AXES.map((axis) => ({ parts: slabsIn(shape, axis), each: perPart })),
  ]
    .map(({ parts, each }) => ({
      parts: parts.filter(({ size, thick }) => Math.min(...(size ?? [thick as number])) > THIN),
      each,
    }))
    .filter(({ parts }) => parts.length > 1 && parts.length <= MOST)
    .map(({ parts, each }) => {
      const shapes = partShapes(parts)
      // Each extra part has to save real error.
      const { mean, worst } = offVisible(shape, shapes, 300, given)
      return { shapes, mean, worst, cost: mean + 0.03 * worst + each * (parts.length - 1) }
    })
    .filter(({ mean }) => mean <= Math.min(most.mean, 0.0025))
    .toSorted((a, b) => a.cost - b.cost)
  let best = ways[0]
  // Where flat boxes and straight slabs still miss slanted or crossing parts, slice the triangles themselves.
  if (canSlice && (!best || best.mean > 0.0012 || best.worst > 0.006)) {
    const candidates: { pieces: Shape[]; preCost: number }[] = []
    for (const axis of [2, 0, 1] as const) {
      for (const pieces of slicedIn(shape, axis)) {
        const quickBuilt = partShapes(pieces.map((one) => quickFitOf(one).part))
        const { mean, worst } = offVisible(shape, quickBuilt, 150, given)
        candidates.push({ pieces, preCost: mean + 0.03 * worst + perPart * (pieces.length - 1) })
      }
    }
    candidates.sort((a, b) => a.preCost - b.preCost)
    const preLimit = 1.5 * (most.mean + 0.03 * most.worst)
    for (const { pieces, preCost } of candidates.slice(0, 2)) {
      if (preCost > preLimit) break
      const pieceFits = pieces.map((one) => fitsOf(one)[0]!)
      // Never accept a slice that shreds a mesh into poorly fitting scraps (opens gaps in hollow shells).
      if (pieceFits.some((fit) => fit.mean > Math.max(most.mean, 0.005))) continue
      const built = partShapes(pieceFits.map((fit) => fit.part))
      // A single connected mesh must stay connected after refitting (no floating detached feet).
      if (!areConnected(built)) continue
      const { mean, worst } = offVisible(shape, built, 300, given)
      const cost = mean + 0.03 * worst + perPart * (pieces.length - 1)
      if (!best || cost < best.cost) {
        best = { shapes: pieces, mean, worst, cost }
        break
      }
    }
  }
  if (!best || best.mean > most.mean || best.worst > most.worst) return undefined
  // Don't trade one shape for many thin slabs unless it saves real error per part.
  if (best.cost > most.mean + 0.03 * most.worst) return undefined
  return best.shapes.map(({ corners }) => shapeOf(shape.name, shape.color, shape.material, corners, shape.metal))
}

// ── Along the axes: boards and bars ─────────────────────────────────────────

/** Share of triangle surface area lying on axis-aligned planes (low on soft pillows and cushions). */
function flatShare({ corners }: Shape): number {
  let [flat, total] = [0, 0]
  for (let t = 0; t < corners.length; t += 9) {
    const [ax, ay, az] = [corners[t]!, corners[t + 1]!, corners[t + 2]!]
    const [ux, uy, uz] = [corners[t + 3]! - ax, corners[t + 4]! - ay, corners[t + 5]! - az]
    const [vx, vy, vz] = [corners[t + 6]! - ax, corners[t + 7]! - ay, corners[t + 8]! - az]
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    const area = Math.sqrt(nx * nx + ny * ny + nz * nz)
    if (area < 1e-12) continue
    total += area
    if (Math.max(Math.abs(nx), Math.abs(ny), Math.abs(nz)) > 0.995 * area) flat += area
  }
  return total > 0 ? flat / total : 0
}

/** Where its faces across an axis lie, the largest ones if there are many. */
function levelsOf({ corners, low, high }: Shape, axis: 0 | 1 | 2, most: number, minArea = 2e-5): number[] {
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
  const large = inner.toSorted((one, other) => other.area - one.area).filter(({ area }) => area > minArea)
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
  const [a, b] = [mm(from), mm(to)]
  const part: Part = {
    shape: 'outline',
    outline: cornersOf(line),
    ...(holes.length && { holes: holes.map(cornersOf) }),
    thick: mm(b - a),
  }
  if (axis === 2) return { ...part, flat: true, at: [0, 0, a] }
  // Half-millimetre middle so adjacent slabs meet without a gap.
  const middle = Math.round((a + b) * 1000) / 2000 + 0
  return axis === 1 ? { ...part, at: [0, middle, 0] } : { ...part, at: [middle, 0, 0], rotate: 90 }
}

// ── Cutting the triangles themselves: slanted legs, arms, crossing boards ────

/** Candidate plane sets where a cut across `axis` changes piece count or jumps sharply in area. */
function jumpPlaneSets(shape: Shape, axis: 0 | 1 | 2): number[][] {
  const [low, high] = [shape.low[axis], shape.high[axis]]
  if (high - low < 0.04) return []
  const seenAt = (at: number) => {
    const lines = cutAt(shape, axis, at).filter(({ area }) => area > 2e-5)
    return { count: lines.length, area: lines.reduce((sum, { area }) => sum + area, 0) }
  }
  type Seen = ReturnType<typeof seenAt>
  const differs = (a: Seen, b: Seen) =>
    a.count !== b.count || Math.abs(a.area - b.area) > 0.35 * Math.max(a.area, b.area)
  const found: { at: number; split: boolean; jump: number }[] = []
  const steps = 24
  const span = high - low
  const pad = Math.min(0.012, span * 0.1)
  let [from, before] = [low + pad, seenAt(low + pad)]
  for (let i = 1; i <= steps; i++) {
    const to = low + pad + ((span - 2 * pad) * i) / steps
    const after = seenAt(to)
    if (differs(before, after)) {
      let [a, b] = [from, to]
      while (b - a > 0.001) {
        const middle = (a + b) / 2
        if (differs(before, seenAt(middle))) b = middle
        else a = middle
      }
      const split = before.count !== after.count
      // Ignore pure area tapers near rounded outer shoulders; keep topology splits anywhere inside `pad`.
      if (!split && (a - low < 0.12 * span || high - b < 0.12 * span)) {
        ;[from, before] = [to, after]
        continue
      }
      // Step slightly toward the multi-piece side so a fillet at the junction doesn't keep legs glued together.
      const at = split
        ? before.count > after.count
          ? Math.max(low + 0.004, a - 0.004)
          : Math.min(high - 0.004, b + 0.004)
        : (a + b) / 2
      const jump = Math.abs(after.area - before.area) / Math.max(after.area, before.area, 1e-6)
      if (!found.length || at - found.at(-1)!.at > 0.01) found.push({ at, split, jump })
      else if (split || jump > found.at(-1)!.jump) found[found.length - 1] = { at, split, jump }
    }
    ;[from, before] = [to, after]
  }
  const sets: number[][] = []
  const bySplit = found.filter((one) => one.split).toSorted((a, b) => b.jump - a.jump)
  if (bySplit.length) sets.push([bySplit[0]!.at])
  const strong = found
    .toSorted((a, b) => b.jump - a.jump)
    .slice(0, 2)
    .map(({ at }) => at)
    .toSorted((a, b) => a - b)
  if (strong.length) sets.push(strong)
  return sets
}

/** Splits triangles at `at` along `axis` into those below and those above. */
export function clipTriangles(corners: ArrayLike<number>, axis: 0 | 1 | 2, at: number): [number[], number[]] {
  const [below, above]: [number[], number[]] = [[], []]
  const push = (out: number[], a: V3, b: V3, c: V3) => out.push(...a, ...b, ...c)
  const lerp = (a: V3, b: V3): V3 => {
    const t = (at - a[axis]) / (b[axis] - a[axis])
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
  }
  for (let t = 0; t < corners.length; t += 9) {
    const tri: [V3, V3, V3] = [
      [corners[t]!, corners[t + 1]!, corners[t + 2]!],
      [corners[t + 3]!, corners[t + 4]!, corners[t + 5]!],
      [corners[t + 6]!, corners[t + 7]!, corners[t + 8]!],
    ]
    const low = tri.filter((p) => p[axis] <= at)
    const high = tri.filter((p) => p[axis] > at)
    if (!high.length) {
      // A face lying right on the cut plane belongs to the half its outward normal encloses.
      if (tri.every((p) => Math.abs(p[axis] - at) < 1e-4)) {
        const [a, b, c] = tri
        const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
        const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
        const nAxis = axis === 0 ? uy * vz - uz * vy : axis === 1 ? uz * vx - ux * vz : ux * vy - uy * vx
        push(nAxis < 0 ? above : below, ...tri)
      } else push(below, ...tri)
      continue
    }
    if (!low.length) {
      push(above, ...tri)
      continue
    }
    const [alone, pair, oneOut, twoOut] =
      low.length === 1 ? [low[0]!, high, below, above] : [high[0]!, low, above, below]
    const [p1, p2] = [lerp(alone, pair[0]!), lerp(alone, pair[1]!)]
    push(oneOut, alone, p1, p2)
    push(twoOut, pair[0]!, pair[1]!, p1)
    push(twoOut, pair[1]!, p2, p1)
  }
  return [below, above]
}

/** True when every shape touches the rest within 5 mm (a single connected mesh didn't break apart). */
function areConnected(shapes: readonly Shape[]): boolean {
  if (shapes.length <= 1) return true
  const surfaces = shapes.map((one) => new Surface([one]))
  const near = (a: number, b: number) => {
    const [sa, sb] = [shapes[a]!, shapes[b]!]
    if (AXES.some((k) => sa.low[k] > sb.high[k] + 0.006 || sb.low[k] > sa.high[k] + 0.006)) return false
    const { corners } = sa
    const step = Math.max(3, Math.floor(corners.length / 600) * 3)
    for (let i = 0; i < corners.length; i += step) {
      const [x, y, z] = [corners[i]!, corners[i + 1]!, corners[i + 2]!]
      if (
        x < sb.low[0] - 0.006 ||
        x > sb.high[0] + 0.006 ||
        y < sb.low[1] - 0.006 ||
        y > sb.high[1] + 0.006 ||
        z < sb.low[2] - 0.006 ||
        z > sb.high[2] + 0.006
      )
        continue
      if (surfaces[b]!.nearest([x, y, z]).far < 0.005) return true
    }
    return false
  }
  const seen = new Set<number>([0])
  const queue = [0]
  while (queue.length) {
    const i = queue.pop()!
    for (let j = 0; j < shapes.length; j++) {
      if (!seen.has(j) && (near(i, j) || near(j, i))) {
        seen.add(j)
        queue.push(j)
      }
    }
  }
  return seen.size === shapes.length
}

/** Cuts the mesh at jump planes or flat faces along `axis` and separates disconnected pieces in each slice. */
function slicedIn(shape: Shape, axis: 0 | 1 | 2): Shape[][] {
  const [a, b] = AXES.filter((k) => k !== axis) as [0 | 1 | 2, 0 | 1 | 2]
  const cross = (shape.high[a] - shape.low[a]) * (shape.high[b] - shape.low[b])
  const flat = levelsOf(shape, axis, 2, Math.max(2e-5, 0.04 * cross)).slice(1, -1)
  const sets: { planes: number[]; isFlat: boolean }[] = []
  const add = (planes: number[], isFlat: boolean) => {
    if (!planes.length || planes.length > 4) return
    if (
      sets.some(
        (one) => one.planes.length === planes.length && one.planes.every((v, i) => Math.abs(v - planes[i]!) < 0.006),
      )
    )
      return
    sets.push({ planes, isFlat })
  }
  for (const planes of jumpPlaneSets(shape, axis)) add(planes, false)
  add(flat, true)
  const results: Shape[][] = []
  for (const { planes, isFlat } of sets) {
    let rest: number[] | Float64Array = shape.corners
    const slices: number[][] = []
    for (const at of planes) {
      const [below, above] = clipTriangles(rest, axis, at)
      if (below.length) slices.push(below)
      rest = above
    }
    if (rest.length) slices.push(Array.from(rest))
    const pieces: Shape[] = []
    let forked = false
    for (const slice of slices) {
      let real = 0
      for (const tris of apart(slice)) {
        const own = tris.flatMap((t) => slice.slice(t * 9, t * 9 + 9))
        const part = shapeOf(shape.name, shape.color, shape.material, own, shape.metal)
        const extent = Math.max(...AXES.map((k) => part.high[k] - part.low[k]))
        // Drop tiny slivers and coplanar faces grazed by the cut plane.
        if (extent >= SLIVER && part.high[axis] - part.low[axis] >= 0.003) {
          pieces.push(part)
          if (extent >= 0.08) real++
        }
      }
      if (real >= 2) forked = true
    }
    // Only keep non-flat jump cuts that genuinely fork into separate limbs (don't halve smooth pillows).
    if ((forked || isFlat) && pieces.length >= 2 && pieces.length <= 10) results.push(pieces)
  }
  return results
}
