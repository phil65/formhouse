/** Pure geometry helpers for programs: `arc`, `arcPoints` and `offset`. Plain errors; callers wrap with `fail`. */
import type { P2, P3 } from './schema.js'

const ARC_USAGE = 'arc({center: [x, y], radius, from, to, z}): from and to in degrees, 0 = right, 90 = back'
const ARC_POINTS_USAGE =
  'arcPoints({center: [x, z], radius, from, to, steps}): from and to in degrees, 0 = right, 90 = up'
const OFFSET_USAGE =
  'offset(points, by): points is [[x, z], ...] (at least 3 corners), by is metres (> 0 outwards, < 0 inwards)'

/** Short to read, and exact enough that a small part of a wide circle still has its direction. */
const exact = (value: number) => Math.round(value * 1e6) / 1e6 + 0
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isPoint = (value: unknown): value is P2 => Array.isArray(value) && value.length === 2 && value.every(isNumber)
const isBag = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** What a tube or a `repeat` takes: the corners around the circle, rounded by its radius, so it is one and no polygon. */
export function arcOf(given: unknown): { path: P3[]; bend: number; closed?: true } {
  const { center = [0, 0], radius, from = 0, to = 360, z = 0, ...others } = isBag(given) ? given : {}
  const [other] = Object.keys(others)
  if (other) throw new Error(`${ARC_USAGE}; there is no "${other}"`)
  if (!isNumber(radius) || radius <= 0) throw new Error(`${ARC_USAGE}; radius must be a number above 0`)
  if (!isPoint(center)) throw new Error(`${ARC_USAGE}; center is [x, y]`)
  if (![from, to, z].every(isNumber)) throw new Error(`${ARC_USAGE}; from, to and z are numbers`)
  const [first, sweep] = [from as number, (to as number) - (from as number)]
  if (!sweep || Math.abs(sweep) > 360) throw new Error(`${ARC_USAGE}; from ${from} to ${to} is no part of a circle`)
  const count = Math.ceil(Math.abs(sweep) / 90)
  const each = sweep / count
  const at = (degrees: number, far: number): P3 => {
    const angle = (degrees * Math.PI) / 180
    const [x, y] = [center[0]! + far * Math.cos(angle), center[1]! + far * Math.sin(angle)]
    return [exact(x), exact(y), z as number]
  }
  const bend = exact(radius)
  const outside = radius / Math.cos((each * Math.PI) / 360)
  const corners = Array.from({ length: count }, (_, i) => at(first + each * (i + 0.5), outside))
  if (Math.abs(sweep) === 360) return { path: corners, bend, closed: true }
  return { path: [at(first, radius), ...corners, at(first + sweep, radius)], bend }
}

/** 2D corners on a circle or ellipse, for an `outline` or `holes`. 0° is to the right, 90° up (or at the back when `flat`). */
export function arcPointsOf(given: unknown): P2[] {
  const { center = [0, 0], radius, from = 0, to = 360, steps } = isBag(given) ? given : {}
  let rx: number
  let ry: number
  if (isNumber(radius) && radius > 0) {
    rx = ry = radius
  } else if (Array.isArray(radius) && radius.length === 2 && radius.every((n) => isNumber(n) && n > 0)) {
    ;[rx, ry] = radius as P2
  } else {
    throw new Error(`${ARC_POINTS_USAGE}; radius must be a number above 0, or [rx, ry]`)
  }
  if (!isPoint(center)) throw new Error(`${ARC_POINTS_USAGE}; center is [x, z]`)
  if (!isNumber(from) || !isNumber(to)) throw new Error(`${ARC_POINTS_USAGE}; from and to are numbers`)
  const sweep = to - from
  if (!sweep || Math.abs(sweep) > 360)
    throw new Error(`${ARC_POINTS_USAGE}; from ${from} to ${to} is no part of a circle`)
  const whole = Math.abs(sweep) === 360
  const count = steps === undefined ? Math.max(2, Math.ceil(Math.abs(sweep) / 10)) : steps
  if (!isNumber(count) || !Number.isInteger(count) || count < (whole ? 3 : 1) || count > 199)
    throw new Error(`${ARC_POINTS_USAGE}; steps must be a whole number from ${whole ? 3 : 1} to 199`)
  return Array.from({ length: whole ? count : count + 1 }, (_, i): P2 => {
    const angle = ((from + (sweep * i) / count) * Math.PI) / 180
    return [exact(center[0] + rx * Math.cos(angle)), exact(center[1] + ry * Math.sin(angle))]
  })
}

const dist = (a: P2, b: P2) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2)

function signedArea(points: P2[]): number {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i]!
    const [x2, y2] = points[(i + 1) % points.length]!
    sum += x1 * y2 - x2 * y1
  }
  return sum / 2
}

const cross2 = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const onSegment = (a: P2, b: P2, p: P2) =>
  p[0] >= Math.min(a[0], b[0]) - 1e-9 &&
  p[0] <= Math.max(a[0], b[0]) + 1e-9 &&
  p[1] >= Math.min(a[1], b[1]) - 1e-9 &&
  p[1] <= Math.max(a[1], b[1]) + 1e-9

