import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { rebuild } from '../src/agent/carpentry'
import { CUTS_GUIDE } from '../src/agent/parts'
import { cutGeometry } from '../src/build/cuts'
import { MaterialLibrary } from '../src/build/materials'
import { buildObject } from '../src/build/objects'
import { mirrored, partGeometry } from '../src/build/shapes'
import { exampleHouse } from '../src/example'
import { partBoxes, turnedPart } from '../src/house/catalog'
import { volumeOf } from '../src/house/carve'
import { checkHouse } from '../src/house/check'
import { movedTo } from '../src/house/cuts'
import { turnedAbout } from '../src/house/expand'
import type { Cut, House, HouseObject, P2, P3, Part } from '../src/house/schema'
import { skinOf } from '../src/house/solids'
import { validateHouse, validateObject } from '../src/house/validate'
import { checkProp } from '../src/props/fill'
import { onto } from '../src/props/onto'
import { propText } from '../src/props/text'
import { testHouse } from './house'

const box = (size: P3, at: P3 = [0, 0, 0], more: Partial<Cut> = {}): Cut => ({ shape: 'box', size, at, ...more })
const round = (size: P3, at: P3 = [0, 0, 0], more: Partial<Cut> = {}): Cut => ({ shape: 'cylinder', size, at, ...more })
const part = (cut: Cut[], more: Partial<Part> = {}): Part => ({
  shape: 'box',
  size: [1, 0.6, 0.9],
  surface: 'wood',
  cut,
  ...more,
})
/** Turned, in its place and mirrored. */
function drawn(one: Part, mx = 1, my = 1) {
  const geometry = cutGeometry(one)
  const { position, normal } = geometry.attributes as Record<string, THREE.BufferAttribute>
  for (const [list, as] of [
    [position!, one],
    [normal!, { shape: 'box', rotate: one.rotate }],
  ] as const)
    // prettier-ignore
    for (let i = 0; i < list.count; i++) {
      const [x, y, z] = turnedPart(as, [list.getX(i), -list.getZ(i), list.getY(i)])
      list.setXYZ(i, x, z, -y)
    }
  return mirrored(geometry, mx, my)
}
const WHOLE = 1 * 0.6 * 0.9
/** Of a round thing with as many sides as ours, as a share of its box. */
const SHARE = (28 / 8) * Math.sin((2 * Math.PI) / 28)

/** The volume within, and whether the skin is closed: every edge is there once in each direction. */
function measure(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const edges = new Map<string, number>()
  const at = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i)
  const key = (p: THREE.Vector3) => p.toArray().join()
  let volume = 0
  let turned = 0
  for (let i = 0; i < position.count; i += 3) {
    const [a, b, c] = [at(i), at(i + 1), at(i + 2)]
    volume += a.dot(b.clone().cross(c)) / 6
    const flat = b.clone().sub(a).cross(c.clone().sub(a))
    // One as thin as a hair may be bent over by its last digits.
    const long = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))
    if (flat.dot(new THREE.Vector3().fromBufferAttribute(normal, i)) < -1e-5 * long) turned++
    for (const [p, q] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const [one, other] = [key(p), key(q)]
      const [name, by] = one < other ? [`${one} ${other}`, 1] : [`${other} ${one}`, -1]
      edges.set(name, (edges.get(name) ?? 0) + by)
    }
  }
  return { volume, isClosed: [...edges.values()].every((n) => n === 0), turned, triangles: position.count / 3 }
}
const wrongIn = (...parts: Part[]) => validateObject({ type: 'custom', parts })
const left = (one: Part) => {
  expect(wrongIn(one)).toEqual([])
  const { volume, isClosed, turned } = measure(drawn(one))
  expect({ isClosed, turned }).toEqual({ isClosed: true, turned: 0 })
  return volume
}

