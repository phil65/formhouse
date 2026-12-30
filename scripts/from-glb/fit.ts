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
  const { outline, holes = [], sections, points, profile, path, lines = [], shape, rotate } = part
  const count = [outline, ...holes, sections, points, profile, path, ...lines].flat(2).length
  return (
    mean +
    0.05 * worst +
    0.00004 * count +
    (rotate ? 0.0003 : 0) +
    (['box', 'cylinder', 'sphere'].includes(shape) ? 0 : 0.0003)
  )
}

/** Moves a part and any cuts on it by `by` (rounded to the millimetre). */
export function shiftPart(part: Part, by: V3): Part {
  const move = (at: readonly number[] | undefined) => all((at ?? [0, 0, 0]).map((v, k) => v + by[k]!))
  return {
    ...part,
    at: move(part.at),
    ...(part.cut && { cut: part.cut.map((cut) => ({ ...cut, at: move(cut.at) })) }),
  }
}

/** By a key that says little: two shapes with the same one are compared, as a square post may weigh what a round one does. */
const known = new Map<string, { own: Shape; fits: Fit[] }[]>()
const quickKnown: typeof known = new Map()
/** Metres: copies in one file differ by less. */
const SAME = 5e-4
const isSame = (one: Shape, other: Shape): boolean =>
  one.corners.every((v, i) => Math.abs(v - other.corners[i]!) < SAME) || offBetween(one, other, 140).worst < SAME
const fitsIn = (all: typeof known, key: string, shape: Shape): Fit[] | undefined =>
  all.get(key)?.find(({ own }) => isSame(own, shape))?.fits
function keep(all: typeof known, key: string, own: Shape, fits: Fit[]): Fit[] {
  all.set(key, [...(all.get(key) ?? []), { own, fits }])
  return fits
}

function centeredKey(shape: Shape): { by: V3; own: Shape; key: string } {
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
  return { by, own, key }
}

/** The best shapes for it, one of each kind, the best first. In the frame of the shape: its middle on the floor, moved by `at`. */
export function fitsOf(shape: Shape): Fit[] {
  const { by, own, key } = centeredKey(shape)
  const fits = fitsIn(known, key, own) ?? keep(known, key, own, bestOf(own))
  return fits.map((fit) => ({ ...fit, part: shiftPart(fit.part, by) }))
}

/** Fast axis-aligned pre-fit for ranking split planes before running full `fitsOf`. */
export function quickFitOf(shape: Shape): Fit {
  const { by, own, key } = centeredKey(shape)
  const fits = fitsIn(known, key, own) ?? fitsIn(quickKnown, key, own) ?? keep(quickKnown, key, own, bestOf(own, true))
  const fit = fits[0]!
  return { ...fit, part: shiftPart(fit.part, by) }
}

function bestOf(shape: Shape, quick = false): Fit[] {
  const best = new Map<string, Fit>()
  const samples = quick ? 140 : 300
  const given = { surface: new Surface([shape]), points: placesOn([shape], samples) }
  const tryPart = (part: Part) => {
    const [built] = partShapes([part])
    if (!built!.corners.length) return undefined
    // Neither into the floor nor above it.
    const sinks = Math.abs(built!.low[2] - shape.low[2])
    const { mean, worst } = offBetween(shape, built!, samples, given)
    const fit = { part, mean, worst: Math.max(worst, 4 * sinks) }
    const other = best.get(part.shape)
    if (!other || costOf(fit) < costOf(other)) best.set(part.shape, fit)
    return fit
  }
  for (const part of axisTries(shape, given.surface)) {
    const fit = tryPart(part)
    // A board is a board: nothing else has fewer numbers.
    if (fit && part.shape === 'box' && !part.rotate && fit.mean < 0.0006 && fit.worst < 0.003) return [fit]
  }
  if (
    !quick &&
    ![...best.values()].some(
      ({ part, mean, worst }) =>
        ['box', 'cylinder', 'sphere', 'turned'].includes(part.shape) && mean < 0.0008 && worst < 0.004,
    )
  ) {
    for (const part of extraTries(shape)) tryPart(part)
  }
  return [...best.values()].sort((a, b) => costOf(a) - costOf(b))
}