function segmentsMeet(a: P2, b: P2, c: P2, d: P2): boolean {
  if (
    Math.max(a[0], b[0]) < Math.min(c[0], d[0]) - 1e-9 ||
    Math.max(c[0], d[0]) < Math.min(a[0], b[0]) - 1e-9 ||
    Math.max(a[1], b[1]) < Math.min(c[1], d[1]) - 1e-9 ||
    Math.max(c[1], d[1]) < Math.min(a[1], b[1]) - 1e-9
  )
    return false
  const [d1, d2, d3, d4] = [cross2(a, b, c), cross2(a, b, d), cross2(c, d, a), cross2(c, d, b)]
  if (
    ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) &&
    ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))
  )
    return true
  if (Math.abs(d1) <= 1e-9 && onSegment(a, b, c)) return true
  if (Math.abs(d2) <= 1e-9 && onSegment(a, b, d)) return true
  if (Math.abs(d3) <= 1e-9 && onSegment(c, d, a)) return true
  if (Math.abs(d4) <= 1e-9 && onSegment(c, d, b)) return true
  return false
}

function selfIntersects(points: P2[]): boolean {
  const n = points.length
  for (let i = 0; i < n; i++) {
    const a = points[i]!
    const b = points[(i + 1) % n]!
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      if (segmentsMeet(a, b, points[j]!, points[(j + 1) % n]!)) return true
    }
  }
  return false
}

/** Shifts every edge of a closed 2D outline outwards (`by > 0`) or inwards (`by < 0`) with sharp corners. */
export function offsetOutline(given: unknown, by: unknown): P2[] {
  if (!Array.isArray(given) || given.length < 3 || given.length > 200)
    throw new Error(`${OFFSET_USAGE}; expected 3 to 200 points`)
  const raw: P2[] = []
  for (const one of given) {
    if (!Array.isArray(one) || one.length !== 2 || !one.every(isNumber))
      throw new Error(`${OFFSET_USAGE}; every corner must be [x, z] numbers`)
    raw.push([one[0]!, one[1]!])
  }
  if (!isNumber(by)) throw new Error(`${OFFSET_USAGE}; by must be a number in metres`)
  const clean: P2[] = []
  for (const p of raw) if (!clean.length || dist(clean.at(-1)!, p) > 1e-9) clean.push(p)
  if (clean.length > 1 && dist(clean[0]!, clean.at(-1)!) <= 1e-9) clean.pop()
  if (clean.length < 3) throw new Error('offset: outline needs at least 3 distinct corners')
  const area = signedArea(clean)
  if (Math.abs(area) < 1e-10) throw new Error('offset: outline has no area')
  if (selfIntersects(clean)) throw new Error('offset: outline crosses itself')
  if (by === 0) return clean.map(([x, y]) => [exact(x), exact(y)])

  const n = clean.length
  const sign = area > 0 ? 1 : -1
  const tangents: P2[] = []
  const normals: P2[] = []
  const lengths: number[] = []
  for (let i = 0; i < n; i++) {
    const a = clean[i]!
    const b = clean[(i + 1) % n]!
    const len = dist(a, b)
    const tx = (b[0] - a[0]) / len
    const ty = (b[1] - a[1]) / len
    tangents.push([tx, ty])
    normals.push([sign * ty, -sign * tx])
    lengths.push(len)
  }

  const miters: P2[] = []
  for (let i = 0; i < n; i++) {
    const prev = normals[(i - 1 + n) % n]!
    const next = normals[i]!
    const denom = 1 + prev[0] * next[0] + prev[1] * next[1]
    if (denom < 1e-6) throw new Error(`offset: outline folds back on itself at corner ${i + 1}`)
    miters.push([(prev[0] + next[0]) / denom, (prev[1] + next[1]) / denom])
  }

  const rates = tangents.map(([tx, ty], i) => {
    const a = miters[i]!
    const b = miters[(i + 1) % n]!
    return (b[0] - a[0]) * tx + (b[1] - a[1]) * ty
  })
  const shifted = (amount: number): P2[] =>
    clean.map(([x, y], i) => [x + amount * miters[i]![0], y + amount * miters[i]![1]])
  const isValid = (amount: number): boolean => {
    for (let i = 0; i < n; i++) if (lengths[i]! + amount * rates[i]! <= 1e-6) return false
    const next = shifted(amount)
    if (signedArea(next) * sign <= 1e-8) return false
    return !selfIntersects(next)
  }

  if (isValid(by)) return shifted(by).map(([x, y]) => [exact(x), exact(y)])

  const dir = Math.sign(by)
  let hi = Math.abs(by)
  for (let i = 0; i < n; i++) {
    const change = dir * rates[i]!
    if (change < -1e-12) hi = Math.min(hi, lengths[i]! / -change)
  }
  let lo = 0
  for (let step = 0; step < 28; step++) {
    const mid = (lo + hi) / 2
    if (isValid(dir * mid)) lo = mid
    else hi = mid
  }
  let best = Math.floor(lo * 1e4) / 1e4
  while (best > 0 && !isValid(dir * best)) best = Math.round((best - 1e-4) * 1e4) / 1e4
  const limit = best > 0 ? dir * best : 0
  const why = by < 0 ? 'leaves nothing or splits the outline' : 'makes the outline cross itself'
  throw new Error(`offset: ${by} m ${why} (at most ${limit} m works)`)
}