describe('what is left is the part without what both share', () => {
  const heart: P2[] = [
    [-0.1, 0],
    [0.1, 0],
    [0.1, 0.1],
    [0, 0.04],
    [-0.1, 0.1],
  ]
  const cases: [string, Part, number][] = [
    ['a sink', part([box([0.5, 0.4, 0.2], [0, 0, 0.75])]), 0.5 * 0.4 * 0.15],
    ['a niche, flush with two sides', part([box([0.5, 0.3, 0.4], [0.25, -0.15, 0.3])]), 0.5 * 0.3 * 0.4],
    ['a way through', part([box([0.5, 1, 0.4], [0, 0, 0.3])]), 0.5 * 0.6 * 0.4],
    ['all of its upper half', part([box([2, 2, 2], [0, 0, 0.5])]), 0.6 * 0.4],
    [
      'two that overlap, one beyond the corner',
      part([box([0.4, 0.4, 0.4], [0.4, 0.2, 0.7]), box([0.4, 0.2, 0.5], [0.2, 0.1, 0.6])]),
      0.3 * 0.3 * 0.2 + 0.4 * 0.2 * 0.3 - 0.2 * 0.2 * 0.2,
    ],
    ['a round basin', part([round([0.4, 0.4, 0.2], [0, 0, 0.75])]), 0.4 * 0.4 * 0.15 * SHARE],
    ['a round one over the edge', part([round([0.4, 0.4, 0.2], [0, 0.3, 0.75])]), (0.4 * 0.4 * 0.15 * SHARE) / 2],
    [
      'a pipe from front to back',
      part([round([0.2, 0.1, 2], [0, 1, 0.5], { rotate: [90, 0, 0] })]),
      0.2 * 0.1 * 0.6 * SHARE,
    ],
    ['a pipe from side to side', part([round([0.1, 0.1, 2], [-1, 0, 0.5], { rotate: [0, 90, 0] })]), 0.01 * SHARE],
    ['a box askew', part([box([0.2, 0.2, 0.1], [0.1, 0, 0.85], { rotate: 30 })]), 0.2 * 0.2 * 0.05],
    [
      'an outline from the front, with an island',
      part([
        {
          shape: 'outline',
          thick: 0.2,
          at: [0, -0.3, 0.4],
          outline: [
            [-0.2, 0],
            [0.2, 0],
            [0.2, 0.3],
            [-0.2, 0.3],
          ],
          holes: [
            [
              [-0.1, 0.1],
              [0.1, 0.1],
              [0.1, 0.2],
              [-0.1, 0.2],
            ],
          ],
        },
      ]),
      0.1 * (0.4 * 0.3 - 0.2 * 0.1),
    ],
    [
      'an outline from above with a dent',
      part([{ shape: 'outline', flat: true, thick: 1, at: [0.1, 0.05, 0.6], outline: heart }]),
      (0.2 * 0.1 - 0.5 * 0.2 * 0.06) * 0.3,
    ],
    [
      'a sink with a drain, and a niche',
      part([
        box([0.5, 0.4, 0.2], [0, 0, 0.75]),
        round([0.05, 0.05, 1], [0, 0, 0]),
        box([0.4, 0.3, 0.3], [0, -0.3, 0.2]),
      ]),
      0.5 * 0.4 * 0.15 + 0.4 * 0.15 * 0.3 + 0.05 * 0.05 * SHARE * (0.75 - 0.3),
    ],
  ]
  // The drain goes through the middle, which the niche does not reach.
  cases.at(-1)![2] = 0.5 * 0.4 * 0.15 + 0.4 * 0.15 * 0.3 + 0.05 * 0.05 * SHARE * 0.75
  test.each(cases)('%s', (_, one, gone) => {
    expect(left(one)).toBeCloseTo(WHOLE - gone, 6)
    // Turned and somewhere else it is the same.
    const [there] = onto([one], { id: 'x', at: [0.123, 0.456, 0.7], turn: 37 })
    expect(left(there!)).toBeCloseTo(WHOLE - gone, 5)
    for (const [mx, my] of [
      [-1, 1],
      [1, -1],
      [-1, -1],
    ] as const) {
      const { volume, isClosed, turned } = measure(drawn(there!, mx, my))
      expect({ isClosed, turned }).toEqual({ isClosed: true, turned: 0 })
      expect(volume).toBeCloseTo(WHOLE - gone, 5)
    }
  })

  test('many at random: what two of them take is what each takes, without what they share', () => {
    let seed = 5
    const random = (low: number, high: number) => {
      seed = (seed * 48271) % 2147483647
      return low + ((high - low) * seed) / 2147483647
    }
    const any = (): Cut => {
      const at: P3 = [random(-0.6, 0.6), random(-0.4, 0.4), random(-0.1, 0.8)]
      const size: P3 = [random(0.1, 0.6), random(0.1, 0.6), random(0.2, 0.6)]
      const kind = Math.floor(random(0, 3))
      if (kind < 2) return { shape: kind ? 'box' : 'cylinder', size, at, rotate: random(0, 90) }
      const outline = Array.from({ length: 7 }, (_, i): P2 => {
        const [far, angle] = [random(0.05, 0.4), (i / 7) * 2 * Math.PI]
        return [far * Math.cos(angle), far * Math.sin(angle)]
      })
      return { shape: 'outline', flat: true, smooth: random(0, 1) > 0.5, thick: size[2], at, outline }
    }
    let tried = 0
    for (let i = 0; i < 16; i++) {
      const cuts = Array.from({ length: 4 }, any).filter((one) => !wrongIn(part([one])).length)
      if (cuts.length < 2) continue
      tried++
      const together = left(part(cuts))
      const single = cuts.map((one) => WHOLE - left(part([one])))
      expect(together).toBeGreaterThan(WHOLE - single.reduce((a, b) => a + b) - 1e-6)
      expect(together).toBeLessThan(WHOLE - Math.max(...single) + 1e-6)
      // Cutting the same twice, or in another order, changes nothing.
      expect(left(part([...cuts, ...cuts].reverse()))).toBeCloseTo(together, 6)
    }
    expect(tried).toBeGreaterThan(8)
  })

  const star: P2[] = Array.from({ length: 10 }, (_, i) => {
    const [far, angle] = [i % 2 ? 0.25 : 0.5, (i / 5) * Math.PI]
    return [far * Math.cos(angle), far * Math.sin(angle)]
  })
  const size: P3 = [1, 0.8, 0.9]
  const shapes: Record<string, Cut> = {
    'a round box': { shape: 'box', size, round: 0.05 },
    'a box with flat edges': { shape: 'box', size, bevel: 0.04 },
    'a box narrower above': { shape: 'box', size, top: 0.6, round: 0.01 },
    'a cylinder': { shape: 'cylinder', size, top: 0.8 },
    'a cone': { shape: 'cone', size },
    'a ball': { shape: 'sphere', size },
    'a dome': { shape: 'sphere', size, half: true },
    'a hood': { shape: 'sphere', size, half: true, hollow: 0.05 },
    'a turned one': { shape: 'turned', size, profile: [[0.7, 0], [1, 0.2], [0.3, 0.5], [0.6, 0.8], [0, 1]] }, // prettier-ignore
    'a star': { shape: 'outline', outline: star, thick: 0.9, flat: true, round: 0.02 },
    'a smooth one with a hole': { shape: 'outline', outline: star, holes: [star.map(([a, b]) => [a / 3, b / 3])], thick: 0.4, smooth: true, at: [0, 0, 0.5] }, // prettier-ignore
    'a body': { shape: 'body', square: 0.5, sections: [[0, 0.5, 0.4], [0.4, 1, 0.6], [0.9, 0.5, 0.7]] }, // prettier-ignore
    'a vase': { shape: 'body', hollow: 0.04, sections: [[0, 0.5, 0.4], [0.4, 1, 0.6], [0.9, 0.5, 0.7]] }, // prettier-ignore
    'a hull': { shape: 'hull', points: [[-0.5, -0.4, 0], [0.5, -0.3, 0], [0.4, 0.4, 0.1], [-0.3, 0.4, 0], [0.1, 0, 0.9], [-0.2, 0.1, 0.8], [0, 0, 0.4]] }, // prettier-ignore
  }
  test.each(Object.entries(shapes))('%s, cut askew by others', (_, one) => {
    const whole = { ...one, surface: 'wood' } as Part
    const volume = volumeOf(skinOf(whole))
    const [reach] = partBoxes(whole)
    const [name] = Object.entries(shapes).find(([, own]) => own === one)!
    for (const other of ['a round box', 'a ball', 'a turned one', 'a smooth one with a hole', 'a hull']) {
      const cut = shapes[other]!
      const there: Cut = { ...cut, at: [0.31, -0.22, 0.27], rotate: [35, 20, name.length * 7] }
      if (wrongIn({ ...whole, cut: [there] }).length) continue
      const [away, both] = [left({ ...whole, cut: [there] }), left({ ...whole, cut: [{ ...there, keep: true }] })]
      expect({ other, sum: Math.round((away + both) * 1e5) }).toEqual({ other, sum: Math.round(volume * 1e5) })
      const box = new THREE.Box3().setFromBufferAttribute(
        drawn({ ...whole, cut: [there] }).getAttribute('position') as THREE.BufferAttribute,
      )
      for (const [i, axis] of (['x', 'z', 'y'] as const).entries()) {
        const [low, high] = axis === 'z' ? [-box.max.z, -box.min.z] : [box.min[axis], box.max[axis]]
        expect(low).toBeGreaterThan(reach!.min[i]! - 1e-5)
        expect(high).toBeLessThan(reach!.max[i]! + 1e-5)
      }
    }
  })

  test('what is kept, and where it ends', () => {
    const lens = part([{ shape: 'sphere', size: [0.6, 0.6, 0.6], at: [0, 0, 0.1], keep: true }], { size: [2, 2, 0.3] })
    expect(partBoxes(lens)[0]!.min.map((v) => Math.round(v * 1e4) / 1e4)).toEqual([-0.3, -0.3, 0.1])
    const bar = part([box([0.4, 0.4, 0.4], [0.3, 0, 0.2], { keep: true }), box([1, 1, 0.1], [0, 0, 0.3])])
    expect(left(bar)).toBeCloseTo(0.4 * 0.4 * 0.3, 6)
    expect(partBoxes({ ...bar, mirror: 'x' })).toHaveLength(2)
  })

  test('flat edges, and a hull', () => {
    const cube = (more: Partial<Part>) => volumeOf(skinOf({ shape: 'box', size: [1, 1, 1], ...more }))
    const b = 0.1
    // Twelve edges, without the corners that they share, and those.
    expect(1 - cube({ bevel: b })).toBeCloseTo((12 * (1 - 2 * b) * b * b) / 2 + 8 * (b ** 3 - b ** 3 / 6), 9)
    const prism = { shape: 'outline', thick: 0.2, outline: star, bevel: 0.02 } as const
    expect(measure(partGeometry(prism)).isClosed).toBe(true)
    expect(volumeOf(skinOf(prism))).toBeLessThan(volumeOf(skinOf({ ...prism, bevel: undefined })))
    const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [0, 2].map((z): P3 => [x, y, z])))
    const hull: Part = { shape: 'hull', points: [...corners, [0, 0, 1], [0.5, 1, 2], [1, 1, 2]], surface: 'red' }
    expect(skinOf(hull)).toHaveLength(6)
    expect(measure(partGeometry(hull))).toMatchObject({ isClosed: true, turned: 0 })
    expect(volumeOf(skinOf(hull))).toBeCloseTo(8, 9)
    expect(partBoxes(hull)).toEqual([{ min: [-1, -1, 0], max: [1, 1, 2] }])
    expect(wrongIn({ ...hull, points: corners.map(([x, y]) => [x, y, 1]) }).join()).toContain('all lie in one plane')
    expect(wrongIn({ shape: 'cone', size: [1, 1, 1], bevel: 0.1, surface: 'red' }).join()).toContain(
      'bevel is for a box',
    )
    expect(wrongIn({ shape: 'box', size: [1, 1, 1], bevel: 0.1, round: 0.1, surface: 'red' }).join()).toContain('leave out round or bevel') // prettier-ignore
  })

  test('it reaches as far as the whole box, and is cheap', () => {
    const sink = part([box([0.5, 0.4, 0.2], [0, 0, 0.75])], { at: [0.2, 0.1, 0.3], rotate: 0 })
    const geometry = drawn(sink)
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox!
    const [whole] = partBoxes(sink)
    expect([min.x, -max.z, min.y, max.x, -min.z, max.y].map((v) => Math.round(v * 1e5) / 1e5)).toEqual(
      [...whole!.min, ...whole!.max].map((v) => Math.round(v * 1e5) / 1e5),
    )
    expect(partBoxes(sink)).toEqual(partBoxes({ ...sink, cut: undefined }))
    expect(measure(geometry).triangles).toBeLessThan(100)
  })

  test('a skin thinner than 0.2 mm is not left standing', () => {
    const triangles = (y: number) => measure(drawn(part([box([0.5, 0.2, 0.4], [0, y, 0.3])]))).triangles
    expect(triangles(-0.2 + 1e-4)).toBe(triangles(-0.2))
    expect(triangles(-0.2 + 3e-4)).not.toBe(triangles(-0.2))
    // Also at a narrow side.
    const plate = (x: number) => measure(drawn(part([box([0.2, 0.2, 0.04], [x, 0, -0.01])], { size: [1, 1, 0.02] })))
    expect(plate(0.3999).volume).toBeCloseTo(plate(0.4).volume, 6)
    expect(plate(0.3999).triangles).toBe(plate(0.4).triangles)
  })

  test('two sides of a hull that are nearly level are two', () => {
    const roof = [0, 1].flatMap((y): P3[] => [[-5, y, 0], [5, y, 0], [5, y, 1], [0, y, 1.0001], [-5, y, 1]]) // prettier-ignore
    const hull: Part = { shape: 'hull', points: roof, surface: 'red' }
    expect(skinOf(hull)).toHaveLength(7)
    const { volume, isClosed } = measure(partGeometry(hull))
    expect(isClosed).toBe(true)
    expect(volume).toBeCloseTo(10.0005, 4)
    // Any cloud, also one of many points nearly in one plane.
    let seed = 5
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    for (let n = 0; n < 40; n++) {
      const flat = n % 2 ? 1 : 2e-6
      const points = Array.from({ length: 14 }, (_, i): P3 => [next(), next(), i % 3 ? next() * flat : 1])
      expect(measure(partGeometry({ ...hull, points })).isClosed).toBe(true)
    }
  })

  test('an edge goes in at most to the middle of a narrow outline, with a cut and without', () => {
    const slat: Part = { shape: 'outline', outline: [[-0.02, 0], [0.02, 0], [0.02, 1], [-0.02, 1]], thick: 0.1, surface: 'red' } // prettier-ignore
    // Narrow only in its middle, and between a hole and the rim.
    const neck: Part = { ...slat, outline: [[-0.2, 0], [0.2, 0], [0.02, 0.5], [0.2, 1], [-0.2, 1], [-0.02, 0.5]] } // prettier-ignore
    const frame: Part = { ...slat, outline: [[-0.2, 0], [0.2, 0], [0.2, 1], [-0.2, 1]], holes: [[[-0.17, 0.1], [0.17, 0.1], [0.17, 0.9], [-0.17, 0.9]]] } // prettier-ignore
    for (const one of [slat, neck, frame]) {
      const whole = volumeOf(skinOf(one))
      for (const edge of [{ bevel: 0.03 }, { round: 0.03 }]) {
        const made = measure(partGeometry({ ...one, ...edge }))
        expect(made).toMatchObject({ isClosed: true, turned: 0 })
        expect(made.volume).toBeLessThan(whole)
        expect(made.volume).toBeGreaterThan(whole * 0.7)
        const skin = volumeOf(skinOf({ ...one, ...edge }))
        expect(Math.abs(skin - made.volume)).toBeLessThan(whole * 0.03)
      }
    }
  })
})

