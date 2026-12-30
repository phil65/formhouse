/** Which simple shape a connected piece of a model is: tries those there are, and measures how far each is from it. */
import * as THREE from 'three'
import type { Part } from '../../src/house/schema'
import { ALONG, cutAt, evenly, type Line, middleOf, type P2, simpler } from './cut'
import { partShapes, type Shape, shapeOf, type V3 } from './mesh'
import { type Apart, offBetween, placesOn, Surface } from './near'

export interface Fit extends Apart {
  part: Part
}

const mm = (n: number) => Math.round(n * 1000) / 1000 + 0
const all = (list: readonly number[]) => list.map(mm) as V3
const flat = (list: readonly number[]) => list.map(mm) as P2
const EVERY = [0, 1, 2] as const

/** What makes one worse than another, in metres: how far off, where it is farthest, and all the numbers it takes. */
export const costOf = ({ part, mean, worst }: Fit): number => {
  const { outline, holes = [], sections, points, profile, path, shape, rotate } = part
  const count = [outline, ...holes, sections, points, profile, path].flat(2).length
  return (
    mean +
    0.05 * worst +
    0.00004 * count +
    (rotate ? 0.0003 : 0) +
    (['box', 'cylinder', 'sphere'].includes(shape) ? 0 : 0.0003)
  )
}

const known = new Map<string, Fit[]>()

/** The best shapes for it, one of each kind, the best first. In the frame of the shape: its middle on the floor, moved by `at`. */
export function fitsOf(shape: Shape): Fit[] {
  const [x, y] = middleOf(shape)
  const by = all([x, y, shape.low[2]])
  const corners = shape.corners.map((v, i) => v - by[i % 3]!)
  const own = shapeOf('', '', '', corners)
  // Copies of one leg need to be tried once.
  const middle = [0, 1, 2].map((k) => corners.reduce((sum, v, i) => (i % 3 === k ? sum + v : sum), 0) / corners.length)
  // One that leans to the other side has the same middle and the same size, but not the same `leans`.
  const large = Math.max(...own.high.map((v, k) => v - own.low[k]!))
  const leans = [0, 0, 0]
  for (let i = 0; i < corners.length; i += 3)
    for (const k of [0, 1, 2]) {
      const [a, b] = [k, (k + 1) % 3]
      leans[k]! +=
        ((corners[i + a]! - 3 * middle[a]!) * (corners[i + b]! - 3 * middle[b]!) * 3) / corners.length / large
    }
  const key = [
    corners.length,
    ...[...own.low, ...own.high, ...middle, ...leans].map((v) => Math.round(v * 2000)),
  ].join()
  let fits = known.get(key)
  if (!fits) known.set(key, (fits = bestOf(own)))
  return fits.map((fit) => {
    const at = all((fit.part.at ?? [0, 0, 0]).map((v, k) => v + by[k]!))
    return { ...fit, part: { ...fit.part, at } }
  })
}

function bestOf(shape: Shape): Fit[] {
  const best = new Map<string, Fit>()
  const given = { surface: new Surface([shape]), points: placesOn([shape], 300) }
  for (const part of tries(shape)) {
    const [built] = partShapes([part])
    if (!built!.corners.length) continue
    // Neither into the floor nor above it.
    const sinks = Math.abs(built!.low[2] - shape.low[2])
    const { mean, worst } = offBetween(shape, built!, 300, given)
    const fit = { part, mean, worst: Math.max(worst, 4 * sinks) }
    const other = best.get(part.shape)
    if (!other || costOf(fit) < costOf(other)) best.set(part.shape, fit)
    // A board is a board: nothing else has fewer numbers.
    if (part.shape === 'box' && !part.rotate && fit.mean < 0.0006 && fit.worst < 0.003) return [fit]
  }
  return [...best.values()].sort((a, b) => costOf(a) - costOf(b))
}

function* tries(shape: Shape): Generator<Part> {
  const size = shape.high.map((v, k) => v - shape.low[k]!) as V3
  const [x, y] = middleOf(shape)
  const thin = Math.min(...size)
  const at = all([x, y, shape.low[2]])
  // A pane may have no thickness at all.
  yield* soft(size.map((v) => Math.max(v, 0.001)) as V3, at)
  if (thin > 0.0005) {
    yield { shape: 'sphere', size: all(size), at }
    yield* turned(shape, size, at)
    yield* bodies(shape)
    // The same lying down, along x and along y: that is how a cushion bends.
    yield* lying(shape, [0, 90, 0], (x, y, z) => [-z, y, x])
    yield* lying(shape, [90, 0, 0], (x, y, z) => [x, z, -y])
  }
  yield* leaning(shape)
  for (const axis of EVERY) yield* boards(shape, axis, size[axis])
  yield* bars(shape)
  for (const axis of EVERY) yield* loops(shape, axis, size)
}

