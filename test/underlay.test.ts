import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { createTools, type ViewTarget } from '../src/agent/tools'
import { describeHouse } from '../src/agent/text'
import { UNDERLAY_GUIDE } from '../src/agent/underlays'
import { MaterialLibrary } from '../src/build/materials'
import { buildUnderlays, showUnderlays } from '../src/build/underlays'
import { GERMAN } from '../src/de'
import { exampleHouse } from '../src/example'
import { applyOps } from '../src/house/edit'
import { filesOf } from '../src/house/files'
import { planSheet } from '../src/house/floorplan'
import { names } from '../src/house/names'
import { placementWarnings } from '../src/house/place'
import { houseBounds } from '../src/house/plan'
import type { House, P2 } from '../src/house/schema'
import { HouseStore } from '../src/house/store'
import { fitUnderlay } from '../src/house/underlay'
import { validateHouse } from '../src/house/validate'
import { hasUnderlays, resolve } from '../src/build/poses'

const withPlan = (): House => {
  const house = exampleHouse()
  house.materials.plan = { image: 'plans/ground.png', size: [12, 9] }
  return house
}
const laid = (item: Record<string, unknown> = {}) =>
  applyOps(withPlan(), [{ op: 'add', to: 'underlays', item: { id: 'old', surface: 'plan', floor: 'ground', ...item } }])