function* axisTries(shape: Shape, surface: Surface): Generator<Part> {
  const size = shape.high.map((v, k) => v - shape.low[k]!) as V3
  const [x, y] = middleOf(shape)
  const thin = Math.min(...size)
  const at = all([x, y, shape.low[2]])
  // A pane may have no thickness at all.
  yield* soft(size.map((v) => Math.max(v, 0.001)) as V3, at, shape)
  if (thin > 0.0005) {
    yield { shape: 'sphere', size: all(size), at }
    yield* turned(shape, size, at, surface)
    yield* bodies(shape)
    // The same lying down, along x and along y: that is how a cushion bends.
    yield* lying(shape, [0, 90, 0], (x, y, z) => [-z, y, x])
    yield* lying(shape, [90, 0, 0], (x, y, z) => [x, z, -y])
  }
  for (const axis of EVERY) yield* boards(shape, axis, size[axis])
}

function* extraTries(shape: Shape): Generator<Part> {
  const size = shape.high.map((v, k) => v - shape.low[k]!) as V3
  yield* leaning(shape)
  yield* sheets(shape, size)
  yield* bars(shape)
  for (const axis of EVERY) yield* loops(shape, axis, size)
}

function* soft(size: V3, at: V3, shape?: Shape): Generator<Part> {
  for (const round of [0, 0.1, 0.25, 0.45])
    yield { shape: 'box', size: all(size), at: all(at), ...(round && { round: mm(round * Math.min(...size)) }) }
  if (shape && size[2] > 0.03) {
    const [low] = cutAt(shape, 2, shape.low[2] + 0.08 * size[2])
    const [high] = cutAt(shape, 2, shape.low[2] + 0.92 * size[2])
    if (low && high) {
      const [w0, d0] = [low.rect[2] - low.rect[0], low.rect[3] - low.rect[1]]
      const [w1, d1] = [high.rect[2] - high.rect[0], high.rect[3] - high.rect[1]]
      if (w0 > 0.005 && d0 > 0.005) {
        const [rx, ry] = [w1 / w0, d1 / d0]
        const top = mm((rx + ry) / 2)
        if (Math.abs(rx - ry) < 0.15 && Math.abs(top - 1) > 0.06 && top >= 0.15 && top <= 6) {
          const base: V3 = [mm(w0 / (1 + (top - 1) * 0.08)), mm(d0 / (1 + (top - 1) * 0.08)), mm(size[2])]
          if (base[0] >= 0.002 && base[1] >= 0.002) {
            yield { shape: 'box', size: base, at: all(at), top }
            yield { shape: 'box', size: base, at: all(at), top, round: mm(0.15 * Math.min(...base)) }
          }
        }
      }
    }
  }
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

/** Principal axes of the surface by Jacobi eigen-decomposition of its covariance matrix. */
function principalOf(shape: Shape): [THREE.Vector3, THREE.Vector3] | undefined {
  const pts = placesOn([shape], 250)
  if (pts.length < 6) return undefined
  const mean: V3 = [0, 0, 0]
  for (const p of pts) for (const k of EVERY) mean[k] += p[k] / pts.length
  const m = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ]
  for (const p of pts) {
    const d = [p[0] - mean[0], p[1] - mean[1], p[2] - mean[2]]
    for (let i = 0; i < 3; i++) for (let j = i; j < 3; j++) m[i]![j]! += d[i]! * d[j]!
  }
  m[1]![0] = m[0]![1]!
  m[2]![0] = m[0]![2]!
  m[2]![1] = m[1]![2]!
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]
  for (let iter = 0; iter < 15; iter++) {
    let [p, q, best] = [0, 1, Math.abs(m[0]![1]!)]
    for (const [i, j] of [
      [0, 2],
      [1, 2],
    ] as const)
      if (Math.abs(m[i]![j]!) > best) [p, q, best] = [i, j, Math.abs(m[i]![j]!)]
    if (best < 1e-12) break
    const tau = (m[q]![q]! - m[p]![p]!) / (2 * m[p]![q]!)
    const t = Math.sign(tau || 1) / (Math.abs(tau) + Math.sqrt(1 + tau * tau))
    const c = 1 / Math.sqrt(1 + t * t)
    const s = t * c
    const [app, aqq, apq] = [m[p]![p]!, m[q]![q]!, m[p]![q]!]
    m[p]![p] = app - t * apq
    m[q]![q] = aqq + t * apq
    m[p]![q] = m[q]![p] = 0
    for (let r = 0; r < 3; r++) {
      if (r !== p && r !== q) {
        const [arp, arq] = [m[r]![p]!, m[r]![q]!]
        m[r]![p] = m[p]![r] = c * arp - s * arq
        m[r]![q] = m[q]![r] = s * arp + c * arq
      }
      const [vrp, vrq] = [v[r]![p]!, v[r]![q]!]
      v[r]![p] = c * vrp - s * vrq
      v[r]![q] = s * vrp + c * vrq
    }
  }
  const vec = (col: number) => new THREE.Vector3(v[0]![col], v[1]![col], v[2]![col]).normalize()
  return [vec(0), vec(1)]
}

