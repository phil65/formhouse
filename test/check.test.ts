/* eslint-disable @typescript-eslint/no-explicit-any -- the houses here are broken on purpose */
import { expect, test } from 'bun:test'
import { checkHouse, type CheckOptions } from '../src/house/check'
import { fileProblems } from '../src/house/files'
import { entries } from '../src/house/find'
import { placementWarnings } from '../src/house/place'
import type { Problem } from '../src/house/problem'
import type { House } from '../src/house/schema'
import { MATERIAL_NAMES } from '../src/house/surface'
import { surfaceWarnings, validateHouse } from '../src/house/validate'
import { testHouse } from './house'

/** What is at the end of a path; fails when there is nothing. */
function at(house: any, path: Problem['path']): any {
  return path.reduce((item, key) => {
    expect(Object.hasOwn(item, key), path.join('.')).toBe(true)
    return item[key]
  }, house)
}
/** The problems after a change; all of them lead to something, and say the same as the functions for texts. */
function after(change: (h: any) => void, options?: CheckOptions): Problem[] {
  const house = testHouse('en')
  change(house)
  const problems = checkHouse(house, options)
  for (const { path } of problems) at(house, path)
  const errors = validateHouse(house)
  const texts = errors.length
    ? errors
    : [
        ...placementWarnings(house, new Set(entries(house).map(({ id }) => id))),
        ...surfaceWarnings(house, Object.keys(MATERIAL_NAMES)),
        ...(options?.files ? fileProblems(house, options.files) : []),
      ]
  expect(problems.map(({ message }) => message)).toEqual(texts)
  return problems
}
const places = (problems: Problem[]) => problems.map(({ id, path, field }) => [id, path.join('.'), field])

test('an error says where it is: the value, or the thing that lacks it', () => {
  expect(after((h) => (h.floors[0].walls[2].from = 3))).toEqual([
    {
      message: expect.stringMatching(/^floor "ground", wall ".+": from must be \[east, north\]/),
      severity: 'error',
      id: testHouse('en').floors[0]!.walls[2]!.id,
      path: ['floors', 0, 'walls', 2, 'from'],
      field: 'from',
    },
  ])
  expect(places(after((h) => delete h.objects[1].position))).toEqual([[expect.any(String), 'objects.1', 'position']])
  expect(places(after((h) => (h.objects[0].color = 'red')))).toEqual([['sofa', 'objects.0.color', 'color']])
  expect(places(after((h) => (h.objects[0] = null)))).toEqual([[undefined, 'objects.0', undefined]])
  expect(places(after((h) => (h.scene.season = 'spring')))).toEqual([[undefined, 'scene.season', 'season']])
  expect(places(after((h) => delete h.roofs))).toEqual([[undefined, '', 'roofs']])
  expect(places(after((h) => (h.materials.x = { image: 'x.jpg', size: 3 })))).toEqual([
    [undefined, 'materials.x.size', 'size'],
  ])
  expect(places(after((h) => (h.materials['bad:name'] = null)))).toEqual([
    [undefined, 'materials.bad:name', 'bad:name'],
    [undefined, 'materials.bad:name', 'bad:name'],
  ])
  const part = { shape: 'tube', path: [], thick: 0.1, surface: 'wood' }
  const custom = { type: 'custom', parts: [{ shape: 'box', size: [1, 1, 1], surface: 'wood' }, part] }
  expect(places(after((h) => Object.assign(h.objects[0], custom)))).toEqual([
    ['sofa', 'objects.0.parts.1.path', 'path'],
  ])
})

test('also how things fit together', () => {
  expect(places(after((h) => (h.objects[2].id = 'sofa')))).toEqual([['sofa', 'objects.2.id', 'id']])
  expect(places(after((h) => (h.objects[2].id = 'front-door')))).toEqual([['front-door', 'objects.2.id', 'id']])
  expect(places(after((h) => (h.floors[0].walls[0].openings[0].at = 0.5)))).toEqual([
    [expect.any(String), 'floors.0.walls.0.openings.0.at', 'at'],
  ])
  expect(places(after((h) => h.floors[0].rooms[0].outline.reverse()))).toEqual([
    ['living', 'floors.0.rooms.0.outline', 'outline'],
  ])
  expect(places(after((h) => (h.objects[0].floor = 'attic')))).toEqual([['sofa', 'objects.0.floor', 'floor']])
  expect(places(after((h) => (h.objects[0].type = 'soffa')))).toEqual([['sofa', 'objects.0.type', 'type']])
  expect(places(after((h) => (h.objects[0].type = 'custom')))).toEqual([['sofa', 'objects.0', 'parts']])
  expect(places(after((h) => (h.floors = h.roofs = h.objects = [])))[0]).toEqual([undefined, 'floors', 'floors'])
})

test('all errors, however many there are', () => {
  const house: any = testHouse('en')
  for (const object of house.objects) object.type = 7
  expect(checkHouse(house)).toHaveLength(house.objects.length)
  expect(validateHouse(house)).toHaveLength(12)
})