describe('in a piece', () => {
  const library = new MaterialLibrary()
  const { scene } = exampleHouse()
  const build = (parts: Part[], more: Partial<HouseObject> = {}) => {
    const object: HouseObject = { id: 'made', type: 'custom', position: [0, 0], rotation: 0, parts, ...more }
    const group = buildObject(object, library, scene)
    return group.children as THREE.Mesh<THREE.BufferGeometry>[]
  }

  test('one mesh, stretched with the piece', () => {
    const [mesh, ...more] = build([part([box([0.5, 0.4, 0.2], [0, 0, 0.75])])], { size: [2, 0.6, 1.8] })
    expect(more).toEqual([])
    const { volume, isClosed } = measure(mesh!.geometry)
    expect(isClosed).toBe(true)
    expect(volume).toBeCloseTo(4 * (WHOLE - 0.03), 5)
  })

  test('its copies are mirrored with their cuts', () => {
    const one = part([box([0.2, 0.2, 0.2], [0.7, -0.2, 0.8])], { at: [0.5, 0, 0], size: [0.8, 0.6, 0.9] })
    const [mesh] = build([{ ...one, mirror: 'x' }])
    expect(measure(mesh!.geometry).volume).toBeCloseTo(2 * (0.8 * 0.6 * 0.9 - 0.2 * 0.2 * 0.1), 5)
    const points = mesh!.geometry.getAttribute('position')
    const inner = new Set<number>()
    for (let i = 0; i < points.count; i++)
      if (Math.abs(points.getY(i) - 0.8) < 1e-6) inner.add(Math.round(points.getX(i) * 100) / 100)
    for (const x of [-0.8, -0.6, 0.6, 0.8]) expect(inner).toContain(x)
  })

  test('the texture runs on over all of a side, also at 45 degrees', () => {
    for (const rotate of [0, 45, 30]) {
      const cut = box([0.5, 1, 0.4], [0, 0, 0.3], { rotate })
      const [mesh] = build([part([cut], { rotate, surface: 'planks' })])
      const { position, normal, uv } = mesh!.geometry.attributes as Record<string, THREE.BufferAttribute>
      const front = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), (rotate * Math.PI) / 180)
      const seen = new Map<string, string>()
      let corners = 0
      for (let i = 0; i < position!.count; i++) {
        if (new THREE.Vector3().fromBufferAttribute(normal!, i).dot(front) < 0.999) continue
        corners++
        const key = [position!.getX(i), position!.getY(i), position!.getZ(i)].map((v) => v.toFixed(4)).join()
        const own = `${uv!.getX(i).toFixed(3)} ${uv!.getY(i).toFixed(3)}`
        expect(seen.get(key) ?? own).toBe(own)
        seen.set(key, own)
      }
      expect(corners).toBeGreaterThan(20)
    }
  })

  test('a part without cuts is built as before', () => {
    const one = part([])
    const [mesh] = build([one])
    expect(mesh!.geometry.getAttribute('position').array).toEqual(
      partGeometry(one).toNonIndexed().getAttribute('position').array,
    )
  })
})