describe('a plan to draw over', () => {
  test('two of its points say how it lies', () => {
    // 100 pixels are a metre; the first point is its lower left corner.
    const picture: P2 = [1200, 900]
    const flat = { picture, points: [[0, 900], [1200, 900]] as [P2, P2] } // prettier-ignore
    expect(fitUnderlay({ ...flat, onto: [[1, 2], [13, 2]] })).toEqual({ size: [12, 9], position: [7, 6.5], rotation: 0 }) // prettier-ignore
    // Its lower edge runs north: a quarter turn counter-clockwise.
    expect(fitUnderlay({ ...flat, onto: [[0, 0], [0, 6]] })).toEqual({ size: [6, 4.5], position: [-2.25, 3], rotation: 90 }) // prettier-ignore
    expect(fitUnderlay({ ...flat, metres: 6 })).toEqual({ size: [6, 4.5] })
    // Whatever two points: they come to where they belong.
    const points: [P2, P2] = [[130, 700], [990, 210]] // prettier-ignore
    const onto: [P2, P2] = [[2, 1], [-3, 4]] // prettier-ignore
    const { size, position, rotation } = fitUnderlay({ picture, points, onto })
    const turn = (rotation! * Math.PI) / 180
    points.forEach(([px, py], i) => {
      const [x, y] = [(px / 1200 - 0.5) * size[0], (0.5 - py / 900) * size[1]]
      expect(position![0] + x * Math.cos(turn) - y * Math.sin(turn)).toBeCloseTo(onto[i]![0], 2)
      expect(position![1] + x * Math.sin(turn) + y * Math.cos(turn)).toBeCloseTo(onto[i]![1], 2)
    })
  })

  test('is added, changed and removed like everything else', () => {
    const { house, changed, warnings } = laid({ at: [2, 1.5] })
    expect([changed, warnings]).toEqual([['old'], []])
    expect(house.underlays).toEqual([{ id: 'old', surface: 'plan', floor: 'ground', position: [2, 1.5] }])
    expect(filesOf(house)[0]!.uses[0]!.ids).toEqual(['old'])
    expect(names(house).get('old')).toBe('Plan to draw over')
    expect(names(house, GERMAN).get('old')).toBe('Plan zum Abzeichnen')
    const fitted = applyOps(house, [
      { op: 'set', id: 'old', picture: [1200, 900], points: [[0, 900], [1200, 900]], onto: [[0, 0], [6, 0]], hidden: true }, // prettier-ignore
    ]).house
    expect(fitted.underlays![0]).toEqual({
      id: 'old',
      surface: 'plan',
      floor: 'ground',
      position: [3, 2.25],
      size: [6, 4.5],
      rotation: 0,
      hidden: true,
    })
    expect(describeHouse(fitted)).toContain('Under it to draw over: old (3, 2.25), plan, 6x4.5 m, hidden')
    expect(applyOps(house, [{ op: 'remove', id: 'old' }]).house).toEqual(withPlan())
    // On the plot, in its middle.
    const { house: site } = applyOps(withPlan(), [
      { op: 'add', item: { kind: 'underlay', id: 'site', surface: 'plan' } },
    ])
    expect(site.underlays![0]!.floor).toBeUndefined()
    expect(describeHouse(site, 'outside')).toContain('Under it to draw over: site')
  })

  test('a floor may be called like the list, and is still the floor', () => {
    const { house, changed } = applyOps(withPlan(), [{ op: 'add', to: 'floors', item: { name: 'Underlays' } }])
    expect(changed).toEqual(['underlays-2'])
    // One that says its id itself, also in a house from before.
    house.floors.at(-1)!.id = 'underlays'
    expect(validateHouse(house)).toEqual([])
    const wall = { kind: 'wall', id: 'w', from: [0, 0], to: [3, 0] }
    const built = applyOps(house, [
      { op: 'add', to: 'underlays', item: wall },
      { op: 'add', item: { kind: 'underlay', id: 'old', surface: 'plan' } },
    ]).house
    expect(built.floors.at(-1)!.walls[0]!.id).toBe('w')
    expect(built.underlays).toHaveLength(1)
  })

  test('a thing nothing can be added to, or only a name, does not hide the list', () => {
    const plan = { op: 'add', to: 'underlays', item: { surface: 'plan' } }
    const called = withPlan()
    called.objects[0]!.id = 'underlays'
    called.floors[0]!.rooms[0]!.name = 'Underlays'
    expect(applyOps(called, [plan]).house.underlays).toHaveLength(1)
    const first = laid({ id: 'underlays' }).house
    expect(applyOps(first, [plan]).house.underlays).toHaveLength(2)
  })

  test('goes with its floor', () => {
    const two = applyOps(laid().house, [{ op: 'add', to: 'floors', item: { id: 'upper', height: 2.4 } }]).house
    const above = applyOps(two, [{ op: 'set', id: 'old', floor: 'upper' }]).house
    expect(applyOps(above, [{ op: 'remove', id: 'upper' }]).house.underlays).toBeUndefined()
  })

  test('says what is wrong with it', () => {
    const wrong = (item: Record<string, unknown>) => {
      try {
        laid(item)
      } catch (error) {
        return (error as Error).message
      }
      return ''
    }
    expect(wrong({ floor: 'attic' })).toContain('underlay "old": floor must be one of "ground", or left out')
    for (const surface of ['#fff', 'red', 'brick', 'plan:#fff'])
      expect(wrong({ surface })).toContain('surface must be the name of a photo material')
    expect(wrong({ opacity: 3 })).toContain('opacity must be a number from 0.05 to 1')
    expect(wrong({ points: [[0, 0], [0, 0]], picture: [9, 9], metres: 3 })).toContain('two different points') // prettier-ignore
    expect(wrong({ points: [[0, 0], [1, 0]], metres: 3 })).toContain('picture must be [width, height]') // prettier-ignore
    expect(wrong({ points: [[0, 0], [1, 0]], picture: [9, 9] })).toContain('onto must be') // prettier-ignore
    expect(wrong({ points: [[0, 0], [1, 0]], picture: [9, 9], metres: Infinity })).toContain('onto must be') // prettier-ignore
    expect(wrong({ height: 3 })).toContain('unknown field "height"')
  })

  test('counts for no check, no measure and no printed plan', () => {
    const [plain, house] = [withPlan(), laid({ position: [40, 40], size: [90, 90] }).house]
    const ids = house.objects.map((one) => one.id)
    expect(placementWarnings(house, ids)).toEqual(placementWarnings(plain, ids))
    expect(houseBounds(house)).toEqual(houseBounds(plain))
    expect(planSheet(house, house.floors[0]!, 'x')).toEqual(planSheet(plain, plain.floors[0]!, 'x'))
    expect(validateHouse(house)).toEqual([])
  })
})