function* soft(size: V3, at: V3): Generator<Part> {
  for (const round of [0, 0.1, 0.25, 0.45])
    yield { shape: 'box', size: all(size), at: all(at), ...(round && { round: mm(round * Math.min(...size)) }) }
  yield { shape: 'cushion', size: all(size), at: all(at) }
}

// ── A box that isn't level ──────────────────────────────────────────────────

/** Along its own faces: the direction most of its surface looks to, and that of most of the rest across it. */
function facesOf({ corners }: Shape): [THREE.Vector3, THREE.Vector3] | undefined {
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const looks: THREE.Vector3[] = []
  for (let t = 0; t < corners.length; t += 9) {
    a.fromArray(corners, t)
    looks.push(
      b
        .fromArray(corners, t + 3)
        .sub(a)
        .cross(c.fromArray(corners, t + 6).sub(a))
        .clone(),
    )
  }
  const most = (those: THREE.Vector3[]) => {
    const sums: THREE.Vector3[] = []
    for (const look of those.toSorted((one, other) => other.lengthSq() - one.lengthSq())) {
      const length = look.length()
      if (length < 1e-12) break
      const same = sums.find((sum) => Math.abs(sum.dot(look)) > 0.995 * sum.length() * length)
      if (same) same.addScaledVector(look, Math.sign(same.dot(look)))
      else if (sums.length < 40) sums.push(look.clone())
    }
    return sums
      .reduce<THREE.Vector3 | undefined>((m, one) => (!m || one.lengthSq() > m.lengthSq() ? one : m), undefined)
      ?.normalize()
  }
  const first = most(looks)
  if (!first) return undefined
  const across = looks
    .map((look) => look.addScaledVector(first, -look.dot(first)))
    .filter((look) => look.length() > 1e-12)
  const second = most(across)
  return second && [first, second]
}

function* leaning(shape: Shape): Generator<Part> {
  const faces = facesOf(shape)
  if (!faces) return
  const axes = [...faces, faces[0].clone().cross(faces[1])]
  // Each to the axis it is nearest to, so that the angles stay small.
  const order: THREE.Vector3[] = []
  for (const k of [2, 0, 1]) {
    const next = axes.reduce((m, one) => (Math.abs(one.getComponent(k)) > Math.abs(m.getComponent(k)) ? one : m))
    axes.splice(axes.indexOf(next), 1)
    order[k] = next.multiplyScalar(next.getComponent(k) < 0 ? -1 : 1)
  }
  const [right, , up] = order as [THREE.Vector3, THREE.Vector3, THREE.Vector3]
  const back = up.clone().cross(right)
  if (Math.min(right.x, back.y, up.z) > 0.99999) return
  // As it is when these are the axes, then turned back.
  const own = new THREE.Matrix4().makeBasis(right, back, up)
  const turn = (corners: ArrayLike<number>, matrix: THREE.Matrix4) => {
    const at = new THREE.Vector3()
    return Array.from({ length: corners.length / 3 }, (_, i) =>
      at
        .fromArray(corners, i * 3)
        .applyMatrix4(matrix)
        .toArray(),
    ).flat()
  }
  const level = shapeOf('', '', '', turn(shape.corners, own.clone().transpose()))
  const size = level.high.map((v, k) => Math.max(0.001, v - level.low[k]!)) as V3
  const [x, y] = middleOf(level)
  // As objects.ts turns parts: plan axes x, y, z are three's x, -z, y.
  const three = ({ x, y, z }: THREE.Vector3) => new THREE.Vector3(x, z, -y)
  const euler = new THREE.Euler().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(three(right), three(up), three(back).negate()),
    'YZX',
  )
  const degrees = [euler.x, -euler.z, euler.y].map((n) => Math.round(THREE.MathUtils.radToDeg(n) * 10) / 10 + 0) as V3
  const rotate = degrees[0] || degrees[1] ? degrees : degrees[2]
  const tries = [...soft(size, [x, y, level.low[2]]), ...boards(level, 2, size[2])]
  for (const part of tries) yield { ...part, at: all(turn(part.at!, own)), rotate }
}

// ── Cut out of a board ──────────────────────────────────────────────────────

