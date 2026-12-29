/** What opens on a thing: how it is written, built, tapped, moved along and stretched. */
import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import example from './house.json'
import { rebuild } from '../src/agent/carpentry'
import { JOINTS_GUIDE } from '../src/agent/joints'
import { MaterialLibrary } from '../src/build/materials'
import { leafOf, leavesIn } from '../src/build/moving'
import { buildObject } from '../src/build/objects'
import { applyOps } from '../src/house/edit'
import { jointsOf } from '../src/house/joints'
import { placementFaults } from '../src/house/place'
import type { House, HouseObject, Joint, P3, Part } from '../src/house/schema'
import { switched, switchOps } from '../src/house/switch'
import { validateHouse } from '../src/house/validate'
import { onto } from '../src/props/onto'
import { propText } from '../src/props/text'
import { checkProp } from '../src/props/fill'

const lib = new MaterialLibrary()
const house = example as unknown as House
const LEFT: Joint = { name: 'left door', at: [-0.5, -0.3, 0], turn: -90 }
const box = (name: string, size: P3, at: P3, joint?: Joint): Part => ({
  name,
  shape: 'box',
  size,
  at,
  surface: 'wood',
  ...(joint && { joint }),
})
/** Doors, a drawer and a lid, on a body one metre wide, 0.56 deep and 2 high. */
const PARTS: Part[] = [
  box('body', [1, 0.56, 1.98], [0, 0.02, 0]),
  box('left panel', [0.5, 0.04, 1.6], [-0.25, -0.28, 0.38], LEFT),
  box('left knob', [0.03, 0.03, 0.03], [-0.05, -0.31, 1], LEFT),
  box('right panel', [0.5, 0.04, 1.6], [0.25, -0.28, 0.38], { name: 'right door', at: [0.5, -0.3, 0], turn: 90 }),
  box('drawer', [0.9, 0.04, 0.3], [0, -0.28, 0.05], { name: 'drawer', by: [0, -0.4, 0] }),
  box('lid', [1, 0.6, 0.02], [0, 0, 1.98], { name: 'lid', at: [0, 0.3, 1.98], axis: 'x', turn: -80 }),
]
const wardrobe = (more: Partial<HouseObject> = {}): HouseObject => ({
  id: 'wardrobe',
  type: 'custom',
  position: [0, 0],
  rotation: 0,
  parts: PARTS,
  ...more,
})
const withThing = (object: HouseObject): House => ({ ...house, objects: [object] })
const built = (object: HouseObject, shut = false) => buildObject(object, lib, house.scene, { shut })
const boxOf = (object: THREE.Object3D) => {
  object.updateWorldMatrix(true, true)
  return new THREE.Box3().setFromObject(object, true)
}
const sizeOf = (object: THREE.Object3D) => boxOf(object).getSize(new THREE.Vector3()).toArray()
/** Nothing in it is stretched or askew. */
const isSquare = (object: THREE.Object3D) =>
  object.traverse((node) => {
    const columns = [0, 1, 2].map((i) => new THREE.Vector3().setFromMatrixColumn(node.matrixWorld, i))
    expect(columns.map((one) => one.length()).every((n) => Math.abs(n - 1) < 1e-6)).toBe(true)
    expect(Math.abs(columns[0]!.dot(columns[1]!)) + Math.abs(columns[0]!.dot(columns[2]!))).toBeLessThan(1e-6)
  })
const near = (got: number[], wanted: number[]) => {
  for (const [i, value] of wanted.entries()) expect(got[i]).toBeCloseTo(value, 2)
}