describe('on view', () => {
  test('to scale, a hair above the floor, and not in the way of the pointer', () => {
    const { house } = laid({ position: [2, 1.5], size: [6, 3], rotation: 90, opacity: 0.3 })
    const group = buildUnderlays(house, new MaterialLibrary(house, {}))
    const [mesh] = group.children as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[]
    group.updateMatrixWorld()
    const box = new THREE.Box3().setFromObject(mesh!)
    expect(box.getSize(new THREE.Vector3()).toArray().map((v) => Math.round(v * 1000) / 1000)).toEqual([3, 0, 6]) // prettier-ignore
    expect(box.getCenter(new THREE.Vector3()).z).toBeCloseTo(-1.5)
    expect(mesh!.material.opacity).toBe(0.3)
    // Once, whatever size its material has.
    const uv = mesh!.geometry.getAttribute('uv')
    expect(Math.max(...uv.array) * mesh!.material.map!.repeat.x).toBeCloseTo(1)
    const down = new THREE.Raycaster(new THREE.Vector3(2, 5, -1.5), new THREE.Vector3(0, -1, 0))
    expect(down.intersectObject(group, true)).toEqual([])
  })

  test('its own floor has it, and what looks from above', () => {
    let { house } = laid()
    house = applyOps(house, [
      { op: 'add', to: 'underlays', item: { id: 'site', surface: 'plan' } },
      { op: 'add', to: 'underlays', item: { id: 'off', surface: 'plan', hidden: true } },
      { op: 'add', to: 'floors', item: { id: 'cellar', height: 2.2, elevation: -2.3 } },
    ]).house
    const group = buildUnderlays(house, new MaterialLibrary())
    const seen = (view: string) => {
      showUnderlays(group, house, view)
      return group.children.filter((one) => one.visible).map((one) => one.userData.id as string)
    }
    expect(seen('ground')).toEqual(['old', 'site'])
    expect(seen('outside')).toEqual(['site'])
    expect(seen('cellar')).toEqual([])
    const has = (target: ViewTarget) => hasUnderlays(house, target)
    expect(has({ view: 'ground' })).toBe(true)
    expect(has({ view: 'outside', from: 'above' })).toBe(true)
    expect(has({ view: 'outside', from: 'south' })).toBe(false)
    expect(has({ view: 'ground', eyes: 'table' })).toBe(false)
    expect(has({ view: 'outside', from: 'south', underlay: true })).toBe(true)
    expect(has({ view: 'ground', underlay: false })).toBe(false)
    expect(resolve(house, { focus: 'site' })).toEqual({ focus: 'site', view: 'outside', from: 'above' })
    expect(resolve(house, { focus: 'old' }).view).toBe('ground')
  })
})

test('the agent lays one, sees it, and turns it off', async () => {
  const store = new HouseStore({ original: withPlan() })
  const taken: ViewTarget[] = []
  const shown: ViewTarget[] = []
  const view = {
    current: () => ({ view: 'outside' }),
    selected: () => null,
    show: (target: ViewTarget) => void shown.push(target),
    capture: (target: ViewTarget) => (taken.push(target), Promise.resolve('data:image/png;base64,AAAA')),
  }
  const [run] = createTools(store, view)
  const call = async (code: string) =>
    ((await run!.handler({ label: 'x', code })) as { text?: string }[]).map(({ text }) => text).join('\n')
  expect(await call('return underlay()')).toContain(UNDERLAY_GUIDE)
  // The example of the guide, with the name of ours.
  const example = /^add\("underlay".*$/m.exec(UNDERLAY_GUIDE)![0]
  const answer = await call(`${example.replace('photo-3k9f', 'plan').replace('floorId', '"ground"')}
    return house.underlays[0]`)
  expect(answer).toContain('"size":[16,12]')
  const above = { view: 'ground', from: 'above', focus: 'underlay' } as const
  expect([taken, shown]).toEqual([[above], [above]])
  await call('set("underlay", {hidden: true}); look({view: "ground", underlay: false})')
  expect(store.house.underlays![0]!.hidden).toBe(true)
  expect(taken[1]).toEqual({ view: 'ground', underlay: false })
})
