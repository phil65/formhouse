/** Buildings as large as a stadium: what a part may be, what is said about it, and what one sees of it. */
import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { MaterialLibrary } from '../src/build/materials'
import { poseOf } from '../src/build/poses'
import { buildStructure } from '../src/build/structure'
import { blankHouse } from '../src/house/blank'
import { checkHouse } from '../src/house/check'
import { applyOps } from '../src/house/edit'
import { expanseOf, largeThings, radiusOf } from '../src/house/expanse'
import { LONGEST_PART } from '../src/house/shapes'
import type { House, HouseObject, Part } from '../src/house/schema'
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