describe('what can not be done is refused, with what to write instead', () => {
  const sink = box([0.5, 0.4, 0.2], [0, 0, 0.75])
  const cases: [string, Part, string][] = [
    [
      'too high',
      part([box([0.5, 0.4, 0.2], [0, 0, 0.95])]),
      'it is 0.05 m above the part, which is at x -0.5 to 0.5, y -0.3 to 0.3, z 0 to 0.9',
    ],
    [
      'in the frame of the part',
      part([box([0.5, 0.4, 0.2], [0, 0, 0])], { at: [2, 0, 0] }),
      'it is 1.25 m left of the part',
    ],
    ['only touching', part([box([0.5, 0.4, 0.2], [0, 0, 0.9])]), 'it is 0 m above the part'],
    ['past a corner', part([box([0.1, 0.4, 2], [0.62, 0.42, 0], { rotate: 45 })]), 'passes beside the part'],
    ['everything', part([box([2, 2, 2], [0, 0, -0.5])]), 'its cuts take all of it away'],
    [
      'everything together',
      part([box([1, 1, 2], [0.5, 0, -0.5]), box([1, 1, 2], [-0.5, 0, -0.5])]),
      'take all of it away',
    ],
    [
      'nothing in common',
      part([box([0.2, 0.2, 0.2], [0, 0, 2], { keep: true })]),
      'of one with keep: true only what lies in it stays',
    ],
    [
      'all of it kept',
      part([box([2, 2, 2], [0, 0, -0.5], { keep: true })]),
      'keep: true only what lies in it stays, and all of the part does',
    ],
    [
      'a tube',
      {
        shape: 'tube',
        path: [
          [0, 0, 0],
          [0, 0, 1],
        ],
        thick: 0.1,
        surface: 'red',
        cut: [sink],
      },
      'cut is for shapes with an inside, box, cylinder',
    ],
    ['no size', part([{ shape: 'box' }]), 'cut 1: shape "box" needs size'],
    ['no thickness', part([{ shape: 'outline', outline: [[0, 0], [1, 0], [0, 1]] }]), 'needs thick'], // prettier-ignore
    ['no area', part([{ shape: 'outline', thick: 1, outline: [[0, 0], [1, 0], [0.5, 0]] }]), 'its outline has no area'], // prettier-ignore
    [
      'a flat hull',
      part([
        {
          shape: 'hull',
          points: [
            [0, 0, 0],
            [1, 0, 0],
            [0, 1, 0],
            [1, 1, 0],
          ],
        },
      ]),
      'its points all lie in one plane',
    ],
    [
      'a tube that cuts',
      part([{ ...sink, shape: 'tube' } as unknown as Cut]),
      'shape must be one of "box", "cylinder"',
    ],
    ['colored', part([{ ...sink, surface: 'red' } as Cut]), 'unknown field "surface"'],
    ['cut itself', part([{ ...sink, cut: [sink] } as Cut]), 'unknown field "cut"'],
    ['too many', part(Array.from({ length: 61 }, () => sink)), 'at most 60'],
    [
      'too fine',
      part(Array.from({ length: 20 }, (_, i) => ({ ...sink, shape: 'sphere' as const, at: [0, 0, 0.5 + i / 100] }))),
      'have 7686 faces together, at most 6000',
    ],
  ]
  test('teeth through teeth, before they fill the memory', () => {
    const teeth = Array.from({ length: 49 }, (_, i) => (48 - i) / 41 - 0.6)
    const outline: P2[] = [[-0.6, -0.1], [0.6, -0.1], ...teeth.flatMap((x): P2[] => [[x + 0.02, 0], [x + 0.02, 1.2], [x + 0.01, 1.2], [x + 0.01, 0]])] // prettier-ignore
    const comb: Cut = { shape: 'outline', outline, thick: 2 }
    const cube = part([{ ...comb, at: [0, 0, -0.1] }, { ...comb, at: [0, 0, -0.1], rotate: 90 }, { ...comb, at: [-0.6, 0, 0.5], rotate: [0, 90, 0] }], { size: [1, 1, 1] }) // prettier-ignore
    expect(wrongIn(cube).join()).toContain('more than 60000 pieces come of it: take fewer teeth')
    expect(wrongIn({ ...cube, cut: cube.cut!.slice(0, 1) })).toEqual([])
  })
  test('a film between two cuts that only the last digits leave', () => {
    const film = part([box([2, 2, 2], [1.000002, 0, -0.5]), box([2, 2, 2], [-1, 0, -0.5])])
    expect(wrongIn(film).join()).toContain('its cuts take all of it away')
  })
  test.each(cases)('%s', (_, one, words) => {
    const wrong = wrongIn(one)
    expect(wrong.join('\n')).toContain(words)
    if (process.env.SHOW) console.log(wrong.join('\n'))
  })

  test('with the way to it in the file', () => {
    const house = exampleHouse()
    const parts = [part([sink]), part([sink, box([0.5, 0.4, 0.2], [0, 0, 3])])]
    house.objects = [{ id: 'made', type: 'custom', floor: house.floors[0]!.id, position: [2, 2], rotation: 0, parts }]
    expect(checkHouse(house)).toMatchObject([
      { id: 'made', severity: 'error', path: ['objects', 0, 'parts', 1, 'cut', 1, 'at'], field: 'at' },
    ])
  })
})