describe('how it is written', () => {
  const faults = (joint: object, more: Partial<Part> = {}) =>
    validateHouse(withThing(wardrobe({ parts: [{ ...PARTS[0]!, joint: joint as Joint, ...more }] })))

  test('a hinge or a slide', () => {
    expect(validateHouse(withThing(wardrobe()))).toEqual([])
    expect(validateHouse(withThing(wardrobe({ open: true })))).toEqual([])
    expect(validateHouse(withThing(wardrobe({ open: ['drawer'] })))).toEqual([])
  })

  test('what is wrong is said, and what to write instead', () => {
    expect(faults({ name: 'door' })[0]).toContain('needs at and turn when it is a hinge, or by when it slides')
    expect(faults({ name: 'door', at: [0, 0, 0], turn: 0 })[0]).toContain("doesn't move")
    expect(faults({ name: 'door', by: [0, 0, 0] })[0]).toContain("doesn't move")
    expect(faults({ name: 'door', by: [0, -1, 0], turn: 90 })[0]).toContain('leave out at, axis and turn')
    expect(faults(LEFT, { mirror: 'x' })[0]).toContain('mirror')
    expect(faults({ ...LEFT, turn: 400 })).toHaveLength(1)
    expect(faults({ ...LEFT, hinge: 'left' })).toHaveLength(1)
  })

  test('the parts of one door have the same joint', () => {
    const parts = [PARTS[1]!, { ...PARTS[2]!, joint: { ...LEFT, turn: 90 } }]
    expect(validateHouse(withThing(wardrobe({ parts })))[0]).toContain('left door')
    // The usual axis may be said.
    const same = [PARTS[1]!, { ...PARTS[2]!, joint: { ...LEFT, axis: 'z' as const } }]
    expect(validateHouse(withThing(wardrobe({ parts: same })))).toEqual([])
  })

  test('open for what is not there is only a warning', () => {
    const said = (object: HouseObject) =>
      placementFaults(withThing(object), [object.id])
        .filter(({ kind }) => kind === 'piece')
        .map(({ message }) => message)
    expect(said(wardrobe({ open: ['left door', 'drawer'] }))).toEqual([])
    expect(said(wardrobe({ open: ['left'] }))[0]).toContain('"left", but what opens on it is "left door", "right door"')
    expect(said(wardrobe({ parts: [PARTS[0]!], open: true }))[0]).toContain('nothing on it opens')
    expect(said(wardrobe({ parts: [PARTS[0]!], open: false }))).toEqual([])
  })

  test('the example in the guide is a piece, and its door opens to the front', () => {
    const text = JOINTS_GUIDE.slice(JOINTS_GUIDE.lastIndexOf('\n[{') + 1)
    const parts = new Function(`return ${text}`)() as Part[]
    const piece = wardrobe({ parts, lift: 1.4 })
    expect(validateHouse(withThing(piece))).toEqual([])
    expect(boxOf(built({ ...piece, open: true })).max.z).toBeCloseTo(0.6, 1)
  })
})