/** Euler degrees in formhouse's frame for a local basis (right, back, up). */
function rotateFor(right: THREE.Vector3, back: THREE.Vector3, up: THREE.Vector3): number | V3 {
  const three = ({ x, y, z }: THREE.Vector3) => new THREE.Vector3(x, z, -y)
  const euler = new THREE.Euler().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(three(right), three(up), three(back).negate()),
    'YZX',
  )
  const degrees = [euler.x, -euler.z, euler.y].map((n) => {
    const deg = Math.round(THREE.MathUtils.radToDeg(n) * 10) / 10 + 0
    return Math.abs(deg) < 1 ? 0 : deg
  }) as V3
  return degrees[0] || degrees[1] ? degrees : degrees[2]
}

function* leaning(shape: Shape): Generator<Part> {
  const bases: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = []
  for (const pair of [facesOf(shape), principalOf(shape)]) {
    if (!pair) continue
    const axes = [...pair, pair[0].clone().cross(pair[1])]
    // Each to the axis it is nearest to, so that the angles stay small.
    const order: THREE.Vector3[] = []
    for (const k of [2, 0, 1]) {
      const next = axes.reduce((m, one) => (Math.abs(one.getComponent(k)) > Math.abs(m.getComponent(k)) ? one : m))
      axes.splice(axes.indexOf(next), 1)
      order[k] = next.multiplyScalar(next.getComponent(k) < 0 ? -1 : 1)
    }
    const [right, , up] = order as [THREE.Vector3, THREE.Vector3, THREE.Vector3]
    const back = up.clone().cross(right)
    if (Math.min(right.x, back.y, up.z) > 0.9985) continue
    if (bases.some(([r, b, u]) => Math.min(r.dot(right), b.dot(back), u.dot(up)) > 0.998)) continue
    bases.push([right, back, up])
  }
  const turn = (corners: ArrayLike<number>, matrix: THREE.Matrix4) => {
    const at = new THREE.Vector3()
    return Array.from({ length: corners.length / 3 }, (_, i) =>
      at
        .fromArray(corners, i * 3)
        .applyMatrix4(matrix)
        .toArray(),
    ).flat()
  }
  for (const [right, back, up] of bases) {
    // As it is when these are the axes, then turned back.
    const own = new THREE.Matrix4().makeBasis(right, back, up)
    const level = shapeOf('', '', '', turn(shape.corners, own.clone().transpose()))
    const size = level.high.map((v, k) => Math.max(0.001, v - level.low[k]!)) as V3
    const [x, y] = middleOf(level)
    const rotate = rotateFor(right, back, up)
    const flipped = rotateFor(right, back.clone().negate(), up.clone().negate())
    const isRoundish =
      Math.abs(size[0] - size[1]) <= 0.08 * Math.max(size[0], size[1]) && Math.min(...size) > 0.015 && size[2] > 0.025
    const levelTries = [
      ...soft(size, [x, y, level.low[2]], level),
      // A pure Z-turn already has an exact upright flat outline without rotating.
      ...(up.z < 0.998 ? [...boards(level, 2, size[2])] : []),
      ...(isRoundish ? [...turned(level, size, [x, y, level.low[2]], new Surface([level]))] : []),
    ]
    for (const part of levelTries) {
      const isFlipped = Array.isArray(part.rotate) && part.rotate[0] === 180
      const rot = isFlipped ? flipped : rotate
      yield {
        ...part,
        at: all(turn(part.at!, own)),
        rotate: rot,
        ...(part.cut && { cut: part.cut.map((cut) => ({ ...cut, at: all(turn(cut.at!, own)), rotate: rot })) }),
      }
    }
  }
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
    return (
      Math.abs(a - b) < 0.02 * a &&
      Math.abs(Math.abs(line.area) / (a * b) - Math.PI / 4) < 0.02 &&
      simpler(line.points, Math.max(0.001, a * 0.003)).length > 10
    )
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

/** Simplifies an open polyline (2D or 3D) with Ramer-Douglas-Peucker. */
function simplifyLine<P extends readonly number[]>(points: readonly P[], off: number): P[] {
  const keep = (from: number, to: number): number[] => {
    const [a, b] = [points[from]!, points[to]!]
    const way = a.map((v, k) => b[k]! - v)
    const lenSq = way.reduce((s, v) => s + v * v, 0)
    let [most, at] = [off, 0]
    for (let i = from + 1; i < to; i++) {
      const p = points[i]!
      const t = lenSq ? Math.max(0, Math.min(1, p.reduce((s, v, k) => s + (v - a[k]!) * way[k]!, 0) / lenSq)) : 0
      const far = Math.sqrt(p.reduce((s, v, k) => s + (v - a[k]! - t * way[k]!) ** 2, 0))
      if (far > most) [most, at] = [far, i]
    }
    return at ? [...keep(from, at), at, ...keep(at, to)] : []
  }
  return [0, ...keep(0, points.length - 1), points.length - 1].map((i) => points[i]!)
}

/** Heights at which it is cut, close to its ends as well. */
const SHARES = [0.01, 0.06, 0.15, 0.3, 0.5, 0.7, 0.85, 0.94, 0.99]

function* turned(shape: Shape, size: V3, at: V3, surface?: Surface): Generator<Part> {
  const wide = Math.max(size[0], size[1])
  if (Math.abs(size[0] - size[1]) > 0.06 * wide || size[2] < 0.008) return
  const steps = 20
  const raw: { share: number; width: number; hole?: number }[] = []
  for (let i = 0; i <= steps; i++) {
    const share = i === 0 ? 0.01 : i === steps ? 0.99 : i / steps
    const [outer, inner] = cutAt(shape, 2, shape.low[2] + share * size[2])
    if (!outer) return
    const width = Math.max(outer.rect[2] - outer.rect[0], outer.rect[3] - outer.rect[1]) / wide
    const hole = inner && inner.area < -1e-5 ? (inner.rect[2] - inner.rect[0]) / wide : undefined
    raw.push({ share: i === 0 ? 0 : i === steps ? 1 : share, width, hole })
  }
  const [w0, w1] = [raw[0]!.width, raw.at(-1)!.width]
  yield { shape: 'cylinder', size: all(size), at }
  const top = w0 > 0 ? mm(w1 / w0) : 0
  if (top >= 0.05 && top <= 10)
    yield {
      shape: 'cylinder',
      size: [mm(w0 * wide), mm(w0 * wide), mm(size[2])],
      at,
      top,
    }
  const prof = simplifyLine(
    raw.map(({ share, width }) => [width, share] as P2),
    0.008,
  ).map(([w, h]): P2 => [mm(w), mm(h)])
  if (prof.length >= 2 && prof.length <= 40)
    yield {
      shape: 'turned',
      size: all(size),
      at,
      profile: prof,
    }
  // Open-ended or hollow round shells: lampshades, pots, bowls, bell hoods.
  if (!surface || wide < 0.04 || size[2] < 0.02) return
  const [mx, my] = middleOf(shape)
  const topOpen =
    raw.at(-1)!.hole !== undefined || surface.nearest([mx, my, shape.high[2]]).far > (0.35 * (w1 * wide)) / 2
  const botOpen = raw[0]!.hole !== undefined || surface.nearest([mx, my, shape.low[2]]).far > (0.35 * (w0 * wide)) / 2
  if (!topOpen && !botOpen) return
  const holes = raw.filter((r) => r.hole !== undefined)
  const wall = mm(
    Math.max(
      0.003,
      holes.length
        ? Math.min(
            0.03,
            ((holes[Math.floor(holes.length / 2)]!.width - holes[Math.floor(holes.length / 2)]!.hole!) * wide) / 2,
          )
        : 0.003,
    ),
  )
  const sectionsOf = (flip: boolean) =>
    (flip ? prof.toReversed() : prof).map(([w, h]) => {
      const z = mm((flip ? 1 - h : h) * size[2])
      const d = mm(Math.max(0.004, w * wide))
      return [z, d, d]
    })
  const dedup = (secs: number[][]) => secs.filter((s, i) => !i || s[0]! - secs[i - 1]![0]! >= 0.002)
  if (topOpen && !botOpen) {
    const sections = dedup(sectionsOf(false))
    if (sections.length >= 2) {
      yield { shape: 'body', sections, at, hollow: wall }
      if (sections.length <= 4) yield { shape: 'body', sections, at, hollow: wall, sharp: true }
    }
  } else if (botOpen && !topOpen) {
    const sections = dedup(sectionsOf(true))
    const flippedAt = all([mx, my, shape.high[2]])
    if (sections.length >= 2) {
      yield { shape: 'body', sections, at: flippedAt, rotate: [180, 0, 0], hollow: wall }
      if (sections.length <= 4)
        yield { shape: 'body', sections, at: flippedAt, rotate: [180, 0, 0], hollow: wall, sharp: true }
    }
  } else if (top >= 0.1 && top <= 10) {
    // Open at both ends (drum or conical lampshade): outer cylinder cut by inner cylinder.
    const [d0, d1] = [w0 * wide, w1 * wide]
    const pad = 0.01
    const slope = (d1 - d0) / size[2]
    const in0 = d0 - 2 * wall - slope * pad
    const in1 = d1 - 2 * wall + slope * pad
    const inTop = in0 > 0.004 ? mm(in1 / in0) : 0
    if (in0 > 0.004 && in1 > 0.004 && inTop >= 0.05 && inTop <= 10) {
      yield {
        shape: 'cylinder',
        size: [mm(d0), mm(d0), mm(size[2])],
        at,
        ...(Math.abs(top - 1) > 0.01 && { top }),
        cut: [
          {
            shape: 'cylinder',
            size: [mm(in0), mm(in0), mm(size[2] + 2 * pad)],
            at: all([at[0], at[1], at[2] - pad]),
            ...(Math.abs(inTop - 1) > 0.01 && { top: inTop }),
          },
        ],
      }
    }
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

/** Where a closed 2D polygon crosses `coord[axis] = u`, returning min and max along the other axis. */
function spanAt(points: readonly P2[], axis: 0 | 1, u: number): [number, number] | undefined {
  let [low, high] = [Infinity, -Infinity]
  const other = 1 - axis
  for (let i = 0; i < points.length; i++) {
    const [a, b] = [points[i]!, points[(i + 1) % points.length]!]
    const [va, vb] = [a[axis] - u, b[axis] - u]
    if ((va <= 0 && vb >= 0) || (va >= 0 && vb <= 0)) {
      if (Math.abs(vb - va) < 1e-12) continue
      const t = -va / (vb - va)
      const v = a[other]! + (b[other]! - a[other]!) * t
      if (v < low) low = v
      if (v > high) high = v
    }
  }
  return low <= high ? [low, high] : undefined
}

/** Doubly-curved or tapered shells (chair backs, sofa backs, curved arms): horizontal midlines stacked upwards. */
function* sheets(shape: Shape, size: V3): Generator<Part> {
  if (Math.max(...size) < 0.12 || size[2] < 0.08 || Math.min(...size) < 0.004) return
  const heights = [0.03, 0.22, 0.41, 0.6, 0.79, 0.97]
  const across = [0.05, 0.27, 0.5, 0.73, 0.95]
  const slices = heights.map((share) => {
    const z = shape.low[2] + share * size[2]
    const [line, other] = cutAt(shape, 2, z)
    return line && line.area > 1e-5 && (other?.area ?? 0) <= 0.1 * line.area ? { z, line } : undefined
  })
  if (slices.some((one) => !one)) return
  const valid = slices as { z: number; line: Line }[]
  for (const wide of [0, 1] as const) {
    const deep = (1 - wide) as 0 | 1
    const rows: V3[][] = []
    const centerSpans: number[] = []
    let ok = true
    for (const { z, line } of valid) {
      const [lo, hi] = [line.rect[wide], line.rect[wide + 2]!]
      if (hi - lo < 0.03) {
        ok = false
        break
      }
      const row: V3[] = []
      for (const [j, t] of across.entries()) {
        const u = lo + t * (hi - lo)
        const span = spanAt(line.points, wide, u)
        if (!span) {
          ok = false
          break
        }
        const mid = (span[0] + span[1]) / 2
        if (j === 2) centerSpans.push(span[1] - span[0])
        const pt: V3 = [0, 0, z]
        pt[wide] = u
        pt[deep] = mid
        row.push(pt)
      }
      if (!ok) break
      rows.push(row)
    }
    if (!ok || !centerSpans.length) continue
    // Extend first and last rows to the exact bottom/top Z so the shell reaches full height.
    for (const [end, next, targetZ] of [
      [0, 1, shape.low[2]],
      [rows.length - 1, rows.length - 2, shape.high[2]],
    ] as const) {
      const [r0, r1] = [rows[end]!, rows[next]!]
      const ratio = (targetZ - r0[0]![2]) / (r0[0]![2] - r1[0]![2] || 1)
      rows[end] = r0.map((p, i) => [p[0], p[1] + (p[1] - r1[i]![1]) * ratio * (deep === 1 ? 1 : 0), targetZ])
      if (deep === 0) rows[end] = r0.map((p, i) => [p[0] + (p[0] - r1[i]![0]) * ratio, p[1], targetZ])
    }
    centerSpans.sort((a, b) => a - b)
    const medSpan = centerSpans[Math.floor(centerSpans.length / 2)]!
    const dz = shape.high[2] - shape.low[2]
    const dd = rows.at(-1)![2]![deep]! - rows[0]![2]![deep]!
    const cosTilt = dz / Math.hypot(dz, dd)
    const thick = mm(medSpan * cosTilt)
    if (thick < 0.005 || thick > 0.5 * Math.max(...size)) continue
    yield { shape: 'sheet', lines: rows.map((row) => row.map(all)), thick }
  }
}

/** A thin one that goes around and comes back: a rim, a hoop, the piping of a cushion. */
function* loops(shape: Shape, axis: 0 | 1 | 2, size: V3): Generator<Part> {
  const count = 48
  const [a, b] = ALONG[axis]
  // A loop is much wider across its plane than thick along its axis.
  if (!size[a] || !size[b] || size[axis] > 0.5 * Math.min(size[a], size[b])) return
  const middle = middleOf(shape)
  const slotOf = (at: V3) => {
    const turn = Math.atan2((at[b] - middle[b]) / size[b], (at[a] - middle[a]) / size[a])
    return Math.floor((turn / Math.PI / 2 + 0.5) * count) % count
  }
  const sums = Array.from({ length: count }, () => [0, 0, 0, 0])
  for (const at of placesOn([shape], 1200)) for (const [k, v] of [...at, 1].entries()) sums[slotOf(at)]![k]! += v
  if (sums.some(([, , , n]) => !n)) return
  const dense = sums.map(([x, y, z, n]): V3 => [x! / n!, y! / n!, z! / n!])
  const [from] = cutAt(shape, a, middle[a])
  const [side] = cutAt(shape, b, middle[b])
  const widths = [from, side]
    .filter((one): one is Line => !!one)
    .map((one) => Math.min(one.rect[2] - one.rect[0], one.rect[3] - one.rect[1]))
  if (!widths.length) return
  const thick = mm(Math.min(...widths))
  if (thick <= 0.001 || thick >= Math.min(size[a], size[b]) * 0.25) return
  // Simplify the closed loop so rectangular cushion piping keeps sharp corners instead of cutting across them.
  const reach = Math.max(size[a], size[b])
  const closed = [...dense, dense[0]!]
  const corners = simplifyLine(closed, Math.max(0.003, reach * 0.005))
    .slice(0, -1)
    .map(all)
  if (corners.length >= 3 && corners.length <= 36)
    yield { shape: 'tube', path: corners, closed: true, thick, bend: mm(Math.min(0.03, reach * 0.04)) }
  const coarse = Array.from({ length: 18 }, (_, i) => all(dense[Math.floor((i * count) / 18)]!))
  yield { shape: 'tube', path: coarse, closed: true, thick }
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
      return { point, area: line.area, w: e - w, h: n - s }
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
    const foot = axis === 2 ? { foot: true } : {}
    const more = { thick, ...(Math.abs(top - 1) > 0.05 && { top }), ...foot }
    const straight = [all(from), all(to)]
    const curved = [all(from), ...cuts.slice(1, 4).map((one) => all(one!.point)), all(to)]
    yield { shape: 'tube', path: straight, ...more }
    yield { shape: 'tube', path: curved, ...more }
    // Non-linear taper (flared legs): width at every station along the path.
    const widths = [first, ...cuts.slice(1, 4), last].map((one) => mm(Math.max(0.002, thickAt(one!))))
    if (widths.some((w, i) => Math.abs(w - (widths[0]! + ((widths[4]! - widths[0]!) * i) / 4)) > 0.004))
      yield { shape: 'tube', path: curved, thick: mm(Math.max(...widths)), widths, ...foot }
    // Rectangular bar or leg: flat strip cross-section. What is as wide as it is long is no bar.
    const mid = cuts[2]!
    const squareness = mid.area / Math.max(1e-9, mid.w * mid.h)
    if (squareness > 0.86 && mid.w > 0.004 && mid.h > 0.004 && Math.max(mid.w, mid.h) < length * 0.5) {
      const strip: P2 = [mm(first.w * Math.sqrt(slant)), mm(first.h * Math.sqrt(slant))]
      if (strip[0] >= 0.002 && strip[1] >= 0.002)
        yield { shape: 'tube', path: straight, thick: strip, ...(Math.abs(top - 1) > 0.05 && { top }), ...foot }
    }
  }
}
