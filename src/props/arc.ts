/** `arc()` in the programs of an agent and of a build: the points of a circle or a part of one, for a tube or for copies along it. */
import type { P3 } from '../house/schema.js'
import { isRecord } from '../house/shapes.js'
import { fail } from '../sandbox/code.js'

const USAGE = 'arc({center: [x, y], radius, from, to, z}): from and to in degrees, 0 = right, 90 = back'

/** Short to read, and exact enough that a small part of a wide circle still has its direction. */
const exact = (value: number) => Math.round(value * 1e6) / 1e6 + 0

/** What a tube or a `repeat` takes: the corners around the circle, rounded by its radius, so it is one and no polygon. */
export function arc(given: unknown): { path: P3[]; bend: number; closed?: true } {
  const {
    center: middle = [0, 0],
    radius,
    from = 0,
    to = 360,
    z = 0,
  }: Record<string, unknown> = isRecord(given) ? given : {}
  const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
  if (!isNumber(radius) || radius <= 0) throw fail(`${USAGE}; radius must be a number above 0`)
  const center = Array.isArray(middle) ? (middle as unknown[]).filter(isNumber) : []
  if (center.length < 2) throw fail(`${USAGE}; center is [x, y]`)
  if (![from, to, z].every(isNumber)) throw fail(`${USAGE}; from, to and z are numbers`)
  const [first, sweep] = [from as number, (to as number) - (from as number)]
  if (!sweep || Math.abs(sweep) > 360) throw fail(`${USAGE}; from ${from} to ${to} is no part of a circle`)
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
