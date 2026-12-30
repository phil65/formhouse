import { expect, test } from 'bun:test'
import { skills } from '../src/agent/guides'
import { createTools } from '../src/agent/tools'
import { applyOps } from '../src/house/edit'
import { roomArea } from '../src/house/place'
import { quantities } from '../src/house/quantities'
import type { House, Opening, P2, Product, Roof, Room } from '../src/house/schema'
import { PRODUCT_SCHEMA } from '../src/house/product'
import { shellHouse } from '../src/house/shell'
import { HouseStore } from '../src/house/store'
import { validateHouse, validateObject } from '../src/house/validate'
import { checkProp, fillProps, freezeHouse } from '../src/props/fill'
import { withParts } from '../src/scenery/finish'
import { testHouse } from './house'

const WINDOW: Opening = { id: 'window', type: 'window', at: 1.5, width: 1.2, height: 1.3, sill: 0.9 }
const sum = (areas: number[]) => areas.reduce((all, one) => all + one, 0)

test('a room of 4 x 3 m, 2.5 m high, with a door and a window', () => {
  // Its walls are 0.3 m thick: their middles are 4.3 and 3.3 m apart.
  const house = shellHouse('Hut', { size: [4.3, 3.3], height: 2.5, roof: { type: 'flat', overhang: 0.2 } })
  house.floors[0]!.walls[1]!.openings.push(WINDOW)
  expect(validateHouse(house)).toEqual([])
  const { rooms, openings, outside, pieces, mass, ...all } = quantities(house)
  expect(all).toEqual({
    // 4 x 3
    floors: { parquet: 12 },
    // 2 x (4 + 3) x 2.5 = 35, less a door of 1 x 2.1 and a window of 1.2 x 1.3
    walls: { '#f3ecdf': 31.34 },
    ceiling: 12,
    sloped: 0,
    // 14 less the door
    skirting: 13,
  })
  // 2 x (4.6 + 3.6) from 0.15 above the ground up to the roof at 2.75, less the same; the roof 5 x 4
  expect(outside).toEqual({ walls: { plaster: 38.98 }, roofs: { rooftiles: 20 } })
  expect(openings).toEqual([
    { type: 'door', width: 1, height: 2.1, exterior: true, count: 1, ids: ['front-door'] },
    { type: 'window', width: 1.2, height: 1.3, exterior: true, count: 1, ids: ['window'] },
  ])
  expect([pieces, mass]).toEqual([[], { kg: 0, guess: 0, missing: [] }])
  expect(rooms).toEqual([{ id: 'room-1', name: 'Room', storey: 'ground', ...all }])
})

/** Two storeys of 6 x 5 m between the middles of the walls; the upper one is under a gable roof of 45 degrees. */
function withAttic(): House {
  const roof = { type: 'gable', ridge: 'x', pitch: 45, overhang: 0.5 } as const
  const house = shellHouse('Attic', { size: [6, 5], height: 2.5, roof })
  const [ground] = house.floors
  const walls = ground!.walls.map((wall) => ({ ...wall, id: `u-${wall.id}`, openings: [] }))
  const room: Room = { ...ground!.rooms[0]!, id: 'attic', name: 'Attic', floor: 'planks' }
  house.floors.push({ id: 'upper', name: 'Upstairs', height: 2.4, walls, rooms: [room] })
  // The floor upstairs is at 2.9, so the upright walls are 0.8 m high inside.
  house.roofs[0]!.eaves = 3.4
  return house
}

test('an attic under a slope', () => {
  const house = withAttic()
  expect(validateHouse(house)).toEqual([])
  const { rooms, outside } = quantities(house)
  const [ground, attic] = rooms
  // Below there is a storey above it: 5.7 x 4.7 m, level.
  expect(ground).toMatchObject({ ceiling: 26.79, sloped: 0 })
  expect(attic).toMatchObject({
    floors: { planks: 26.79 },
    // The slope reaches the ceiling 1.6 m from the wall: 2 x 1.6 x 5.7 x 1.4142, and 1.5 x 5.7 level between them
    sloped: 25.8,
    ceiling: 34.35,
    // Two of 5.7 x 0.8, two of 4.7 x 2.4 less a triangle of 1.6 x 1.6 on both sides
    walls: { '#f3ecdf': 26.56 },
    skirting: 20.8,
  })
  // Two of 6.3 x 3.25, two gables of 5.3 x 3.25 + 5.3 x 2.65 / 2, less the door of 2.1; the roof 7.3 x 6.3 x 1.4142
  expect(outside).toEqual({ walls: { plaster: 87.35 }, roofs: { rooftiles: 65.04 } })

  house.roofs[0]!.items.push({ id: 'skylight', type: 'skylight', position: [3, 0.9], size: [0.8, 1] })
  const lit = quantities(house)
  expect(lit.rooms[1]).toMatchObject({ sloped: 25, ceiling: 33.55 })
  expect(lit.outside.roofs).toEqual({ rooftiles: 64.24 })
  expect(lit.openings.at(-1)).toMatchObject({ type: 'skylight', width: 0.8, height: 1, count: 1 })
})