function* boards(shape: Shape, axis: 0 | 1 | 2, thick: number): Generator<Part> {
  yield* bands(shape, axis, thick)
  if (thick < 0.0005) return
  const middle = middleOf(shape)
  // If a crossing notch or seam sits right at the middle, try a quarter of the way in.
  const cut = [0.5, 0.25, 0.75]
    .map((share) => cutAt(shape, axis, shape.low[axis] + share * thick))
    .find(([first, ...rest]) => first && first.area >= 1e-5 && !rest.some(({ area }) => area > first.area * 0.05))
  if (!cut) return
  const [line, ...others] = cut
  if (!line) return
  const holes = others.filter(({ area }) => area < -1e-5)
  const place: Part =
    axis === 2
      ? { shape: 'outline', flat: true, thick: mm(thick), at: [0, 0, mm(shape.low[2])] }
      : axis === 1
        ? { shape: 'outline', thick: mm(thick), at: [0, mm(middle[1]), 0] }
        : { shape: 'outline', thick: mm(thick), at: [mm(middle[0]), 0, 0], rotate: 90 }
  const reach = Math.max(line.rect[2] - line.rect[0], line.rect[3] - line.rect[1])
  for (const round of [0, 0.15, 0.3, 0.48]) {
    const more = round && thick > 0.004 ? { round: mm(round * thick) } : {}
    if (round && !('round' in more)) continue
    const sharp = simpler(line.points, Math.max(0.0015, reach * 0.004))
    if (sharp.length < 3) continue
    const cut = holes.length ? { holes: holes.map(({ points }) => simpler(points, 0.002).map(flat)) } : {}
    if (sharp.length <= 40) yield { ...place, outline: sharp.map(flat), ...cut, ...more }
    // A curve needs fewer points, but can't have corners.
    for (const count of [10, 16])
      if (!holes.length && sharp.length > 8)
        yield { ...place, outline: evenly(line.points, count).map(flat), smooth: true, ...more }
  }
}

/** What goes all around with the same width: the rim of a tray, a hoop of flat iron. */
function* bands(shape: Shape, axis: 0 | 1 | 2, thick: number): Generator<Part> {
  const middle = middleOf(shape)
  const [outer, inner, ...others] = cutAt(shape, axis, middle[axis])
  if (!outer || !inner || others.length || inner.area >= 0) return
  const wide = ({ rect: [w, s, e, n] }: Line) => [e - w, n - s] as const
  const isRound = (line: Line) => {
    const [a, b] = wide(line)
    return Math.abs(a - b) < 0.02 * a && Math.abs(Math.abs(line.area) / (a * b) - Math.PI / 4) < 0.02
  }
  if (!isRound(outer) || !isRound(inner) || thick > wide(outer)[0]) return
  const size: V3 = [wide(outer)[0], wide(outer)[0], wide(outer)[0]]
  size[axis] = thick
  yield {
    shape: 'ring',
    size: all(size),
    at: all([middle[0], middle[1], shape.low[2]]),
    thick: mm((wide(outer)[0] - wide(inner)[0]) / 2),
  }
}

// ── Round ones ──────────────────────────────────────────────────────────────

/** Heights at which it is cut, close to its ends as well. */
const SHARES = [0.01, 0.06, 0.15, 0.3, 0.5, 0.7, 0.85, 0.94, 0.99]

function* turned(shape: Shape, size: V3, at: V3): Generator<Part> {
  const wide = Math.max(size[0], size[1])
  if (Math.abs(size[0] - size[1]) > 0.04 * wide) return
  const rings = SHARES.map((share) => [share, cutAt(shape, 2, shape.low[2] + share * size[2])[0]] as const)
  if (rings.some(([, line]) => !line)) return
  const widths = rings.map(([, line]) => (line!.rect[2] - line!.rect[0]) / wide)
  yield { shape: 'cylinder', size: all(size), at }
  const top = widths[0]! > 0 ? mm(widths.at(-1)! / widths[0]!) : 0
  if (top >= 0.05 && top <= 10)
    yield {
      shape: 'cylinder',
      size: [mm(widths[0]! * wide), mm(widths[0]! * wide), mm(size[2])],
      at,
      top,
    }
  yield {
    shape: 'turned',
    size: all(size),
    at,
    profile: rings.map(([share], i) => [mm(widths[i]!), i ? (i === 8 ? 1 : share) : 0] as P2),
  }
}

function* lying({ corners }: Shape, rotate: V3, upright: (...at: V3) => V3): Generator<Part> {
  const all: number[] = []
  for (let i = 0; i < corners.length; i += 3) all.push(...upright(corners[i]!, corners[i + 1]!, corners[i + 2]!))
  for (const part of bodies(shapeOf('', '', '', all))) yield { ...part, rotate }
}

