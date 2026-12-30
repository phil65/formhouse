import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { newDraft, runStep } from '../src/agent/carpentry'
import { MaterialLibrary } from '../src/build/materials'
import { buildObject } from '../src/build/objects'
import { partGeometry } from '../src/build/shapes'
import { partBoxes, partsSize } from '../src/house/catalog'
import { copiesOf, expanded, lineOf, sheetOf, shifted, singles, tubeOf, turnedAbout } from '../src/house/expand'
import { columnsOf } from '../src/house/filled'
import type { House, HouseObject, P3, Part } from '../src/house/schema'
import { validateObject } from '../src/house/validate'
import { onto } from '../src/props/onto'
import example from './house.json'

const lib = new MaterialLibrary()
const { scene } = example as unknown as House
const box = (more: Partial<Part>): Part => ({ shape: 'box', size: [0.1, 0.1, 0.2], surface: 'red', ...more })
const thing = (parts: Part[]): HouseObject => ({ id: 'a', type: 'custom', position: [0, 0], rotation: 0, parts })
const around = (points: P3[]) =>
  [0, 1, 2].map((i) => [Math.min(...points.map((p) => p[i]!)), Math.max(...points.map((p) => p[i]!))])
const filled = (parts: Part[]) => around(parts.flatMap(partBoxes).flatMap(({ min, max }) => [min, max]))
/** What is drawn, on the axes of the plan. */
function drawn(parts: Part[]) {
  const group = buildObject(thing(parts), lib, scene)
  group.updateMatrixWorld(true)
  const { min, max } = new THREE.Box3().setFromObject(group, true)
  return [
    [min.x, max.x],
    [-max.z, -min.z],
    [min.y, max.y],
  ]
}
const near = (a: number[][], b: number[][], by = 0.005) =>
  a
    .flat()
    .forEach((v, i) => expect(Math.abs(v - b.flat()[i]!), `${JSON.stringify(a)} ${JSON.stringify(b)}`).toBeLessThan(by))
const places = (part: Part) =>
  expanded(part).map(({ at = [0, 0, 0] }) => at.map((v) => Math.round(v * 1000) / 1000 + 0))

/** Cubic metres inside: only right when every face looks outwards and none is missing. */
function volume(part: Part) {
  const geometry = partGeometry(part)
  const loose = geometry.index ? geometry.toNonIndexed() : geometry
  const place = loose.getAttribute('position')
  const at = (i: number) => new THREE.Vector3().fromBufferAttribute(place, i)
  let sum = 0
  for (let i = 0; i < place.count; i += 3) sum += at(i).dot(at(i + 1).cross(at(i + 2))) / 6
  return sum
}