test('both sides of a wall between two rooms', () => {
  const house = shellHouse('Two rooms', { size: [6, 4], height: 2.5, roof: 'flat' })
  const [floor] = house.floors
  const [west] = floor!.rooms
  // prettier-ignore
  const outlines: Room['outline'][] = [[[0, 0], [4, 0], [4, 4], [0, 4]], [[4, 0], [6, 0], [6, 4], [4, 4]]]
  floor!.rooms = [
    { ...west!, outline: outlines[0]! },
    { ...west!, id: 'bath', name: 'Bath', outline: outlines[1]!, floor: 'tiles', walls: 'tiles:#dde' },
  ]
  const door: Opening = { id: 'door', type: 'door', at: 2, width: 0.9, height: 2, sill: 0 }
  floor!.walls.push({ id: 'inner', from: [4, 0], to: [4, 4], thickness: 0.1, exterior: false, openings: [door] })
  const { floors, walls, rooms, openings } = quantities(house)
  // 3.8 x 3.7 and 1.8 x 3.7 m. The door between them is missing in both, the front door in the first.
  expect(floors).toEqual({ parquet: 14.06, tiles: 6.66 })
  expect(walls).toEqual({ '#f3ecdf': 37.5 - 2.1 - 1.8, 'tiles:#dde': 27.5 - 1.8 })
  expect(rooms.map(({ skirting }) => skirting)).toEqual([13.1, 10.1])
  expect(openings.map(({ type, exterior, count }) => [type, exterior, count])).toEqual([['door', true, 1], ['door', false, 1]]) // prettier-ignore

  // Without the wall the two are open to each other: nothing to paint there, and no board.
  floor!.walls.pop()
  const open = quantities(house)
  expect(open.floors).toEqual({ parquet: 14.25, tiles: 6.85 })
  expect(open.rooms.map(({ skirting }) => skirting)).toEqual([10.4, 7.4])
})

test('a furnished house with a garage', () => {
  const house = testHouse('en')
  const { rooms, outside, ...all } = quantities(house)
  const areas = house.floors.flatMap((floor) => floor.rooms.map((room) => roomArea(house, floor, room)))
  expect(sum(Object.values(all.floors))).toBeCloseTo(sum(areas), 1)
  expect(all.floors.parquet).toBe(46.06)
  expect(rooms.find(({ id }) => id === 'garage')).toMatchObject({ floors: { concrete: 18.24 }, sloped: 0 })
  // The wall between the house and the garage is outdoors only above the garage's roof.
  expect(outside.walls).toEqual({ 'plaster:#f3e6c8': 152.14, 'plaster:#e9dcc0': 28.67 })
  expect(all.pieces.find(({ type }) => type === 'chair')).toMatchObject({ count: 8 })
  expect(all.pieces.flatMap(({ ids }) => ids).length).toBe(house.objects.length)
})

test('an agent asks for it in a program', async () => {
  const [run] = createTools(new HouseStore({ original: testHouse('en') }))
  const example = skills()
    .find(({ name }) => name === 'quantities')!
    .body.split('Example')[1]!
  const [answer] = (await run!.handler({ code: example.slice(example.indexOf('\n')) })) as { text: string }[]
  expect(answer!.text).toMatch(/"parquet": ?46\.06/)
})

const GTIN = '4006381333931'
const productOf = (product: unknown) => validateObject({ type: 'chair', product: product as Product })

test('what may be said of a product', () => {
  const right = [GTIN, '96385074', '036000291452', '10012345678902'].map((gtin) => ({ gtin }))
  for (const one of [...right, { brand: 'Acme' }, { url: 'https://example.com/fjord?color=red' }])
    expect(productOf(one)).toEqual([])
  // A JSON Schema says the same of an address.
  const { pattern } = PRODUCT_SCHEMA.properties.url
  const urls = { 'https://example.com/a?b=1': true, 'HTTP://münchen.de:80': true, 'https://': false, 'https:///path': false, 'https:// bad': false, 'https://a b': false } // prettier-ignore
  for (const [url, isRight] of Object.entries(urls))
    expect([url, new RegExp(pattern, 'u').test(url), !productOf({ url }).length]).toEqual([url, isRight, isRight])
  const wrong: [unknown, string][] = [
    [{ gtin: '4006381333932' }, `gtin "4006381333932" can't be right: its last digit would have to be 1`],
    [{ gtin: '400638133393' }, 'last digit would have to be'],
    [{ gtin: '4006381333' }, 'gtin has 8, 12, 13 or 14 digits, not 10'],
    [{ gtin: 4006381333931 }, 'as a text of digits only'],
    [{ url: 'javascript:alert(1)' }, 'url is an address such as'],
    [{ name: 'Fjord', price: 20 }, 'it has no field "price"'],
    [{ brand: ' ' }, 'brand is a text'],
    [{}, 'at least one of brand, name, mpn, gtin, url'],
    ['Fjord', 'it is no object'],
  ]
  for (const [one, message] of wrong) expect(productOf(one).join()).toContain(message)
})

