/** Buildings as large as a stadium: what a part may be, what is said about it, and what one sees of it. */
import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { layersOf } from '../src/build/ground'
import { MaterialLibrary } from '../src/build/materials'
import { poseOf } from '../src/build/poses'
import { buildStructure } from '../src/build/structure'
import { blankHouse } from '../src/house/blank'
import { checkHouse } from '../src/house/check'
import { applyOps } from '../src/house/edit'
import { expanseOf, largeThings, radiusOf } from '../src/house/expanse'
import { LONGEST_PART } from '../src/house/shapes'
import type { House, HouseObject, Part, Zone } from '../src/house/schema'
import { validateHouse } from '../src/house/validate'
import { testHouse } from './house'

const base = blankHouse('Stadium', { floor: 'Ground floor', room: 'Office' })
const box = (length: number, high = 10): Part => ({
  shape: 'box',
  surface: 'concrete',
  size: [length, 16, high],
  at: [0, 0, 0],
})
const thing = (id: string, parts: Part[], more: Partial<HouseObject> = {}): HouseObject =>
  ({ id, type: 'custom', position: [60, 60], rotation: 0, parts, ...more }) as HouseObject
const withThings = (...objects: HouseObject[]): House => ({ ...base, objects })

describe('parts', () => {
  const long: Record<string, Part> = {
    box: box(200),
    tube: { shape: 'tube', surface: 'concrete', path: [[-60, 0, 14], [0, 0, 20], [60, 0, 14]], thick: 0.4 }, // prettier-ignore
    'a stand by its side': { shape: 'outline', surface: 'concrete', outline: [[-8, 0], [8, 0], [8, 10]], thick: 120 }, // prettier-ignore
    body: { shape: 'body', surface: 'concrete', sections: [[0, 90, 60], [12, 110, 80]] }, // prettier-ignore
    'far from the middle': { shape: 'box', surface: 'concrete', size: [1, 1, 18], at: [-120, 0, 0] },
    'one with a cut': { ...box(120), cut: [{ shape: 'box', size: [100, 8, 6], at: [0, 0, 5] }] },
  }
  for (const [name, part] of Object.entries(long))
    test(`${name} may be as long as a stadium`, () => {
      expect(validateHouse(withThings(thing('long', [part])))).toEqual([])
    })
  test('but not without an end', () => {
    expect(LONGEST_PART).toBe(400)
    expect(validateHouse(withThings(thing('long', [box(401)]))).join()).toContain('from 0.001 to 400 (metres)')
  })
})

describe('the hint that sizes are in metres', () => {
  const add = (house: House, object: object) => applyOps(house, [{ op: 'add', to: 'objects', item: object }])
  const hints = ({ warnings }: { warnings: string[] }) => warnings.filter((text) => text.includes('in metres'))
  test('once, when a thing gets so long', () => {
    const added = add(base, thing('stand', [box(80)]))
    expect(hints(added)).toEqual(['stand is 80 m long: sizes are in metres'])
    const set = (house: House, item: object) => applyOps(house, [{ op: 'set', id: 'stand', item }])
    expect(hints(set(added.house, { position: [70, 60] }))).toEqual([])
    expect(hints(set(added.house, { parts: [box(90)] }))).toEqual([])
    const short = set(added.house, { parts: [box(40)] })
    expect(hints(short)).toEqual([])
    expect(hints(set(short.house, { size: [40, 16, 60], name: 'Stand' }))).toEqual([
      'Stand (stand) is 60 m high: sizes are in metres',
    ])
    // Nothing is wrong with a house that has it.
    expect(checkHouse(added.house).filter(({ message }) => message.includes('in metres'))).toEqual([])
  })
  test('not of something short that is far from the middle of its thing', () => {
    expect(
      hints(add(base, thing('mast', [{ shape: 'box', surface: 'concrete', size: [1, 1, 18], at: [-40, 0, 0] }]))),
    ).toEqual([])
  })
})

describe('what one sees', () => {
  const stands = ['south', 'north'].map((id, i) => thing(id, [box(120)], { position: [80, i * 120] }))
  test('of an ordinary house nothing is different', () => {
    const house = testHouse('en')
    expect(expanseOf(house)).toEqual({ rect: house.scene.plot, top: 0 })
    expect(largeThings(house)).toBeUndefined()
  })
  test('light and haze go by what is large, too', () => {
    const { rect, top } = expanseOf(withThings(...stands))
    expect(rect).toEqual([-8, -8, 140, 128])
    expect(top).toBe(10)
    const pitch = { id: 'pitch', name: 'Pitch', surface: 'grass', outline: [[20, 20], [125, 20], [125, 88], [20, 88]] } // prettier-ignore
    const scene = { ...base.scene, zones: [pitch] } as House['scene']
    expect(expanseOf({ ...base, scene }).rect).toEqual([-8, -8, 125, 88])
  })
  test('the picture of the house has all of them in it', () => {
    const house = withThings(...stands)
    const { position, target } = poseOf(house, { view: 'outside' }, 4 / 3, () => null)
    const camera = new THREE.PerspectiveCamera(38, 4 / 3, 0.1, 2000)
    camera.position.copy(position)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    for (const [x, y] of [
      [20, -8],
      [140, -8],
      [20, 128],
      [140, 128],
    ] as const)
      // prettier-ignore
      for (const z of [0, 10]) {
        const at = new THREE.Vector3(x, z, -y).project(camera)
        expect(Math.max(Math.abs(at.x), Math.abs(at.y))).toBeLessThan(1)
      }
  })
  test('the ground goes on until the haze hides it', () => {
    const lib = new MaterialLibrary()
    const wide = (house: House) => {
      const ground = buildStructure(house, 'outside', lib).children.find((node) => node.userData.kind === 'ground')!
      return new THREE.Box3().setFromObject(ground).getSize(new THREE.Vector3()).x
    }
    const { plot } = base.scene
    expect(wide(base)).toBe(plot[2] - plot[0] + 180)
    const house = withThings(...stands)
    expect(wide(house)).toBeGreaterThan(9 * radiusOf(expanseOf(house)))
  })
})