describe('copies of a part', () => {
  test('in a row, by a step or up to the last one, and rows of rows', () => {
    expect(places(box({ repeat: { count: 3, step: [0.5, 0, 0] } }))).toEqual([[0, 0, 0], [0.5, 0, 0], [1, 0, 0]]) // prettier-ignore
    expect(places(box({ at: [-1, 0, 0], repeat: { count: 3, to: [1, 0, 1] } }))).toEqual([[-1, 0, 0], [0, 0, 0.5], [1, 0, 1]]) // prettier-ignore
    const grid = box({ repeat: [{ count: 4, step: [0.3, 0, 0] }, { count: 3, step: [0, 0, 0.5] }] }) // prettier-ignore
    expect([copiesOf(grid.repeat), expanded(grid).length]).toEqual([12, 12])
    near(filled([grid]), [[-0.05, 0.95], [-0.05, 0.05], [0, 1.2]]) // prettier-ignore
  })
  test('around an axis, each turned with it', () => {
    const spoke = box({ size: [0.02, 0.02, 0.4], at: [0, 0, 1], repeat: { count: 4, around: 'y', center: [0, 0, 1] } })
    near(filled([spoke]), [[-0.4, 0.4], [-0.01, 0.01], [0.6, 1.4]]) // prettier-ignore
    near(drawn([{ ...spoke, at: [0, 0, 1] }]), [[-0.4, 0.4], [-0.01, 0.01], [0.6, 1.4]]) // prettier-ignore
    const post = box({ at: [1, 0, 0], repeat: { count: 3, around: 'z', angle: 180 } })
    expect(places(post)).toEqual([[1, 0, 0], [0, 1, 0], [-1, 0, 0]]) // prettier-ignore
  })
  test('that wind up as a stair, or hang down from a wheel', () => {
    const step = box({ at: [1, 0, 0], repeat: { count: 3, around: 'z', angle: 180, step: [0, 0, 0.2] } })
    expect(places(step)).toEqual([[1, 0, 0], [0, 1, 0.2], [-1, 0, 0.4]]) // prettier-ignore
    const cabin = box({ at: [0, 0, 3.8], repeat: { count: 4, around: 'y', center: [0, 0, 2], upright: [0, 0, 4] } })
    expect(places(cabin)).toEqual([[0, 0, 3.8], [2, 0, 1.8], [0, 0, -0.2], [-2, 0, 1.8]]) // prettier-ignore
    expect(expanded(cabin).every(({ rotate }) => !rotate)).toBe(true)
  })
  test('along a line, by their number or how far they are apart', () => {
    const path: P3[] = [[0, 0, 0], [2, 0, 0], [2, 1, 0]] // prettier-ignore
    const post = box({ repeat: { every: 0.5, path, bend: 0 } })
    expect(places(post)).toEqual([[0, 0, 0], [0.5, 0, 0], [1, 0, 0], [1.5, 0, 0], [2, 0, 0], [2, 0.5, 0], [2, 1, 0]]) // prettier-ignore
    const rows = expanded(box({ at: [0, 1, 0], repeat: { count: 4, closed: true, bend: 0, path: [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0]] } })) // prettier-ignore
    expect(rows.map(({ at }) => at)).toEqual([[0, 1, 0], [4, 1, 0], [4, 3, 0], [0, 3, 0]].map((_, i) => rows[i]!.at!)) // prettier-ignore
    expect(rows).toHaveLength(4)
  })
  test('with their mirrored ones and their cuts', () => {
    const board = box({ cut: [{ shape: 'box', size: [0.05, 0.2, 0.05], at: [0, 0, 0.1] }], repeat: { count: 3, step: [0.3, 0, 0] } }) // prettier-ignore
    expect(validateObject({ type: 'custom', parts: [board] })).toEqual([])
    expect(expanded(board).map(({ cut }) => cut![0]!.at)).toEqual([[0, 0, 0.1], [0.3, 0, 0.1], [0.6, 0, 0.1]]) // prettier-ignore
    expect(partBoxes(box({ at: [0.2, 0, 0], mirror: 'x', repeat: { count: 3, step: [0.3, 0, 0] } }))).toHaveLength(6)
  })
  test('go along when the part is moved', () => {
    const by: P3 = [1, 2, 3]
    const kinds: Part['repeat'][] = [
      { count: 3, step: [0.5, 0, 0] },
      { count: 3, to: [1, 1, 1] },
      { count: 5, around: 'x', center: [0, 1, 0] },
      { count: 5, around: 'y', upright: [0, 0, 1] },
      { count: 5, path: [[0, 0, 0], [3, 1, 1], [4, 4, 0]] }, // prettier-ignore
      [{ count: 2, step: [0, 0, 1] }, { count: 5, path: [[0, 0, 0], [3, 1, 1]] }, { count: 2, around: 'z' }], // prettier-ignore
    ]
    for (const repeat of kinds) {
      const part = box({ at: [0.1, 0.2, 0], repeat })
      near(filled([shifted(part, by)]), filled([part]).map((ends, i) => ends.map((v) => v + by[i]!))) // prettier-ignore
    }
  })
  test('what is put onto something else brings its copies', () => {
    const parts = [
      box({ at: [1, 0, 0], mirror: 'x', repeat: { count: 3, around: 'z', angle: 60 } }),
      { shape: 'ring', size: [1, 1, 0.1], from: 0, to: 90, mirror: 'x', surface: 'red' } as Part,
      { shape: 'roof', form: 'shed', size: [1, 0.5, 0.4], mirror: 'y', at: [0, 1, 0], surface: 'red' } as Part,
    ]
    near(drawn(onto(parts, { id: 'b', at: [0, 0, 1], turn: 0 })), drawn(parts).map((ends, i) => ends.map((v) => v + (i === 2 ? 1 : 0)))) // prettier-ignore
    near(drawn([onto([parts[2]!], { id: 'b', at: [0, 0, 0], turn: 0 })[1]!]), [[-0.5, 0.5], [-1.25, -0.75], [0, 0.4]]) // prettier-ignore
  })
  test('what is missing or too much is said', () => {
    const says = (repeat: unknown) =>
      validateObject({ type: 'custom', parts: [box({ repeat } as Partial<Part>)] }).join()
    expect(says({ step: [1, 0, 0] })).toContain('needs count')
    expect(says({ count: 3 })).toContain('needs step')
    expect(says({ count: 3, step: [1, 0, 0], to: [1, 0, 0] })).toContain('step or to')
    expect(says([{ count: 100, step: [1, 0, 0] }, { count: 100, step: [0, 1, 0] }])).toContain('10000 copies') // prettier-ignore
    expect(says({ count: 3, by: 1 })).toContain('{count, step')
    expect(says({ count: 3, around: 'y', center: [0, 0, 1] })).toBe('')
  })
})