test('a product by set, from the file of a piece, and in the count', async () => {
  const text = (meta: string) => `export const meta = ${meta}
export default () => ({ name: 'Stool', parts: [part('seat', { shape: 'box', size: [0.4, 0.4, 0.45], surface: 'wood' })] })`
  const files = { 'stool.prop.ts': text(`{ product: { brand: 'Acme', mpn: 'S-1' } }`) }
  const like = { type: 'custom', from: 'stool.prop.ts', rotation: 0, floor: 'ground' }
  const { house } = applyOps(shellHouse('Shop', { size: [6, 4] }), [
    { op: 'add', to: 'objects', item: { ...like, id: 'a', position: [1, 2] } },
    { op: 'add', to: 'objects', item: { ...like, id: 'b', position: [2, 2] } },
    { op: 'add', to: 'objects', item: { ...like, id: 'own', position: [3, 2], product: { gtin: GTIN } } },
    { op: 'add', to: 'objects', item: { id: 'chair', type: 'chair', position: [4, 2] } },
  ])
  const next = applyOps(house, [{ op: 'set', id: 'chair', product: { gtin: `0${GTIN}` } }]).house
  const counts = (one: House) => quantities(one).pieces.map(({ product, ids }) => [product, ids])
  // What the file says is only known once it was read.
  expect(counts(next)).toEqual([[undefined, ['a', 'b']], [{ gtin: GTIN }, ['own', 'chair']]]) // prettier-ignore
  const { house: whole } = await fillProps(next, files)
  expect(counts(whole)).toEqual([[{ brand: 'Acme', mpn: 'S-1' }, ['a', 'b']], [{ gtin: GTIN }, ['own', 'chair']]]) // prettier-ignore
  // What somebody does with the answer changes neither the house nor another one.
  Object.assign(quantities(whole).pieces[0]!.product!, { mpn: 'other' })
  expect(counts((await fillProps(next, files)).house)).toEqual(counts(whole))
  expect(counts(whole)[0]![0]).toEqual({ brand: 'Acme', mpn: 'S-1' })
  // A piece that no longer names its file keeps it, also in the houses of a scenery.
  const { of } = await fillProps(next, files)
  expect(withParts(next.objects[0]!, of)[0]!.product).toEqual({ brand: 'Acme', mpn: 'S-1' })
  const frozen = (await freezeHouse(next, files)).house
  expect(counts(frozen)).toEqual(counts(whole))
  const other = applyOps(next, [{ op: 'set', id: 'chair', type: 'sofa' }]).house
  expect(other.objects.find(({ id }) => id === 'chair')!.product).toBeUndefined()
  expect(applyOps(next, [{ op: 'set', id: 'own', product: null }]).house.objects[2]).not.toHaveProperty('product')

  const { problems, product } = await checkProp(text(`{\n  product: { gtin: '4006381333932' } }`))
  expect([product, problems.map(({ severity, line }) => [severity, line])]).toEqual([undefined, [['warning', 2]]])
})

/** 6 x 5 m between the middles of its walls without openings: 5.7 x 4.7 m inside, 6.3 x 5.3 outside. */
function shell(roof: Partial<Roof> = {}): House {
  const house = shellHouse('Shell', { size: [6, 5], height: 2.5, roof: { type: 'flat', overhang: 0, ...roof } })
  for (const wall of house.floors[0]!.walls) wall.openings = []
  return house
}

test('a roof without a pitch is as large as its rectangle', () => {
  for (const type of ['hip', 'gable', 'shed', 'flat'] as const)
    expect([type, quantities(shell({ type, pitch: 0 })).outside.roofs]).toEqual([type, { rooftiles: 33.39 }])
})