describe('everything that handles parts takes the cuts along', () => {
  const sink = part([round([0.2, 0.3, 0.2], [0.35, 0.1, 0.8], { rotate: 20 })], { at: [0.1, 0, 0], name: 'top' })
  const shapes = (parts: Part[]) =>
    parts
      .flatMap((one) => {
        const sides = (axis: string) => (one.mirror?.includes(axis) ? [1, -1] : [1])
        return sides('x').flatMap((mx) => sides('y').map((my) => drawn(one, mx, my)))
      })
      .map((geometry) => {
        geometry.computeBoundingBox()
        const position = geometry.getAttribute('position')
        const low = new THREE.Vector3()
        let count = 0
        for (let i = 0; i < position.count; i += 3) {
          const [a, b, c] = [i, i + 1, i + 2].map((n) => new THREE.Vector3().fromBufferAttribute(position, n))
          // The floor of the hole
          if ([a, b, c].some((p) => Math.abs(p!.y - 0.8) > 1e-4)) continue
          const size = b!.clone().sub(a!).cross(c!.clone().sub(a!)).length() / 2
          low.addScaledVector(a!.add(b!).add(c!), size / 3)
          count += size
        }
        return low.divideScalar(count).toArray().map((v) => v.toFixed(3)).join() // prettier-ignore
      })
      .sort()

  test('mirrored, put on another piece, and turned there', () => {
    for (const mirror of ['x', 'y', 'xy'] as const) {
      const as: Part = { ...sink, mirror }
      const alone = onto([as], { id: 'x', at: [0, 0, 0], turn: 0 })
      expect(alone.every((one) => !('mirror' in one))).toBe(true)
      expect(shapes(alone)).toEqual(shapes([as]))
      const twice = onto(onto([as], { id: 'x', at: [1, 2, 0], turn: 180 }), { id: 'y', at: [1, 2, 0], turn: 180 })
      expect(shapes(twice)).toEqual(shapes([as]))
      expect(wrongIn(...alone)).toEqual([])
    }
  })

  const words = `const cut = [{ shape: 'box', size: [0.5, 0.4, 0.2], at: [0, 0, 0.75] }, { shape: 'cylinder', size: [0.1, 0.1, 2] }]`

  test('programs of the workshop, move(), and the file made of them', async () => {
    const steps = [
      `${words}\npart('top', { shape: 'box', size: [1, 0.6, 0.9], surface: 'wood', cut })`,
      `move('top', [0.2, 0, 0.1])\npart('copy', { ...parts()[0], mirror: 'x' })`,
    ]
    const { draft, stopped } = await rebuild({ steps, values: {} }, undefined)
    expect(stopped).toEqual([])
    const [top, copy] = draft.parts
    expect(top).toMatchObject({ at: [0.2, 0, 0.1], cut: [{ at: [0.2, 0, 0.85] }, { at: [0.2, 0, 0.1] }] })
    expect(copy!.cut).toEqual(top!.cut!)
    expect(left(top!)).toBeCloseTo(left(part([box([0.5, 0.4, 0.2], [0, 0, 0.75]), round([0.1, 0.1, 2])])), 6)
    const recipe = { steps, controls: [], values: {} }
    const file = await propText({ type: 'custom', parts: draft.parts, recipe })
    expect(file).not.toHaveProperty('fixed')
    expect((await checkProp(file.text!)).parts).toEqual(draft.parts)
    // Another place for the part alone leaves its cuts behind.
    const wrong = await rebuild({ steps: [steps[0]!, `part('top', { at: [2, 0, 0] })`], values: {} }, undefined)
    expect(wrong.stopped).toEqual([1])
  })

  test('files of pieces, with the line of what is wrong', async () => {
    const file = (cut: string) => `${words}
export default () => ({ parts: [
  part('top', { shape: 'box', size: [1, 0.6, 0.9], surface: 'wood', cut: ${cut} }),
] })`
    const fine = await checkProp(file('cut'))
    expect(fine.problems).toEqual([])
    expect(fine.parts![0]!.cut).toHaveLength(2)
    const [wrong] = (await checkProp(file(`[{ ...cut[0], at: [0, 0, 1] }]`))).problems
    expect(wrong).toMatchObject({ line: 3 })
    expect(wrong!.message).toContain('part "top", cut 1: takes nothing away: it is 0.1 m above the part')
  })

  test('the examples of the guide', () => {
    const lists = [...CUTS_GUIDE.matchAll(/^\[[^]*?\]$/gm)].map(([text]) => (0, eval)(text) as Part[])
    expect(lists.map((parts) => parts.length)).toEqual([3, 6])
    for (const parts of lists) expect(wrongIn(...parts)).toEqual([])
    const shown = [/(\{shape: "box".*?\}\]\}) is a worktop/, /(\{shape: "sphere".*?\}\]\}) is a bowl/].map((words) => ({
      surface: 'marble',
      ...((0, eval)(`(${words.exec(CUTS_GUIDE)![1]})`) as Part),
    }))
    const [worktop, bowl] = shown.map(left)
    expect(worktop).toBeCloseTo((1.2 * 0.6 - 0.5 * 0.4) * 0.04 - (Math.PI / 6) * 0.3 * 0.3 * 0.03, 3)
    expect(bowl).toBeGreaterThan(0.005)
    expect(partBoxes(shown[1]!)[0]!.max[2]).toBe(0.3)
  })
})