describe('shapes', () => {
  const S = { surface: 'red' }
  const all: Record<string, Part> = {
    'a ring': { shape: 'ring', size: [1, 1, 0.1], ...S },
    'a band': { shape: 'ring', size: [1, 0.2, 1], thick: 0.05, ...S },
    'an arch': { shape: 'ring', size: [1, 0.2, 1], thick: 0.05, from: 0, to: 180, ...S },
    'a wheel': { shape: 'wheel', size: [0.05, 0.6, 0.6], accent: 'gold', ...S },
    'a disc': { shape: 'wheel', size: [0.6, 0.05, 0.6], spokes: 0, ...S },
    'a gable': { shape: 'roof', size: [2, 1, 0.8], ...S },
    'a gable to the front': { shape: 'roof', size: [2, 1, 0.8], ridge: 'y', ...S },
    'a hip': { shape: 'roof', size: [2, 1, 0.8], form: 'hip', ...S },
    'a tent': { shape: 'roof', size: [1, 1, 0.8], form: 'tent', thick: 0.02, ...S },
    'a shed': { shape: 'roof', size: [2, 1, 0.8], form: 'shed', thick: 0.05, ...S },
    'a gambrel': { shape: 'roof', size: [2, 1, 0.8], form: 'gambrel', ...S },
    'a mansard': { shape: 'roof', size: [2, 1, 0.8], form: 'mansard', ...S },
    'a mansard, open below': { shape: 'roof', size: [1, 1, 0.8], form: 'mansard', thick: 0.02, ...S },
    'a barrel': { shape: 'roof', size: [1, 2, 0.8], form: 'barrel', ...S },
    'a barrel, open below': { shape: 'roof', size: [2, 1, 0.8], form: 'barrel', thick: 0.04, ...S },
    'a dome': { shape: 'sphere', half: true, size: [2, 2, 1], ...S },
    'a hull': { shape: 'hull', points: [[-1, -1, 0], [1, -1, 0], [0.5, 1, 0], [0, 0, 2], [-0.5, 0.5, 1.8]], ...S }, // prettier-ignore
    'flat edges': { shape: 'box', size: [1, 1, 1], bevel: 0.1, ...S },
    'what is kept': { shape: 'sphere', size: [1, 1, 1], cut: [{ shape: 'box', size: [2, 2, 0.4], at: [0, 0, 0.3], keep: true }], ...S }, // prettier-ignore
    'a hood': { shape: 'sphere', half: true, hollow: 0.05, size: [2, 1, 1], ...S },
    'a cornice': { shape: 'tube', closed: true, bend: 0, thick: [0.2, 0.3], path: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], profile: [[0, 1], [1, 1], [1, 0]], ...S }, // prettier-ignore
    'a leg': { shape: 'tube', path: [[0, 0, 0], [0.1, 0, 0.5], [0, 0, 1]], widths: [0.05, 0.1, 0.2], ...S }, // prettier-ignore
    'an awning': { shape: 'sheet', lines: [[[-1, 0, 2], [1, 0, 2]], [[-1, -1, 1.6], [1, -1, 1.6]]], sag: 0.1, ...S }, // prettier-ignore
    'a curtain': { shape: 'sheet', lines: [[[-0.5, 0, 2], [0.5, 0, 2]], [[-0.5, 0, 0.1], [0.5, 0, 0.1]]], folds: 9, ...S }, // prettier-ignore
  }
  test.each(Object.entries(all))('%s is drawn where it is measured', (_, part) => {
    expect(validateObject({ type: 'custom', parts: [part] })).toEqual([])
    for (const rotate of [0, [30, 20, 50]] as Part['rotate'][]) {
      // Boxes around round things that are turned are a little larger.
      if (!rotate) near(drawn([part]), filled([part]), 0.03)
      expect(columnsOf(thing([{ ...part, rotate }]))!.length).toBeGreaterThan(0)
    }
  })
  test('their size is the one they are given, and they stand on their place', () => {
    for (const [name, part] of Object.entries(all).filter(([, { size }]) => size)) {
      if (name === 'an arch' || name === 'what is kept') continue
      const [w, d, h] = part.size!
      near(filled([{ ...part, at: [0, 0, 0.5] }]), [[-w / 2, w / 2], [-d / 2, d / 2], [0.5, 0.5 + h]], 0.012) // prettier-ignore
    }
  })
  test('all their faces look outwards', () => {
    const v = (name: string) => volume(all[name]!)
    expect(v('a gable')).toBeCloseTo(0.8, 3)
    expect(v('a gable to the front')).toBeCloseTo(0.8, 3)
    expect(v('a hip')).toBeCloseTo(0.4 + 0.8 / 3, 3)
    expect(v('a tent')).toBeCloseTo(0.02, 3)
    expect(v('a shed')).toBeCloseTo(0.1, 3)
    expect(v('a gambrel')).toBeCloseTo(2 * 0.54, 3)
    expect(v('a mansard')).toBeCloseTo(
      (0.52 / 6) * (2 + 4 * 1.85 * 0.85 + 1.7 * 0.7) + 0.098 + (0.7 * 0.7 * 0.28) / 3,
      3,
    )
    expect(v('a mansard, open below')).toBeCloseTo(0.02, 3)
    expect(v('a barrel')).toBeCloseTo((Math.PI / 2) * 0.5 * 0.8 * 2, 1)
    expect(v('a barrel, open below')).toBeCloseTo(2 * 0.04, 2)
    expect(v('a dome')).toBeCloseTo((2 / 3) * Math.PI, 1)
    expect(v('a hood')).toBeCloseTo((2 / 3) * Math.PI * (0.5 - 0.95 * 0.45 * 0.95), 1)
    expect(v('a cornice')).toBeCloseTo(8 * 0.03, 1)
    expect(v('an awning')).toBeGreaterThan(0.01)
    expect(v('a curtain')).toBeGreaterThan(0.008)
    // An open strip with niches in its cross-section: both ends are closed.
    const steps: Part = { shape: 'tube', path: [[0, 0, 0], [3, 0, 0]], thick: [2, 2], profile: [[0, 0], [1, 0], [1, 1], [0.5, 1], [0.5, 0.5], [0, 0.5]], ...S } // prettier-ignore
    expect(volume(steps)).toBeCloseTo(9, 3)
    expect(volume({ ...steps, profile: steps.profile!.toReversed() })).toBeCloseTo(9, 3)
  })
  test('a profile is higher on the side it says: outside of a line against the clock', () => {
    // Seen along the way to the right, 0 is at the front.
    const part: Part = { shape: 'tube', path: [[0, 0, 0], [3, 0, 0]], thick: [2, 2], profile: [[0, 0], [1, 0], [0, 1]], ...S } // prettier-ignore
    const place = partGeometry(part).getAttribute('position')
    const high = Array.from({ length: place.count }, (_, i) => i).filter((i) => place.getY(i) > 0.9)
    expect(high.length).toBeGreaterThan(0)
    expect(high.every((i) => -place.getZ(i) < -0.9)).toBe(true)
  })
  test('corners get the radius they are given, or what there is room for', () => {
    const path: P3[] = [[0, 0, 0], [4, 0, 0], [4, 4, 0]] // prettier-ignore
    const [, start] = lineOf({ path, bend: 1 })
    expect(start!.map((v) => Math.round(v * 1000) / 1000)).toEqual([3, 0, 0])
    expect(lineOf({ path, bend: 100 }).every(([x, y]) => x! >= 0 && y! <= 4)).toBe(true)
    const round = lineOf({ path: [[-2, -1, 0], [2, -1, 0], [2, 1, 0], [-2, 1, 0]], closed: true, bend: 1 }) // prettier-ignore
    expect(around(round).flat().map((v) => Math.round(v * 100) / 100 + 0)).toEqual([-2, 2, -1, 1, 0, 0]) // prettier-ignore
  })
  test('a wheel turns around its shortest side and is one part', () => {
    expect(partsSize([all['a wheel']!])).toEqual([0.05, 0.6, 0.6])
    expect(new Set(expanded(all['a wheel']!).map(({ surface }) => surface))).toEqual(new Set(['red', 'gold']))
  })
})