test('holes that lie over each other are one', () => {
  const lit = shell()
  const [roof] = lit.roofs
  roof!.items = [3, 3.5].map((x) => ({ id: `light-${x}`, type: 'skylight', position: [x, 2], size: [1, 1] }))
  // 5.7 x 4.7 less 1.5 x 1
  expect(quantities(lit).ceiling).toBe(25.29)
  // A roof just as high as the ceiling
  roof!.items.pop()
  roof!.eaves = 2.65
  expect(quantities(lit)).toMatchObject({ ceiling: 25.79, sloped: 0 })

  const house = shell()
  const [ground] = house.floors
  const walls = ground!.walls.map((wall) => ({ ...wall, id: `u-${wall.id}` }))
  house.floors.push({ ...ground!, id: 'upper', walls, rooms: [{ ...ground!.rooms[0]!, id: 'landing' }] })
  house.objects = [2, 2.5].map((x) => ({ id: `stairs-${x}`, type: 'stairs', position: [x, 2.5], rotation: 0, size: [1, 3, 2.75], floor: 'ground' })) // prettier-ignore
  // Less 1.5 x 3
  expect(roomArea(house, house.floors[1]!, house.floors[1]!.rooms[0]!)).toBeCloseTo(22.29, 6)
  expect(quantities(house).rooms.map(({ floors, ceiling }) => [floors.parquet, ceiling])).toEqual([[26.79, 22.29], [22.29, 26.79]]) // prettier-ignore
})

test('partitions: one at a slant, and one that ends in the room', () => {
  const partition = (from: P2, to: P2) => ({ id: 'inner', from, to, thickness: 0.2, exterior: false, openings: [] })
  const slanted = shell()
  const [floor] = slanted.floors
  const [room] = floor!.rooms
  floor!.walls.push(partition([2, 0], [6, 3]))
  // prettier-ignore
  floor!.rooms = [
    { ...room!, outline: [[2, 0], [6, 0], [6, 3]] },
    { ...room!, id: 'other', outline: [[0, 0], [2, 0], [6, 3], [6, 5], [0, 5]] },
  ]
  const { rooms } = quantities(slanted)
  // It rises 3 on 4. The triangle: 3.483 + 2.613 + 4.354 m; the other one: 1.883 + 4.771 + 1.838 + 5.7 + 4.7
  expect(rooms.map(({ skirting }) => skirting)).toEqual([10.45, 18.89])
  expect(sum(rooms.map(({ walls }) => sum(Object.values(walls))))).toBeCloseTo(73.36, 2)

  const open = shell()
  open.floors[0]!.walls.push(partition([3, 5], [3, 3]))
  // 20.8 m less the 0.2 behind it, 1.85 on both sides of it and its end of 0.2
  expect(quantities(open)).toMatchObject({ skirting: 24.5, walls: { '#f3ecdf': 61.25 } })
})

test('a wall above the roof of a garage is outdoors only', () => {
  const house = testHouse('en')
  house.roofs.find(({ id }) => id === 'garage-roof')!.eaves = 2.45
  const { rooms, outside } = quantities(house)
  // 5.7 x 0.3 m less than if it were inside as well
  expect(rooms.find(({ id }) => id === 'garage')!.walls).toEqual({ '#e4e2dc': 33.18 })
  expect(outside.walls).toMatchObject({ 'plaster:#f3e6c8': 153.85 })
})

test('a lower storey is seen where nothing stands on it', () => {
  const house = shell()
  const [low] = house.floors
  const [flat] = house.roofs
  const east = ([x, y]: P2): P2 => [Math.max(2, x), y]
  const walls = low!.walls.map((wall) => ({ ...wall, id: `u-${wall.id}`, from: east(wall.from), to: east(wall.to) }))
  const [room] = low!.rooms
  Object.assign(low!, { elevation: -1.5, height: 2.6 })
  house.floors.push({ id: 'upper', name: 'Upstairs', elevation: 1.25, height: 2.5, walls, rooms: [{ ...room!, id: 'over', outline: room!.outline.map(east) }] }) // prettier-ignore
  house.roofs = [
    { ...flat!, id: 'west', rect: [-0.15, -0.15, 1.85, 5.15], eaves: 1.1 },
    { ...flat!, id: 'east', rect: [1.85, -0.15, 6.15, 5.15], eaves: 3.75 },
  ]
  expect(validateHouse(house)).toEqual([])
  // Upstairs 2 x (4.3 + 5.3) x 2.5. Below 1.1 m of it are above the ground: 5.3 m in the west, and 1.98 on two sides
  // up to the base of the storey above, which stands out 2 cm.
  expect(quantities(house).outside.walls).toEqual({ plaster: 58.19 })
})

test('a roof that is nearly flat is counted once', () => {
  const roof = { type: 'gable' as const, pitch: 0.000005, overhang: 0 }
  const count = (pitch: number) =>
    Object.values(quantities(shellHouse('Flat', { size: [10, 8], roof: { ...roof, pitch } })).outside.roofs)
  expect(count(0.000005)).toEqual(count(0.01))
})