function* bodies(shape: Shape): Generator<Part> {
  const high = shape.high[2] - shape.low[2]
  const sections = SHARES.flatMap((share) => {
    const [line, other] = cutAt(shape, 2, shape.low[2] + share * high)
    // Two things side by side there: one skin around both would be neither.
    if (!line || (other?.area ?? 0) > 0.1 * line.area) return []
    const [w, s, e, n] = line.rect
    return [
      [
        shape.low[2] + (share === 0.01 ? 0 : share === 0.99 ? 1 : share) * high,
        e - w,
        n - s,
        (w + e) / 2,
        (s + n) / 2,
      ].map(mm),
    ]
  })
  // Those of a flat one are rounded to the same height.
  for (let i = sections.length - 1; i > 0; i--)
    if (sections[i]![0]! - sections[i - 1]![0]! < 0.002) sections.splice(i, 1)
  if (sections.length < 4) return
  // Those the skin goes through anyway say nothing.
  for (let i = sections.length - 2; i > 0; i--) {
    const [below, own, above] = [sections[i - 1]!, sections[i]!, sections[i + 1]!]
    const share = (own[0]! - below[0]!) / (above[0]! - below[0]!)
    if (own.every((v, k) => Math.abs(v - below[k]! - share * (above[k]! - below[k]!)) < 0.0015)) sections.splice(i, 1)
  }
  for (const square of [0, 0.4, 0.8]) yield { shape: 'body', sections, ...(square && { square }) }
}

/** A thin one that goes around and comes back: a rim, a hoop, the piping of a cushion. */
function* loops(shape: Shape, axis: 0 | 1 | 2, size: V3): Generator<Part> {
  const count = 18
  const [a, b] = ALONG[axis]
  if (!size[a] || !size[b]) return
  const middle = middleOf(shape)
  const slotOf = (at: V3) => {
    const turn = Math.atan2((at[b] - middle[b]) / size[b], (at[a] - middle[a]) / size[a])
    return Math.floor((turn / Math.PI / 2 + 0.5) * count) % count
  }
  const sums = Array.from({ length: count }, () => [0, 0, 0, 0])
  for (const at of placesOn([shape], 1000)) for (const [k, v] of [...at, 1].entries()) sums[slotOf(at)]![k]! += v
  if (sums.some(([, , , n]) => !n)) return
  const path = sums.map(([x, y, z, n]) => all([x! / n!, y! / n!, z! / n!]))
  const [from] = cutAt(shape, a, middle[a])
  if (!from) return
  const thick = mm(Math.min(from.rect[2] - from.rect[0], from.rect[3] - from.rect[1]))
  if (thick > 0.001 && thick < Math.min(size[a], size[b]) * 0.2) yield { shape: 'tube', path, closed: true, thick }
}

/** Rods, legs and rails: along the middles of cuts across the longest way through it. */
function* bars(shape: Shape): Generator<Part> {
  const size = shape.high.map((v, k) => v - shape.low[k]!) as V3
  for (const axis of EVERY) {
    if (size[axis] < Math.max(...size) * 0.4) continue
    const cuts = [0.04, 0.27, 0.5, 0.73, 0.96].map((share) => {
      const level = shape.low[axis] + share * size[axis]
      const [line] = cutAt(shape, axis, level)
      if (!line) return undefined
      const [w, s, e, n] = line.rect
      const point: V3 = [0, 0, 0]
      point[axis] = level
      point[ALONG[axis][0]] = (w + e) / 2
      point[ALONG[axis][1]] = (s + n) / 2
      return { point, area: line.area }
    })
    if (cuts.some((one) => !one)) continue
    const [first, last] = [cuts[0]!, cuts[4]!]
    const way = last.point.map((v, k) => v - first.point[k]!) as V3
    const length = Math.hypot(...way)
    if (length < 0.02) continue
    // Cut along an axis, a slanted one looks thicker than it is.
    const slant = Math.abs(way[axis]) / length
    const thickAt = ({ area }: { area: number }) => 2 * Math.sqrt((area * slant) / Math.PI)
    const beyond = (one: V3, sign: number) => one.map((v, k) => v + (way[k]! / 0.92) * 0.04 * sign) as V3
    const [from, to] = [beyond(first.point, -1), beyond(last.point, 1)]
    const thick = mm(thickAt(first))
    if (thick < 0.001 || thick > length * 0.6) continue
    const top = Math.round((thickAt(last) / thickAt(first)) * 100) / 100
    if (!Number.isFinite(top) || top < 0.05 || top > 10) continue
    // One that stands on something is cut level there.
    const more = { thick, ...(Math.abs(top - 1) > 0.05 && { top }), ...(axis === 2 && { foot: true }) }
    yield { shape: 'tube', path: [all(from), all(to)], ...more }
    yield { shape: 'tube', path: [all(from), ...cuts.slice(1, 4).map((one) => all(one!.point)), all(to)], ...more }
  }
}