test('warnings: the thing that stands wrong, the surface there is not, the file that is missing', () => {
  const sofa = testHouse('en').objects[0]!
  const inWay = after((h) => (h.objects[3] = { ...h.objects[3], floor: sofa.floor, position: sofa.position }))
  const pair = inWay.find(({ message }) => message.includes('overlaps'))
  expect(pair).toMatchObject({ severity: 'warning', id: 'sofa', path: ['objects', 0] })

  const slab = after((h) => (h.floors[1].elevation = 1.5)).find(({ message }) => message.includes('cuts them off'))
  expect(slab).toMatchObject({ severity: 'warning', id: 'ground', path: ['floors', 0] })

  const before = after(() => {}).length
  const parts = ['wood', 'velvett', 'velvett'].map((surface) => ({ shape: 'box', size: [0.1, 0.1, 0.1], surface }))
  const odd = after((h) => {
    h.floors[0].rooms[0].floor = 'parket'
    Object.assign(h.objects[0], { type: 'custom', size: undefined, surface: undefined, accent: undefined, parts })
  }).filter(({ message }) => message.includes('no material'))
  expect(places(odd)).toEqual([
    ['living', 'floors.0.rooms.0.floor', 'floor'],
    ['sofa', 'objects.0.parts.1.surface', 'surface'],
  ])

  const logo = (h: any) => (h.materials.logo = { image: 'brand/logo.svg', size: [1, 1] })
  expect(after(logo)).toHaveLength(before)
  expect(after(logo, { files: {} }).at(-1)).toEqual({
    message: 'material "logo": the file "brand/logo.svg" is missing',
    severity: 'warning',
    kind: 'file',
    path: ['materials', 'logo', 'image'],
    field: 'image',
  })
})

test('a host with other materials says which', () => {
  const known = [...Object.keys(MATERIAL_NAMES), 'velvett']
  const house = testHouse('en')
  house.objects[0]!.surface = 'velvett'
  const about = (problems: Problem[]) => problems.filter(({ message }) => message.includes('velvett'))
  expect(about(checkHouse(house))).toHaveLength(1)
  expect(about(checkHouse(house, { materials: known }))).toEqual([])
})

test('an object a program has put in two places is found in both', () => {
  const photo = { image: 'gone.jpg', size: [1, 1] }
  const missing = after((h) => (h.materials = { a: photo, b: photo }), { files: {} })
  expect(missing.slice(-2).map(({ path }) => path)).toEqual([
    ['materials', 'a', 'image'],
    ['materials', 'b', 'image'],
  ])
  expect(places(after((h) => h.objects.push(h.objects[0])))).toEqual([
    ['sofa', `objects.${testHouse('en').objects.length}.id`, 'id'],
  ])
})

test('whatever it is given, it answers and never throws', () => {
  const circle: Record<string, unknown> = {}
  circle.self = circle
  circle.all = Array.from({ length: 20 }, () => circle)
  let deep: unknown[] = []
  for (let i = 0; i < 5_000; i++) deep = [deep]
  for (const odd of [null, 3, [], undefined, () => 'x', Symbol('x'), 1n, circle, NaN, deep]) {
    expect(checkHouse(odd)[0]).toMatchObject({ severity: 'error', path: [] })
    expect(checkHouse({ ...testHouse('en'), name: odd })).toMatchObject([{ path: ['name'], field: 'name' }])
    expect(checkHouse({ ...testHouse('en'), materials: { x: odd } })[0]).toMatchObject({ path: ['materials', 'x'] })
  }
})

test('the time of day has to go with the hour of the sun', () => {
  const house = testHouse('en')
  const light = (scene: Partial<House['scene']>) =>
    checkHouse({ ...house, scene: { ...house.scene, ...scene } }).filter(({ path }) => path[0] === 'scene')
  expect(light({ time: 'evening', sun: { month: 10, hour: 17 } })).toMatchObject([
    { severity: 'warning', path: ['scene', 'sun'], message: expect.stringContaining('an hour from 18.3 to 19.2') },
  ])
  expect(light({ time: 'evening', sun: { month: 10, hour: 18.5 } })).toEqual([])
  expect(light({ time: 'evening' })).toEqual([])
})

test('a size that presses the parts of a piece flat is a warning, one that fits them is none', () => {
  const beams = [
    { shape: 'box', size: [0.2, 0.1, 3], at: [-2, 0, 0], surface: 'wood' },
    { shape: 'box', size: [4, 0.1, 0.2], at: [0, 0, 1.4], surface: 'wood' },
  ]
  const said = (size?: number[], parts: object[] = beams) => {
    const house = testHouse('en') as any
    house.objects = [{ id: 'frame', type: 'custom', position: [40, 40], rotation: 0, parts, ...(size && { size }) }]
    return checkHouse(house, { placement: false })
  }
  expect(said()).toEqual([])
  expect(said([4.2, 0.1, 3])).toEqual([])
  expect(said([8.4, 0.3, 6])).toEqual([])
  const message =
    'frame: size [0.1, 0.1, 0.1] presses its parts out of shape, together they are [4.2, 0.1, 3]: leave size out, or make all three sides larger or smaller by about the same'
  // Half as wide as high: nothing anybody would notice.
  expect(said([2.1, 0.1, 3])).toEqual([])
  expect(said([0.1, 0.1, 0.1])).toEqual([
    { message, severity: 'warning', kind: 'piece', id: 'frame', path: ['objects', 0, 'size'], field: 'size' },
  ])
  // A thin board may be as thick as one likes.
  expect(said([1, 0.12, 1], [{ shape: 'box', size: [1, 0.01, 1], surface: 'wood' }])).toEqual([])
})
