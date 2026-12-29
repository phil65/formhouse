import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { rebuild } from '../src/agent/carpentry'
import { CUTS_GUIDE } from '../src/agent/parts'
import { cutGeometry } from '../src/build/cuts'
import { MaterialLibrary } from '../src/build/materials'
import { buildObject } from '../src/build/objects'
import { partGeometry } from '../src/build/shapes'
import { exampleHouse } from '../src/example'
import { partBoxes } from '../src/house/catalog'
import { checkHouse } from '../src/house/check'
import type { Cut, HouseObject, P2, P3, Part } from '../src/house/schema'
import { validateObject } from '../src/house/validate'
import { checkProp } from '../src/props/fill'
import { onto } from '../src/props/onto'
import { propText } from '../src/props/text'

const box = (size: P3, at: P3 = [0, 0, 0], more: Partial<Cut> = {}): Cut => ({ shape: 'box', size, at, ...more })
const round = (size: P3, at: P3 = [0, 0, 0], more: Partial<Cut> = {}): Cut => ({ shape: 'cylinder', size, at, ...more })
const part = (cut: Cut[], more: Partial<Part> = {}): Part => ({
  shape: 'box',
  size: [1, 0.6, 0.9],
  surface: 'wood',
  cut,
  ...more,
})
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
    if (flat.dot(new THREE.Vector3().fromBufferAttribute(normal, i)) < 0) turned++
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
  const { volume, isClosed, turned } = measure(cutGeometry(one, 1, 1)!)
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
      const { volume, isClosed, turned } = measure(cutGeometry(there!, mx, my)!)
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

  test('it reaches as far as the whole box, and is cheap', () => {
    const sink = part([box([0.5, 0.4, 0.2], [0, 0, 0.75])], { at: [0.2, 0.1, 0.3], rotate: 0 })
    const geometry = cutGeometry(sink, 1, 1)!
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
    const triangles = (y: number) => measure(cutGeometry(part([box([0.5, 0.2, 0.4], [0, y, 0.3])]), 1, 1)!).triangles
    expect(triangles(-0.2 + 1e-4)).toBe(triangles(-0.2))
    expect(triangles(-0.2 + 3e-4)).not.toBe(triangles(-0.2))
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

describe('what can not be done exactly is refused, with what to write instead', () => {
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
    ['askew', part([round([0.1, 0.1, 2], [0, 0, 0], { rotate: [20, 0, 0] })]), 'goes askew through the part'],
    [
      'a turned part',
      part([{ ...round([0.1, 0.1, 2]), rotate: [90, 0, 0] }], { rotate: 30 }),
      'Give it rotate 30 as the part has',
    ],
    [
      'two ways',
      part([sink, round([0.1, 0.1, 1]), round([0.1, 0.1, 2], [0, 1, 0.3], { rotate: [90, 0, 0] })]),
      'cut 3: goes another way through the part than cut 2',
    ],
    ['round', part([sink], { round: 0.01 }), 'sharp edges: leave out round'],
    ['narrow above', part([sink], { top: 0.8 }), 'leave out top'],
    ['a cylinder', part([sink], { shape: 'cylinder' }), 'cut is only for shape "box"'],
    ['no size', part([{ shape: 'box' }]), 'cut 1: shape "box" needs size'],
    ['no thickness', part([{ shape: 'outline', outline: [[0, 0], [1, 0], [0, 1]] }]), 'needs thick'], // prettier-ignore
    ['no area', part([{ shape: 'outline', thick: 1, outline: [[0, 0], [1, 0], [0.5, 0]] }]), 'its outline has no area'], // prettier-ignore
    ['a ball', part([{ ...sink, shape: 'sphere' } as unknown as Cut]), 'set a hollow "body" into it'],
    ['colored', part([{ ...sink, surface: 'red' } as Cut]), 'unknown field "surface"'],
    ['cut itself', part([{ ...sink, cut: [sink] } as Cut]), 'unknown field "cut"'],
    ['rounded', part([{ ...sink, round: 0.02 } as Cut]), 'unknown field "round"'],
    ['too many', part(Array.from({ length: 25 }, () => sink)), 'at most 24'],
    [
      'too fine',
      part(
        Array.from({ length: 5 }, () => ({
          shape: 'outline' as const,
          flat: true,
          smooth: true,
          thick: 2,
          outline: Array.from({ length: 30 }, (_, i): P2 => [Math.cos(i / 5) / 5, Math.sin(i / 5) / 5]),
        })),
      ),
      'corners together, at most 600',
    ],
  ]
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
        return sides('x').flatMap((mx) => sides('y').map((my) => cutGeometry(one, mx, my)!))
      })
      .map((geometry) => {
        geometry.computeBoundingBox()
        const position = geometry.getAttribute('position')
        const low = new THREE.Vector3()
        let count = 0
        for (let i = 0; i < position.count; i++) {
          // The floor of the hole
          if (Math.abs(position.getY(i) - 0.8) > 1e-4) continue
          low.add(new THREE.Vector3().fromBufferAttribute(position, i))
          count++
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
    const [, worktop] = /(\{shape: "box".*?\}\]\}) has a hole/.exec(CUTS_GUIDE)!
    const one = (0, eval)(`(${worktop})`) as Part
    expect(left(one)).toBeCloseTo((1.2 * 0.6 - 0.5 * 0.4) * 0.04, 6)
  })
})