describe('built', () => {
  test('one group for each door, with its name; shut it looks as without joints', () => {
    const group = built(wardrobe())
    expect(leavesIn(group).map(({ name, kind }) => [name, kind])).toEqual([
      ['left door', 'turns'],
      ['right door', 'turns'],
      ['drawer', 'slides'],
      ['lid', 'turns'],
    ])
    const without = built(wardrobe({ parts: PARTS.map(({ joint: _, ...part }) => part) }))
    expect(leavesIn(without)).toEqual([])
    near(sizeOf(group), sizeOf(without))
    expect(group.userData).toEqual({ id: 'wardrobe', kind: 'object' })
  })

  test('opens to where it says: doors and the drawer to the front, the lid up', () => {
    const group = built(wardrobe())
    const leaf = (name: string) => leafOf(group, 'wardrobe', name)!
    leaf('left door').open(1)
    const left = boxOf(leaf('left door').object)
    near([left.min.x, left.max.z, left.max.x], [-0.5 - 0.02, 0.8, -0.46])
    leaf('right door').open(1)
    near([boxOf(leaf('right door').object).max.z], [0.8])
    leaf('drawer').open(0.5)
    near([boxOf(leaf('drawer').object).max.z], [0.5])
    leaf('lid').open(1)
    const lid = boxOf(leaf('lid').object)
    expect(lid.max.y).toBeGreaterThan(2.5)
    expect(lid.min.y).toBeGreaterThan(1.9)
    leaf('lid').open(0)
    near([boxOf(leaf('lid').object).max.y], [2])
  })

  test('as the house says: all, or those with these names', () => {
    const deep = (open?: HouseObject['open']) => boxOf(built(wardrobe({ open }))).max.z
    near([deep(), deep(false), deep(true), deep(['drawer']), deep(['left door'])], [0.325, 0.325, 0.8, 0.7, 0.8])
  })

  test('stretched it is still at right angles when it is open', () => {
    const group = built(wardrobe({ size: [2, 0.6, 1], open: true }))
    const { object } = leafOf(group, 'wardrobe', 'left door')!
    // Twice as wide and half as high: the panel is a metre wide, open it is a metre deep, and as thick as before.
    near(sizeOf(object).slice(0, 2), [0.06, 0.8])
    near([boxOf(object).max.z], [1 + (0.3 * 0.6) / 0.65])
    group.updateWorldMatrix(true, true)
    isSquare(object)
  })

  test('a window cut into a door opens with it, stretched or not', () => {
    const cut: Part['cut'] = [{ shape: 'box', size: [0.2, 1, 0.5], at: [-0.25, -0.28, 1] }]
    const parts = PARTS.map((part) => (part.name === 'left panel' ? { ...part, cut } : part))
    const without = parts.filter(({ name }) => name !== 'left panel')
    for (const [wide, deep, high] of [
      [1, 1, 1],
      [2, 0.6 / 0.65, 0.5],
    ] as const) {
      // prettier-ignore
      const size: P3 = [wide, 0.65 * deep, 2 * high]
      const group = built(wardrobe({ parts, size }))
      const { object, open } = leafOf(group, 'wardrobe', 'left door')!
      // Nothing of it stays behind on the body.
      const still = (root: THREE.Object3D) => {
        const names = new Set(leavesIn(root).map((leaf) => leaf.object))
        const boxes = root.children.filter((child) => !names.has(child)).map(boxOf)
        return boxes.reduce((all, one) => all.union(one), new THREE.Box3())
      }
      expect(still(group)).toEqual(still(built(wardrobe({ parts: [...without, PARTS[1]!], size }))))
      open(1)
      // It stands out to the front now, and is looked through from the side: so far from its hinge, so high.
      const isHit = (far: number, up: number) => {
        const from = new THREE.Vector3(-4, up * high, 0.3 * deep + far * wide)
        return new THREE.Raycaster(from, new THREE.Vector3(1, 0, 0)).intersectObject(object, true).length > 0
      }
      object.updateWorldMatrix(true, true)
      expect([isHit(0.25, 1.2), isHit(0.17, 1.05), isHit(0.33, 1.45)]).toEqual([false, false, false])
      expect([isHit(0.12, 1.2), isHit(0.38, 1.2), isHit(0.25, 0.9), isHit(0.25, 1.6)]).toEqual([true, true, true, true])
      isSquare(object)
    }
  })

  test('a dresser with too many drawers is in one piece, and those of a shallow one come to the front', () => {
    const dresser = (size: P3) =>
      ({ id: 'dresser', type: 'dresser', floor: '', position: [0, 0], rotation: 0, size, open: true }) as HouseObject
    expect(jointsOf(dresser([5, 0.5, 2]))).toEqual([])
    expect(leavesIn(buildObject(dresser([5, 0.5, 2]), lib, house.scene))).toEqual([])
    for (const deep of [0.08, 0.1, 0.5]) {
      for (const { by } of jointsOf(dresser([0.8, deep, 0.8]))) expect(by![1]).toBeLessThan(-0.01)
    }
  })

  test('shut on request it is in one piece', () => {
    const [all, shut] = [built(wardrobe({ open: true })), built(wardrobe({ open: true }), true)]
    const meshes = (root: THREE.Object3D) => {
      let count = 0
      root.traverse((node) => (count += Number(node instanceof THREE.Mesh)))
      return count
    }
    expect([meshes(all), meshes(shut)]).toEqual([5, 1])
    expect(leavesIn(shut)).toEqual([])
    near([boxOf(shut).max.z], [0.325])
  })
})

