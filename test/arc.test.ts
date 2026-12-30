import { expect, test } from 'bun:test'
import { arc } from '../src/agent/arc'
import { partGeometry } from '../src/build/shapes'
import { partBoxes } from '../src/house/catalog'
import { expanded, lineOf } from '../src/house/expand'
import type { P2, P3, Part } from '../src/house/schema'

const SURFACE = { surface: 'red' }
/** The corners of a tube as it is drawn, in the frame of the piece. */
const drawn = (part: Part): P3[] => {
  const place = partGeometry(part).getAttribute('position')
  return Array.from({ length: place.count }, (_, i): P3 => [place.getX(i), -place.getZ(i), place.getY(i)])
}
const outAt = ([x, y]: number[], [cx, cy]: P2 = [0, 0]) => Math.hypot(x! - cx, y! - cy)

test.each([
  ['a corner', { radius: 12.8, from: 0, to: 90 }],
  ['one the other way', { radius: 12.8, from: 90, to: 0 }],
  ['a part of one', { radius: 40, from: 15, to: 60, center: [3, -2] as P2, z: 5 }],
  ['three quarters', { radius: 7, from: 30, to: 300 }],
  ['a small one', { radius: 0.05, from: 0, to: 180 }],
])('arc: %s is on its circle and begins and ends where it says', (_, given) => {
  const { center = [0, 0] as P2, radius, from, to, z = 0 } = { center: undefined, z: undefined, ...given }
  const line = lineOf(arc(given))
  for (const p of line) {
    expect(Math.abs(outAt(p, center) - radius)).toBeLessThan(3e-4)
    expect(p[2]).toBeCloseTo(z, 6)
  }
  const at = (degrees: number) => [center[0] + radius * Math.cos((degrees * Math.PI) / 180), center[1] + radius * Math.sin((degrees * Math.PI) / 180)] // prettier-ignore
  for (const [p, degrees] of [
    [line[0]!, from],
    [line.at(-1)!, to],
  ] as const)
    // prettier-ignore
    expect(outAt(p, at(degrees) as P2)).toBeLessThan(3e-4)
  // No two points on each other: they would have no direction.
  const gaps = line.slice(1).map((p, i) => outAt(p, line[i] as unknown as P2))
  expect(Math.min(...gaps)).toBeGreaterThan(Math.max(...gaps) / 3)
})

test('a wide band around a corner ends flush with what goes on from there', () => {
  // The lower tier of a stadium: 17.6 m deep, its first row 4 m from the middle of the corner.
  const band: Part = { shape: 'tube', ...arc({ radius: 12.8, from: 0, to: 90 }), thick: [17.6, 1], ...SURFACE }
  const all = drawn(band)
  for (const axis of [0, 1] as const) {
    expect(Math.min(...all.map((p) => p[axis]))).toBeCloseTo(0, 3)
    // The whole end is there, from the first row to the last.
    const end = all.filter((p) => Math.abs(p[axis]) < 1e-3).map((p) => p[axis ? 0 : 1])
    expect([Math.min(...end), Math.max(...end)].map((v) => Math.round(v * 100) / 100)).toEqual([4, 21.6])
  }
  // Measured as it is drawn.
  const low = partBoxes(band).flatMap(({ min }) => [min[0]!, min[1]!])
  expect(Math.min(...low)).toBeCloseTo(0, 3)
})

test('the ends of any bent tube are square to its first and last piece', () => {
  const path: P3[] = [[0, 0, 1], [4, 0, 1], [4, 4, 1]] // prettier-ignore
  const all = drawn({ shape: 'tube', path, bend: 4, thick: [2, 0.2], ...SURFACE })
  expect(Math.min(...all.map(([x]) => x))).toBeCloseTo(0, 6)
  expect(Math.max(...all.map(([, y]) => y))).toBeCloseTo(4, 6)
})

test('a bent strip whose points all lie on each other is drawn and measured', () => {
  const path: P3[] = [[1, 0, 0], [1, 0, 0], [1, 0, 0]] // prettier-ignore
  const strip: Part = { shape: 'tube', path, bend: 0.1, thick: [0.1, 0.02], ...SURFACE }
  expect(drawn(strip).flat().every(Number.isFinite)).toBe(true)
  expect(partBoxes(strip).flatMap(({ min, max }) => [...min, ...max]).every(Number.isFinite)).toBe(true) // prettier-ignore
})

test('a full circle is closed, and copies go along an arc', () => {
  const ring = arc({ radius: 2 })
  expect(ring).toMatchObject({ closed: true, bend: 2 })
  expect(lineOf(ring).every((p) => Math.abs(outAt(p) - 2) < 3e-4)).toBe(true)
  const row: Part = { shape: 'box', size: [0.4, 0.4, 0.4], repeat: { count: 5, ...arc({ radius: 10, from: 0, to: 90 }) }, ...SURFACE } // prettier-ignore
  const places = expanded(row).map(({ at }) => at!)
  expect(places).toHaveLength(5)
  for (const p of places) expect(Math.abs(outAt(p) - 10)).toBeLessThan(0.02)
})

test('arc says what is wrong', () => {
  expect(() => arc({})).toThrow('radius must be a number above 0')
  expect(() => arc({ radius: 1, center: 3 })).toThrow('center is [x, y]')
  expect(() => arc({ radius: 1, from: 0, to: 400 })).toThrow('from 0 to 400 is no part of a circle')
  expect(() => arc({ radius: 1, from: 'east' })).toThrow('from, to and z are numbers')
})