describe('areas on the ground that lie on each other', () => {
  const area = (id: string, [w, s, e, n]: [number, number, number, number], elevation?: number): Zone => ({
    id,
    name: id,
    surface: '#808080',
    outline: [[w, s], [e, s], [e, n], [w, n]], // prettier-ignore
    ...(elevation !== undefined && { elevation }),
  })
  test('the later one is on top, also with a height of its own, and all stay flat', () => {
    const zones = [area('track', [0, 0, 100, 60]), area('pitch', [10, 10, 90, 50], 0), area('line', [49, 10, 51, 50])]
    const { heights, over, ground } = layersOf(zones)
    expect(heights.map((z) => Math.round(z * 1000))).toEqual([12, 16, 20])
    expect(over).toEqual([2, 1, 0])
    expect(ground).toBe(3)
  })
  test('none is as high as another one on it, however many there are', () => {
    const whole = [0, 0, 10, 10] as [number, number, number, number]
    const pile = (...own: (number | undefined)[]) => layersOf(own.map((z, i) => area(`a${i}`, whole, z)))
    for (const { heights, over } of [
      pile(0.019, 0, 0.023),
      pile(...Array.from({ length: 7 }, () => undefined), 0.032),
      pile(...Array.from({ length: 7 }, () => undefined), 0.033),
    ]) {
      expect(heights).toEqual(heights.toSorted((a, b) => a - b))
      expect(new Set(heights.map((z) => z.toFixed(4))).size).toBe(heights.length)
      expect(over).toEqual(over.map((_, i) => over.length - 1 - i))
    }
    // One that was meant to be higher, and is reached: they have different places in depth all the same.
    const { over } = pile(0.032, undefined, undefined, undefined, undefined, undefined, undefined)
    expect(new Set(over).size).toBe(over.length)
  })
  test('those beside each other are as high as one', () => {
    const { heights, ground } = layersOf(
      Array.from({ length: 30 }, (_, i) => area(`bed-${i}`, [i * 2, 0, i * 2 + 1, 1])),
    )
    expect(new Set(heights)).toEqual(new Set([0.012]))
    expect(ground).toBe(1)
  })
  test('the pieces of a round way lie beside each other, though their boxes overlap', () => {
    const at = (r: number, i: number): [number, number] => {
      const turn = (i / 36) * 2 * Math.PI
      return [r * Math.cos(turn), r * Math.sin(turn)].map((n) => Math.round(n * 100) / 100) as [number, number]
    }
    const ring = Array.from({ length: 36 }, (_, i) => ({
      ...area(`drive-${i}`, [0, 0, 1, 1]),
      outline: [at(7, i), at(12, i), at(12, i + 1), at(7, i + 1)],
    }))
    const { heights, over, ground } = layersOf(ring)
    expect([new Set(heights), new Set(over), ground]).toEqual([new Set([0.012]), new Set([0]), 1])
    // One across it lies on it.
    const crossed = layersOf([...ring, area('walk', [-1, -20, 1, 0])])
    expect(crossed.over.filter(Boolean).length).toBeGreaterThan(0)
    expect(crossed.over.at(-1)).toBe(0)
  })
  test('a terrace stays above a path that comes later', () => {
    const zones = [area('terrace', [0, 0, 10, 10], 0.6), area('path', [5, 5, 20, 6]), area('step', [0, 0, 2, 2], 0.3)]
    const { heights, over } = layersOf(zones)
    expect(heights).toEqual([0.6, 0.012, 0.3])
    // Far enough apart to need nothing.
    expect(over[0]).toBe(0)
    expect(over[1]).toBeGreaterThanOrEqual(over[0]!)
    // One storey of areas on a raised one doesn't bring what is below it to the front.
    const pile = [area('ground', [0, 0, 10, 10]), area('deck', [0, 0, 10, 10], 1), area('rug', [1, 1, 5, 5], 1)]
    const piled = layersOf(pile)
    expect(piled.over).toEqual([1, 1, 0])
    expect(piled.ground).toBe(2)
  })
  test('they are put behind each other in depth, and share everything else', () => {
    const lib = new MaterialLibrary(testHouse('en'))
    const [plain, once, twice] = [0, 1, 2].map((layers) => lib.under('brick:#aa5533', layers))
    expect(plain).toBe(lib.get('brick:#aa5533'))
    expect(plain!.polygonOffset).toBe(false)
    expect(once!.polygonOffset && twice!.polygonOffset).toBe(true)
    expect(twice!.polygonOffsetUnits).toBeGreaterThan(once!.polygonOffsetUnits)
    expect((once as THREE.MeshStandardMaterial).map).toBe((plain as THREE.MeshStandardMaterial).map)
    expect(once!.name).toBe('brick:#aa5533')
    expect(lib.under('brick:#aa5533', 1)).toBe(once!)
    // Not so far that a foundation shows through the lawn.
    expect(lib.under('brick:#aa5533', 40)).toBe(lib.under('brick:#aa5533', 6))
  })
})