describe('a tube with a foot', () => {
  const S = { surface: 'red' }
  const legs: Record<string, Part> = {
    'a slanted leg': { shape: 'tube', path: [[0.1, 0.1, 0.4], [0.3, 0.2, 0]], thick: 0.06, foot: true, ...S }, // prettier-ignore
    'one that is thinner below': { shape: 'tube', path: [[0.1, 0.1, 0.4], [0.3, 0.2, 0]], thick: 0.06, top: 0.5, foot: true, ...S }, // prettier-ignore
    'a curved one, from the floor up': { shape: 'tube', path: [[0.3, 0, 0], [0.12, 0, 0.12], [0, 0, 0.5]], widths: [0.09, 0.05, 0.04], foot: true, ...S }, // prettier-ignore
    'a hoop with two feet': { shape: 'tube', path: [[-0.4, 0, 0], [-0.2, 0, 0.5], [0.2, 0, 0.5], [0.4, 0, 0]], sharp: true, thick: 0.04, foot: true, ...S }, // prettier-ignore
    'a bent strip': { shape: 'tube', path: [[0, 0, 0.3], [0.3, 0, 0.3], [0.6, 0, 0]], bend: 0.05, thick: [0.05, 0.03], foot: true, ...S }, // prettier-ignore
  }
  test.each(Object.entries(legs))('%s stands flat on the floor, drawn, measured and in the way', (_, part) => {
    expect(validateObject({ type: 'custom', parts: [part] })).toEqual([])
    const place = partGeometry(part).getAttribute('position')
    const all = Array.from({ length: place.count }, (_, i) => [place.getX(i), -place.getZ(i), place.getY(i)] as P3)
    expect(Math.min(...all.map(([, , z]) => z))).toBeCloseTo(0, 6)
    // A whole face of it, as wide there as the slant makes it.
    const sole = around(all.filter(([, , z]) => Math.abs(z) < 1e-6))
    for (const [low, high] of sole.slice(0, 2)) expect(high! - low!).toBeGreaterThan(0.025)
    near(drawn([part]), filled([part]), 0.006)
    expect(filled([part])[2]![0]).toBeCloseTo(0, 6)
    expect(Math.min(...columnsOf(thing([part]))!.map(({ low }) => low))).toBeCloseTo(0, 6)
    expect(volume(part)).toBeGreaterThan(0)
  })
  test('two feet close to each other each have their own floor', () => {
    const tube = { shape: 'tube', thick: 0.06, sharp: true, foot: true, ...S } as const
    // One stands on a step beside the other.
    const step: Part = { ...tube, path: [[0, 0, 0], [0.025, 0, 0.2], [0.05, 0, 0.02]] } // prettier-ignore
    expect(drawn([step])[2]![0]).toBeCloseTo(0, 6)
    const place = partGeometry(step).getAttribute('position')
    const heights = Array.from({ length: place.count }, (_, i) => Math.round(place.getY(i) * 1e4) / 1e4)
    expect(heights.filter((z) => z === 0).length).toBeGreaterThan(8)
    expect(heights.filter((z) => z === 0.02).length).toBeGreaterThan(8)
    // Both come down on the slant: the second is as long there as if it stood alone, 7 cm instead of 6.
    const pair: Part = { ...tube, path: [[0, 0, 0], [-0.2, 0, 0.3], [-0.12, 0, 0.3], [0.05, 0, 0]] } // prettier-ignore
    expect(filled([pair])[0]![1]!).toBeCloseTo(0.05 + 0.03 * Math.hypot(1, 0.17 / 0.3), 6)
  })
  test('nothing else about it changes, and without one it is as it was', () => {
    const { foot: _, ...plain } = legs['a slanted leg']!
    expect(filled([plain])[2]![0]).toBeLessThan(-0.01)
    // Cut level through the middle of its end it has as much wood as cut square: both end rounded above.
    expect(volume(legs['a slanted leg']!) / volume(plain)).toBeCloseTo(1, 1)
    const top = (part: Part) => drawn([part])[2]![1]!
    expect(top(legs['a slanted leg']!)).toBe(top(plain))
    const level: Part = { ...plain, path: [[0, 0, 0.4], [0.5, 0, 0.4], [0.5, 0, 0]], bend: 0.1 } // prettier-ignore
    near(drawn([{ ...level, foot: true }]), drawn([level]), 1e-6)
  })
  test('mirrored, repeated, turned and put on something it still has one', () => {
    const four: Part = { ...legs['a slanted leg']!, mirror: 'xy' }
    near(drawn([four]), [[-0.337, 0.337], [-0.234, 0.234], [0, 0.41]], 0.01) // prettier-ignore
    for (const parts of [
      onto([four], { id: 'b', at: [1, 0, 0.5], turn: 30 }),
      [{ ...four, at: [0, 0, 0.5], repeat: { count: 3, step: [1, 0, 0] } } as Part],
    ]) {
      expect(drawn(parts)[2]![0]).toBeCloseTo(0.5, 6)
      near(drawn(parts), filled(parts), 0.02)
    }
  })
  test('where there is nothing to stand on is said', () => {
    const says = (part: Partial<Part>) =>
      validateObject({ type: 'custom', parts: [{ ...legs['a slanted leg']!, ...part }] }).join()
    expect(says({ path: [[0, 0, 0.1], [1, 0, 0]] })).toContain('foot: no end of its path comes down') // prettier-ignore
    expect(says({ closed: true })).toContain('foot: a closed tube has no ends')
    expect(says({ shape: 'cylinder', size: [1, 1, 1] })).toContain('foot is for a tube')
    expect(says({ foot: 'yes' as never })).toContain('foot must be true or false')
  })
})