describe('in the house', () => {
  test('a tap opens all of it, and the next one shuts it', () => {
    const shut = withThing(wardrobe())
    expect(switched(shut, 'wardrobe')).toEqual({ kind: 'door', on: false })
    const open = applyOps(shut, switchOps(shut, 'wardrobe')).house
    expect(open.objects[0]!.open).toBe(true)
    expect(switchOps(open, 'wardrobe')).toEqual([{ op: 'set', id: 'wardrobe', item: { open: false } }])
    expect(switchOps(withThing(wardrobe({ open: ['drawer'] })), 'wardrobe')).toMatchObject([{ item: { open: false } }])
    expect(switched(withThing(wardrobe({ parts: [PARTS[0]!] })), 'wardrobe')).toBeUndefined()
    // A name from before it was made anew: nothing stands open.
    expect(switchOps(withThing(wardrobe({ open: ['attic'] })), 'wardrobe')).toMatchObject([{ item: { open: true } }])
  })

  test('a lamp with a door is a lamp', () => {
    const parts: Part[] = [...PARTS, { ...box('lamp', [0.1, 0.1, 0.1], [0, 0, 2]), glow: true }]
    expect(switched(withThing(wardrobe({ parts })), 'wardrobe')).toMatchObject({ kind: 'lamp' })
  })

  test('another type has other doors', () => {
    const now = applyOps(withThing(wardrobe({ open: ['drawer'] })), [
      { op: 'set', id: 'wardrobe', item: { type: 'chair' } },
    ]).house.objects[0]!
    expect(now.open).toBeUndefined()
  })
})

describe('on its way', () => {
  test('put onto another piece its hinges are where it is, whichever way it stands', () => {
    // Its front looks to the right then.
    const parts = onto(PARTS, { id: 'low', at: [1, 2, 0.5], turn: 90 })
    const group = built(wardrobe({ parts, open: true }))
    const there = built(wardrobe({ open: true }))
    there.rotation.y = Math.PI / 2
    const [got, wanted] = [boxOf(group), boxOf(there)]
    near(got.min.toArray(), wanted.min.add(new THREE.Vector3(1, 0.5, -2)).toArray())
    near(got.max.toArray(), wanted.max.add(new THREE.Vector3(1, 0.5, -2)).toArray())
    expect(jointsOf(wardrobe({ parts })).map(({ name }) => name)).toContain('low.left door')
    // One that lies can only lie along an axis.
    const askew = jointsOf(wardrobe({ parts: onto(PARTS, { id: 'low', at: [0, 0, 0], turn: 30 }) }))
    expect(askew.map(({ name }) => name)).toEqual(['low.left door', 'low.right door', 'low.drawer'])
  })

  test('a hinge goes along with all that hangs on it', async () => {
    const recipe = (code: string) => ({ base: PARTS, steps: [code], controls: [], values: {} })
    const at = async (code: string) => {
      const { parts } = (await rebuild(recipe(code), undefined)).draft
      return parts.flatMap(({ joint }) => (joint?.name === 'left door' ? [joint.at] : []))
    }
    expect(await at("move('left*', [0, 0, 0.1])")).toEqual([[-0.5, -0.3, 0.1], [-0.5, -0.3, 0.1]]) // prettier-ignore
    expect(await at("move('left knob', [0, 0, 0.1])")).toEqual([LEFT.at, LEFT.at])
  })

  test('is in the file of a piece, where a hinge goes along, too', async () => {
    const recipe = {
      base: PARTS,
      steps: ["move('left*', [0, 0, 0.1])", "move('lid', [0, 0, 0.1])"],
      controls: [],
      values: {},
    }
    const { parts } = (await rebuild(recipe, undefined)).draft
    const made = await propText({ type: 'custom', parts, recipe })
    if (made.text === undefined) throw new Error(made.problem)
    expect(made.fixed).toBeUndefined()
    expect((await checkProp(made.text)).parts).toEqual(parts)
  })
})
