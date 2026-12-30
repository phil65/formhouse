import { describe, expect, test } from 'bun:test'
import { arc } from '../src/props/arc'
import { partGeometry } from '../src/build/shapes'
import { partBoxes } from '../src/house/catalog'
import { expanded, lineOf, stripOf, tubeOf } from '../src/house/expand'
import { massOf } from '../src/house/mass'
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

test('a small part of a wide circle keeps its direction', () => {
  const all = drawn({ shape: 'tube', ...arc({ radius: 12, from: 0, to: 0.15 }), thick: [17.6, 1], ...SURFACE })
  // How far the corners at its far end are beside the line that goes out at 0.15 degrees.
  const [cos, sin] = [Math.cos((0.15 * Math.PI) / 180), Math.sin((0.15 * Math.PI) / 180)]
  expect(Math.max(...all.map(([x, y]) => y * cos - x * sin))).toBeCloseTo(0, 3)
})

/** Cubic metres in what is drawn. */
const volumeOf = (part: Part) => {
  const all = drawn(part)
  let volume = 0
  for (let i = 0; i < all.length; i += 3) {
    const [[a, b, c], [d, e, f], [g, h, k]] = [all[i]!, all[i + 1]!, all[i + 2]!]
    volume += (a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g)) / 6
  }
  return Math.abs(volume)
}

describe('bent tubes with odd paths', () => {
  test('a steep strip does not twist where it bends', () => {
    const steep: Part = { shape: 'tube', path: [[0, 0, 0], [1, 0, 3.5], [4.5, 0, 2.5]], bend: 4, thick: [0.4, 0.05], ...SURFACE } // prettier-ignore
    const line = lineOf(steep)
    const long = line.slice(1).reduce((sum, p, i) => sum + Math.hypot(...p.map((v, k) => v - line[i]![k]!)), 0)
    // Twisted, it would be as thin as nothing on its way.
    expect(volumeOf(steep) / (long * 0.4 * 0.05)).toBeCloseTo(1, 2)
  })
  test('widths stay where they are said', () => {
    const { line, shares, size } = tubeOf({ shape: 'tube', path: [[0, 0, 0], [1, 1, 0], [1.0001, 1.0001, 0]], bend: 0.1, widths: [0.02, 0.02, 0.2], ...SURFACE }) // prettier-ignore
    expect(line).toHaveLength(3)
    expect(shares[1]! * size[0]).toBeCloseTo(0.02, 6)
  })
  test('a slanted strip with a foot is measured as the strip it is', () => {
    const leg: Part = { shape: 'tube', path: [[0, 0, 0], [0.5, 0, 1], [1.5, 0, 0.5]], bend: 2, thick: [1, 0.02], foot: true, ...SURFACE } // prettier-ignore
    expect(stripOf(leg)).toBeDefined()
    const [low, there] = [Math.min(...partBoxes(leg).map(({ min }) => min[0]!)), Math.min(...drawn(leg).map(([x]) => x))] // prettier-ignore
    expect(low).toBeCloseTo(there, 2)
  })
  test('one without a length is drawn, also with a foot', () => {
    const none: Part = { shape: 'tube', path: [[1, 0, 0], [1, 0, 0]], bend: 0.1, thick: 0.02, foot: true, ...SURFACE } // prettier-ignore
    expect(() => partGeometry(none)).not.toThrow()
  })
  test('one that stands up from the floor does not reach below it', () => {
    const pipe: Part = { shape: 'tube', path: [[0, 0, 0], [0, 0, 1], [1, 0, 1]], bend: 1, thick: 0.4, ...SURFACE } // prettier-ignore
    expect(Math.min(...partBoxes(pipe).map(({ min }) => min[2]!))).toBeCloseTo(0, 6)
  })
  test('half of a band weighs what is drawn of it', () => {
    const band: Part = { shape: 'tube', ...arc({ radius: 1, from: 0, to: 90 }), thick: [1.8, 1], profile: [[0.5, 0], [1, 0], [1, 1], [0.5, 1]], surface: 'red', material: 'water' } // prettier-ignore
    expect(massOf({ type: 'custom', parts: [band] } as never)!.kg / 1000 / volumeOf(band)).toBeCloseTo(1, 2)
  })
  test('a sharp 90-degree turn into the side axis keeps unit normals and volume', () => {
    const parts: Part[] = [
      { shape: 'tube', path: [[0, 0, 0], [0, 0, 1], [1, 0, 0]], bend: 0, thick: 0.1, ...SURFACE },
      { shape: 'tube', path: [[0, 0, 0], [1, 0, 0], [0, 0, 1]], bend: 0, thick: [0.05, 0.02], ...SURFACE },
      { shape: 'tube', path: [[0, 0, 0], [0, 0, 1], [1, 0, 1]], bend: 1, thick: [0.2, 0.04], ...SURFACE },
    ] // prettier-ignore
    for (const part of parts) {
      const geo = partGeometry(part)
      const normal = geo.getAttribute('normal')
      for (let i = 0; i < normal.count; i++)
        expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 3)
      if (Array.isArray(part.thick)) expect(volumeOf(part)).toBeGreaterThan(0.001)
    }
  })
})