describe('programs', () => {
  const run = async (code: string) => {
    const draft = newDraft({ base: [], values: {} } as never)
    const { value } = await runStep(draft, code, undefined)
    return { value, parts: draft.parts }
  }
  test('turn a group about a point, or point it at something', async () => {
    const { parts } = await run(`
      part("head", {shape: "cone", size: [0.2, 0.2, 0.3], at: [0, 0, 1], surface: "red"})
      part("bulbs", {shape: "sphere", size: [0.02, 0.02, 0.02], at: [0.1, 0, 1], surface: "red", repeat: {count: 4, around: "z"}})
      turn("*", {about: [0, 0, 1], toward: [5, 0, 1]})`)
    near(filled([parts[0]!]), [[0, 0.3], [-0.1, 0.1], [0.9, 1.1]]) // prettier-ignore
    near(filled([parts[1]!]), [[0, 0.02], [-0.11, 0.11], [0.89, 1.11]]) // prettier-ignore
  })
  test('that are turned stay what they were', () => {
    const part = box({ at: [1, 0, 0], repeat: [{ count: 3, step: [0, 0, 0.5] }, { count: 5, around: 'z' }] }) // prettier-ignore
    const by = { about: [0.3, 1, 0] as P3, rotate: [40, 50, 60] as P3 }
    const [whole, single] = [
      turnedAbout(part, by)!.flatMap(expanded),
      expanded(part).flatMap((one) => turnedAbout(one, by)!),
    ]
    near(whole.map(({ at }) => at!), single.map(({ at }) => at!)) // prettier-ignore
  })
  test('throw the same dice every time, and the rest of Math is there', async () => {
    const code = 'return [Math.random(), Math.random(), Math.max(...[1, 5, 2]), Math.round(Math.PI * 100)]'
    const [a, b] = [await run(code), await run(code)]
    expect(a.value).toEqual(b.value)
    const [x, y, most, pi] = a.value as number[]
    expect([x === y, most, pi]).toEqual([false, 5, 314])
  })
})