describe('repeat and mirror on a cut', () => {
  test('row of repeated holes and mirrored cutouts remove the expected volume', () => {
    const row = part([box([0.1, 0.2, 1.2], [-0.3, 0, -0.1], { repeat: { count: 4, step: [0.2, 0, 0] } })])
    expect(wrongIn(row)).toEqual([])
    expect(left(row)).toBeCloseTo(WHOLE - 4 * 0.1 * 0.2 * 0.9, 4)

    const four = part([box([0.1, 0.1, 1.2], [0.25, 0.15, -0.1], { mirror: 'xy' })])
    expect(wrongIn(four)).toEqual([])
    expect(left(four)).toBeCloseTo(WHOLE - 4 * 0.1 * 0.1 * 0.9, 4)

    const both = part([
      box([0.08, 0.08, 1.2], [0.15, 0.15, -0.1], { repeat: { count: 2, step: [0.2, 0, 0] }, mirror: 'y' }),
    ])
    expect(wrongIn(both)).toEqual([])
    expect(left(both)).toBeCloseTo(WHOLE - 4 * 0.08 * 0.08 * 0.9, 4)
  })

  test('moving, turning and putting a part with repeated or mirrored cuts preserves the carved volume', () => {
    const board = part([
      box([0.1, 0.1, 1.2], [0.25, 0.15, -0.1], { mirror: 'x' }),
      box([0.08, 0.08, 1.2], [-0.2, -0.15, -0.1], { repeat: { count: 3, step: [0.2, 0, 0] } }),
    ])
    const expected = WHOLE - (2 * 0.1 * 0.1 + 3 * 0.08 * 0.08) * 0.9
    expect(left(board)).toBeCloseTo(expected, 4)

    const moved = movedTo(board, [0.5, 0, 0.2])
    expect(wrongIn(moved)).toEqual([])
    expect(left(moved)).toBeCloseTo(expected, 4)

    const [turned] = turnedAbout(board, { about: [0, 0, 0], rotate: [0, 0, 35] })!
    expect(wrongIn(turned!)).toEqual([])
    expect(left(turned!)).toBeCloseTo(expected, 4)

    const [placed] = onto([board], { id: 'shelf', at: [1, 2, 0.5], turn: 90 })
    expect(wrongIn(placed!)).toEqual([])
    expect(left(placed!)).toBeCloseTo(expected, 4)
  })

  test('validates keep, count limit, repeat fields, and missed copies', () => {
    expect(wrongIn(part([box([0.2, 0.2, 1.2], [0.2, 0, -0.1], { keep: true, mirror: 'x' })]))[0]).toContain(
      'keep: true cannot be combined with repeat or mirror',
    )
    expect(
      wrongIn(
        part([box([0.01, 0.01, 1.2], [-0.4, 0, -0.1], { repeat: { count: 31, step: [0.02, 0, 0] }, mirror: 'x' })]),
      )[0],
    ).toContain('62 cuts together, at most 60')
    expect(wrongIn(part([box([0.1, 0.1, 1.2], [0, 0, -0.1], { repeat: { step: [0.1, 0, 0] } })]))[0]).toContain(
      'repeat needs count',
    )
    // Copy 3 lands outside the 1 m wide board (x = -0.5 to 0.5).
    expect(
      wrongIn(part([box([0.1, 0.1, 1.2], [0, 0, -0.1], { repeat: { count: 3, step: [0.4, 0, 0] } })]))[0],
    ).toContain('cut 1: takes nothing away')
  })

  test('sections of a cut go upwards, as those of a part do', () => {
    const cut = (...sections: number[][]) => wrongIn(part([{ shape: 'body', sections, at: [0, 0, 0.2] }]))
    expect(cut([0, 0.4, 0.4], [0.4, 0.3, 0.3])).toEqual([])
    const wrong = cut([0, 0.4, 0.4], [0.4, 0.3, 0.3], [0.2, 0.2, 0.2])
    expect(wrong).toHaveLength(1)
    expect(wrong[0]).toContain('cut 1: sections must go upwards')
    // A list with a hole in it is a mistake in the field, no exception.
    const holed: number[][] = []
    holed[1] = [1, 1, 1]
    const { objects } = testHouse('en')
    const object = { ...objects[0]!, id: 'x', type: 'custom', parts: [part([{ shape: 'body', sections: holed }])] }
    expect(validateHouse({ ...testHouse('en'), objects: [object] } as House).join()).toContain(
      'at least 2 cross-sections',
    )
  })
})