describe('odd ones', () => {
  test('repeats of repeats never make more than a part may have', () => {
    const many = { count: 2000, step: [1, 0, 0] as P3 }
    expect(expanded(box({ repeat: [many, many, many] }))).toHaveLength(2000)
  })
  test('a mirrored part that is turned keeps its other side', () => {
    const pair = box({ at: [1, 0, 0], mirror: 'x' })
    const about: P3 = [0, 0, 0]
    expect(turnedAbout(pair, { about, rotate: 90 })!.map(({ at }) => at)).toEqual([[0, 1, 0], [0, -1, 0]]) // prettier-ignore
    // Tipped over the line between them it still is one part.
    expect(turnedAbout(pair, { about, rotate: [30, 0, 0] })).toMatchObject([{ mirror: 'x', at: [1, 0, 0] }])
    const by = { about: [0.2, 0.7, 0] as P3, rotate: [20, 30, 40] as P3 }
    const rows = box({ at: [1, 0.5, 0], mirror: 'xy', repeat: { count: 3, step: [0.2, 0, 0.3] } })
    const [whole, each] = [turnedAbout(rows, by)!, singles(rows).flatMap((one) => turnedAbout(one, by)!)]
    expect(whole).toEqual(each)
    expect(whole).toHaveLength(12)
  })
  test('a strip is as wide around its corners as it is drawn', () => {
    const path: P3[] = [[-1, -1, 0.5], [1, -1, 0.5], [1, 1, 0.5], [-1, 1, 0.5]] // prettier-ignore
    const frame: Part = { shape: 'tube', path, closed: true, bend: 0, thick: [0.4, 0.1], surface: 'red' }
    near(filled([frame]), [[-1.2, 1.2], [-1.2, 1.2], [0.45, 0.55]]) // prettier-ignore
    near(filled([frame]), drawn([frame]))
    // Closed, and its first point again: the same.
    for (const bend of [0, 0.3])
      expect(lineOf({ path: [...path, path[0]!], closed: true, bend })).toEqual(lineOf({ path, closed: true, bend }))
  })
  test('widths are those of the points they are given for', () => {
    const path: P3[] = [[0, 0, 0], [1, 0, 0], [2, 0, 0]] // prettier-ignore
    const { size, shares } = tubeOf({ shape: 'tube', path, sharp: true, widths: [0.1, 1.1, 1.1], surface: 'red' })
    near([shares.map((share) => share * size[0])], [[0.1, 1.1, 1.1]])
  })
  test('rows of what goes along a path move once', () => {
    const line: P3[] = [[0, 0, 0], [1, 0, 0]] // prettier-ignore
    const rows = box({
      repeat: [
        { count: 2, path: line },
        { count: 2, to: [0, 2, 0] },
      ],
    })
    expect(places(shifted(rows, [1, 0, 0]))).toEqual(places(rows).map(([x, y, z]) => [x! + 1, y!, z!]))
  })
  test('a thin wheel is no thicker than it says', () => {
    for (const spokes of [3, 5, 9, 30])
      near(filled([{ shape: 'wheel', size: [1, 1, 0.01], spokes, surface: 'red' }]), [[-0.5, 0.5], [-0.5, 0.5], [0, 0.01]], 5e-4) // prettier-ignore
  })
  test('the folds of a mirrored cloth are mirrored', () => {
    const lines: P3[][] = [[[0, 0.1, 2], [2, 0.1, 2]], [[0, 0.1, 0], [2, 0.1, 0]]] // prettier-ignore
    const cloth: Part = { shape: 'sheet', lines, folds: 3, sag: 0.1, surface: 'red', mirror: 'xy' }
    const [own, ...others] = singles(cloth)
    const [rows, signs] = [sheetOf(own!).rows, [[1, -1], [-1, 1], [-1, -1]]] // prettier-ignore
    others.forEach((other, i) => {
      const [mx, my] = signs[i]!
      const there = sheetOf(other).rows
      near((mx! * my! < 0 ? there.toReversed() : there).flat(), rows.flat().map(([x, y, z]) => [x * mx!, y * my!, z]), 1e-6) // prettier-ignore
    })
  })
  test('up a spiral to where the last one is', () => {
    const at: P3 = [1, 0, 0]
    const half = box({ at, repeat: { count: 5, around: 'z', angle: 180, to: [-1, 0, 2] } })
    expect(places(half).at(-1)).toEqual([-1, 0, 2])
    expect(places(half)[2]).toEqual([0, 1, 1])
    const off = box({ at, repeat: { count: 2, around: 'z', angle: 180, to: [1, 0, 1] } })
    expect(places(off)).toEqual([[1, 0, 0], [1, 0, 1]]) // prettier-ignore
    // All the pieces of a wheel go along with it.
    const wheel: Part = { ...off, shape: 'wheel', size: [0.4, 0.1, 0.4] }
    near(filled([wheel]), [[0.8, 1.2], [-0.05, 0.05], [0, 1.4]]) // prettier-ignore
  })
})

test('a bend at points that lie nearly on each other is still a bend', () => {
  // Each is within a tenth of a millimetre of the one before it, and the last one is where the first one was.
  const corners: P3[] = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]] // prettier-ignore
  const path = corners.flatMap(([x, y]) => [0, 0.0001, 0.0002, 0].map((z): P3 => [x, y, z]))
  const line = lineOf({ path, closed: true, bend: 0.1 })
  expect(line.length).toBeGreaterThan(20)
  expect(line.flat().every(Number.isFinite)).toBe(true)
  expect(() =>
    partGeometry({ shape: 'tube', path, closed: true, bend: 0.1, thick: 0.02, surface: 'red' }),
  ).not.toThrow()
})
