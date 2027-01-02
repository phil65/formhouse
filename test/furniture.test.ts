import { expect, test } from 'bun:test'
import example from './house.json'
import { EXAMPLE_NAMES, GERMAN as WORDS } from '../src/de'
import { blankHouse } from '../src/house/blank'
import { CATALOG, objectSize } from '../src/house/catalog'
import { applyOps } from '../src/house/edit'
import { exampleHouse, renamed } from '../src/example'
import { ENGLISH } from '../src/house/words'
import { GERMAN, testHouse } from './house'
import { Furniture, type Sight, pieceOf, placeInSight, spotAt } from '../src/house/furniture'
import { moveOps, removeOps, settledAngle, turnedTo, turnOps } from '../src/house/move'
import { GROUPS, names, typeName } from '../src/house/names'
import { placementWarnings, restsOn, slide } from '../src/house/place'
import { bringPatterns, patternImage } from '../src/house/pattern'
import { floorElevation, roomAt } from '../src/house/plan'
import { liftOf } from '../src/house/rests'
import type { House, HouseObject, P2, Part } from '../src/house/schema'
import { validateHouse } from '../src/house/validate'
import { bench } from '../src/house/workshop'
import { Memory } from './memory'

const house = example as unknown as House
const thing = (id: string, h = house) => h.objects.find((o) => o.id === id)!

// ---------------------------------------------------------------- the collection

test('a piece is kept without its place, and survives a restart', () => {
  const storage = new Memory()
  const furniture = new Furniture(storage)
  let told = 0
  furniture.subscribe(() => told++)
  const kept = furniture.add(pieceOf(thing('armchair')), "Grandma's armchair")
  expect(kept).toMatchObject({ id: 'my-grandmas-armchair', name: "Grandma's armchair", type: 'armchair' })
  expect(kept).not.toHaveProperty('position')
  expect(furniture.add({ type: 'sofa' }, "grandma's armchair").name).toBe("grandma's armchair 2")
  expect(new Furniture(storage).list()).toEqual(furniture.list())
  furniture.put({ ...kept, name: 'Ohrensessel' })
  expect(furniture.find('ohrensessel')?.id).toBe(kept.id)
  furniture.remove(kept.id)
  expect(furniture.list().map((t) => t.type)).toEqual(['sofa'])
  furniture.put(kept)
  expect(furniture.list()).toHaveLength(2)
  expect(told).toBe(5)
})

test('broken pieces are left out', () => {
  const storage = new Memory()
  const broken = ['{', 'null', '{"id":"my-2","name":"X","type":"spaceship"}', '{"id":"my-y","name":"X","type":"sofa"}']
  for (const [i, text] of broken.entries()) storage.setItem(`formhouse:furniture:my-${i}`, text)
  expect(new Furniture(storage).list()).toEqual([])
})

test('of the patterns of a kept piece only those come along that a house takes', () => {
  const memory = new Memory()
  const image = patternImage('<svg viewBox="0 0 2 1"><rect width="2" height="1" fill="#a33"/></svg>')
  const good = { image, size: [0.4, 0.2] }
  const photo = { image: 'data:image/png;base64,AAAA', size: [1, 1] }
  const patterns = {
    good,
    photo,
    bare: { image },
    shiny: { ...good, roughness: 2 },
    flat: { ...good, relief: { image: 'a.png', depth: 0.01 } },
    'a:b': good,
  }
  const saved = { version: 1, id: 'my-seat', name: 'Seat', type: 'bench', surface: 'bare', patterns }
  memory.setItem('formhouse:furniture:my-seat', JSON.stringify(saved))
  const [seat] = new Furniture(memory).list()
  expect(seat).toMatchObject({ id: 'my-seat', surface: 'bare' })
  expect(Object.keys(seat!.patterns!)).toEqual(['good', 'photo'])
  expect(validateHouse(bench(seat))).toEqual([])
  const brought = bringPatterns(bench(), patterns, { surface: 'bare' })
  expect(Object.keys(brought.house.materials)).toEqual(['good', 'photo-photo'])
  expect(validateHouse(brought.house)).toEqual([])

  memory.setItem('formhouse:furniture:my-seat', JSON.stringify({ ...saved, patterns: { bare: { image } } }))
  expect(new Furniture(memory).list()[0]).not.toHaveProperty('patterns')
})

test('what stood on a table is kept without the height of the table', () => {
  const place = { on: 'dining-table' }
  const parts = [{ shape: 'box', size: [0.1, 0.1, 0.1], at: [0, 0, 0], surface: 'red' }]
  const { house: next } = applyOps(house, [
    { op: 'add', to: 'objects', item: { id: 'box', type: 'custom', parts, place } },
  ])
  expect(thing('box', next)).toMatchObject({ stands: 'dining-table' })
  expect(thing('box', next).lift).toBeUndefined()
  expect(liftOf(next, thing('box', next))).toBe(0.75)
  expect(pieceOf(thing('box', next), next)).not.toHaveProperty('lift')
})

// ---------------------------------------------------------------- where a picked piece goes

const sight = (more: Partial<Sight> = {}): Sight => ({
  view: 'ground',
  point: [5, 4],
  close: false,
  side: 'south',
  selected: null,
  ...more,
})
const roomOf = (type: string, more?: Partial<Sight>) => {
  const spot = placeInSight(house, { type }, sight(more))
  const floor = house.floors.find((f) => f.id === spot.floor)
  return floor ? roomAt(floor, spot.position)?.id : 'garden'
}

test('a picked piece goes where the person looks, or where it belongs', () => {
  expect(roomOf('fridge')).toBe('kitchen')
  expect(roomOf('sofa')).toBe('living')
  expect(roomOf('toilet', { view: 'upper' })).toBe('bath')
  expect(roomOf('sofa', { close: true, point: [8, 6] })).toBe('study')
  expect(roomOf('chair', { selected: 'kitchen-table' })).toBe('kitchen')
  expect(roomOf('plant', { selected: 'study-window' })).toBe('study')
  expect(roomOf('tree')).toBe('garden')
  // Hangs from a ceiling, wherever one looks from.
  expect(roomOf('pendant', { view: 'outside' })).toBe('living')
  // What was just put into the living room doesn't draw the bathtub there.
  expect(roomOf('stove', { selected: 'sofa', fresh: true })).toBe('kitchen')
  expect(roomOf('stove', { selected: 'sofa' })).toBe('living')
})

test('a dining table goes to no dressing room, but to an Essecke', () => {
  const [study, ...others] = house.floors[0]!.rooms.toSorted((a, b) => +(b.id === 'study') - +(a.id === 'study'))
  const first = (name: string) => {
    const called = { ...house.floors[0]!, rooms: [{ ...study!, name }, ...others] }
    return placeInSight({ ...house, floors: [called, house.floors[1]!] }, { type: 'table' }, sight()).position
  }
  expect(roomAt(house.floors[0]!, first('Dressing room'))!.id).toBe('living')
  expect(roomAt(house.floors[0]!, first('Essecke'))!.id).toBe('study')
})

test('in a house with a cellar a lamp picked from outside hangs on the ground floor', () => {
  const room = { ...house.floors[0]!.rooms[0]!, id: 'c-room' }
  const cellar = { id: 'cellar', name: 'Cellar', height: 2.2, elevation: -2.3, walls: [], rooms: [room] }
  const deep = { ...house, floors: [cellar, { ...house.floors[0]!, elevation: 0.15 }, house.floors[1]!] }
  const sight: Sight = { view: 'outside', point: [5, 4], close: false, side: 'south', selected: null }
  expect(placeInSight(deep, { type: 'pendant' }, sight).floor).toBe('ground')
  // Where one looks into the cellar it hangs there.
  expect(placeInSight(deep, { type: 'pendant' }, { ...sight, view: 'cellar' }).floor).toBe('cellar')
})

test('a new visitor begins with a tiny house, in their language', () => {
  const [english, german] = [exampleHouse(), renamed(exampleHouse(), EXAMPLE_NAMES)]
  expect(validateHouse(german)).toEqual([])
  expect(
    placementWarnings(
      german,
      german.objects.map((o) => o.id),
    ),
  ).toEqual([])
  expect(german.name).toBe('Gartenhaus')
  // Words that every object knows are no names.
  expect(renamed({ ...english, name: 'constructor' }, EXAMPLE_NAMES).name).toBe('constructor')
  const names = (of: House) => [...JSON.stringify(of).matchAll(/"name":"([^"]+)"/g)].map((m) => m[1]!)
  expect(names(german)).toEqual(names(english).map((name) => EXAMPLE_NAMES[name] ?? `untranslated: ${name}`))
  expect(JSON.stringify(english).length).toBeLessThan(3000)
})

test('furniture finds its rooms by their German names, too', () => {
  const german = testHouse('de')
  expect(testHouse('en')).toEqual(house)
  expect(validateHouse(german)).toEqual([])
  const names = (of: House) => [...JSON.stringify(of).matchAll(/"name":"([^"]+)"/g)].map((m) => m[1]!)
  expect(names(german)).toEqual(names(house).map((name) => GERMAN[name] ?? `untranslated: ${name}`))
  for (const type of ['sofa', 'toilet', 'stove', 'bed', 'desk', 'shower']) {
    for (const view of ['ground', 'upper', 'outside']) {
      expect(placeInSight(german, { type }, sight({ view }))).toEqual(placeInSight(house, { type }, sight({ view })))
    }
  }
})

test('every type finds a spot without problems, inside and outside', () => {
  const big = [
    'kitchen',
    'car',
    'pickup',
    'greenhouse',
    'gardenshed',
    'stairs',
    'gardentable',
    'hedge',
    'fence',
    'tree',
  ]
  for (const view of ['ground', 'outside']) {
    for (const type of Object.keys(CATALOG).filter((name) => name !== 'custom' && !big.includes(name))) {
      const spot = placeInSight(house, { type }, sight({ view }))
      const next = { ...house, objects: [...house.objects, { id: 'new', type, ...spot }] }
      const warnings = placementWarnings(next, ['new']).filter((text) => !/indoor furniture|covers part/.test(text))
      expect({ type, view, warnings }).toEqual({ type, view, warnings: [] })
    }
  }
}, 30_000)

// ---------------------------------------------------------------- moving by hand

test('a dragged object stays between the walls of a room or in the garden', () => {
  const sofa = thing('sofa')
  const { position: inside } = slide(house, sofa, [2, 5])!
  expect(inside).toEqual([2, 5])
  // Outer wall 0.15, gap 0.02, the sofa is 0.95 deep and stands across.
  expect(slide(house, sofa, [-3, 5])!.position[0]).toBeCloseTo(0.15 + 0.02 + 0.475, 1)
  expect(roomAt(house.floors[0]!, slide(house, sofa, [8, 6])!.position)?.id).toBe('study')
  const snowman = thing('snowman')
  expect(slide(house, snowman, [100, -100])!.position).toEqual([19.49, -9.49])
  // Not into the house: along its wall.
  const [x, y] = slide(house, snowman, [4, 3])!.position
  expect([x, y]).toEqual([4, snowman.position[1]])
  // Pictures slide along the walls and turn with them.
  const picture = slide(house, thing('living-picture'), [2.5, 7.5])!
  expect(picture.rotation).toBe(0)
  expect(picture.position[1]).toBeGreaterThan(7.7)
})

test('what stands on a table goes with it, and comes down without it', () => {
  const { house: set } = applyOps(house, [
    { op: 'add', to: 'objects', item: { id: 'arch', type: 'candles', place: { on: 'dining-table' } } },
  ])
  const table = thing('dining-table', set)
  const to: P2 = [table.position[0] - 1, table.position[1]]
  const moved = applyOps(set, moveOps(set, table, { position: to, rotation: table.rotation })).house
  expect(thing('arch', moved).position).toEqual(to)
  expect(thing('arch', applyOps(set, removeOps(set, table)).house).lift).toBeUndefined()
  const off = applyOps(set, moveOps(set, thing('arch', set), { position: [1, 1], rotation: 0 })).house
  expect(thing('arch', off).lift).toBeUndefined()

  // Agent ops also carry, resize, and drop things resting on an object.
  const agentMoved = applyOps(set, [
    { op: 'set', id: 'dining-table', place: { room: 'living', against: 'south' } },
  ]).house
  expect(thing('arch', agentMoved).position).toEqual(thing('dining-table', agentMoved).position)
  expect(liftOf(agentMoved, thing('arch', agentMoved))).toBe(0.75)
  const lowered = applyOps(set, [{ op: 'set', id: 'dining-table', size: [1.6, 0.9, 0.5] }]).house
  expect(liftOf(lowered, thing('arch', lowered))).toBe(0.5)
  const removed = applyOps(set, [{ op: 'remove', id: 'dining-table' }]).house
  expect(thing('arch', removed).lift).toBeUndefined()

  // Multi-level stacks: candles on presents on the desk, both by mouse and by agent.
  const stacked = applyOps(house, [
    { op: 'add', to: 'objects', item: { id: 'gifts', type: 'presents', on: 'desk' } },
    { op: 'add', to: 'objects', item: { id: 'arch', type: 'candles', on: 'gifts' } },
  ]).house
  const desk = thing('desk', stacked)
  expect(moveOps(stacked, desk, { position: [8, 6], rotation: 0 }).map((op) => (op.op === 'set' ? op.id : ''))).toEqual(
    ['desk', 'gifts', 'arch'],
  )
  const deskMoved = applyOps(stacked, [{ op: 'set', id: 'desk', position: [8, 6], rotation: 90 }]).house
  expect(thing('gifts', deskMoved).position).toEqual([8, 6])
  expect(thing('arch', deskMoved).position).toEqual([8, 6])
  expect(liftOf(deskMoved, thing('arch', deskMoved))).toBe(1.15)
  const deskGone = applyOps(stacked, [{ op: 'remove', id: 'desk' }]).house
  expect(thing('gifts', deskGone).lift).toBeUndefined()
  expect(liftOf(deskGone, thing('arch', deskGone))).toBe(0.4)
  const giftsGone = applyOps(stacked, [{ op: 'remove', id: 'gifts' }]).house
  expect(liftOf(giftsGone, thing('arch', giftsGone))).toBe(0.75)

  // Things placed on a sofa rest on its seat and move with it.
  const withCat = applyOps(house, [{ op: 'add', to: 'objects', item: { id: 'kitty', type: 'cat', on: 'sofa' } }]).house
  const sofaMoved = applyOps(withCat, [{ op: 'set', id: 'sofa', position: [2, 3], rotation: 0 }]).house
  expect(thing('kitty', sofaMoved).position).toEqual([2, 3])
  expect(liftOf(sofaMoved, thing('kitty', sofaMoved))).toBeCloseTo(0.45, 2)
})

test('what an older house has on a sofa, at its full height, goes with it, too', () => {
  const sofa = thing('sofa')
  const cat = { id: 'kitty', type: 'cat', floor: 'ground', position: sofa.position, rotation: 0, lift: 0.85 }
  const old = { ...house, objects: [...house.objects, cat] }
  const to = { position: [2, 3] as P2, rotation: sofa.rotation }
  expect(thing('kitty', applyOps(old, moveOps(old, sofa, to)).house).position).toEqual([2, 3])
  const byAgent = applyOps(old, [{ op: 'set', id: 'sofa', ...to }]).house
  expect(thing('kitty', byAgent).position).toEqual([2, 3])
})

test('what an older house has high above a mattress, or on wall cupboards, stays there until its base is changed', () => {
  const empty = blankHouse('Cabin', { floor: 'Ground', room: 'Room' })
  const at = { floor: 'ground', position: [5, 4] as P2, rotation: 0 }
  const old: House = {
    ...empty,
    objects: [
      { id: 'bed', type: 'bed', size: [1.8, 2.1, 1.25], ...at },
      { id: 'cat', type: 'cat', ...at, lift: 0.74 },
      { id: 'units', type: 'kitchen', ...at, position: [2, 4] },
      { id: 'herbs', type: 'plant', size: [0.2, 0.2, 0.3], ...at, position: [2, 4], lift: 2.1 },
      { id: 'box', type: 'presents', size: [0.3, 0.3, 0.2], ...at, position: [2.5, 4], lift: 2.1 },
      { id: 'candle', type: 'candles', size: [0.1, 0.1, 0.2], ...at, position: [2.5, 4], lift: 2.3 },
    ],
  }
  const lifts = (h: House) => ['cat', 'herbs', 'box', 'candle'].map((id) => liftOf(h, thing(id, h)))
  expect(validateHouse(old)).toEqual([])
  expect(lifts(applyOps(old, [{ op: 'set', id: 'scene', time: 'evening' }]).house)).toEqual([0.74, 2.1, 2.1, 2.3])
  const moved = applyOps(old, [
    { op: 'set', id: 'bed', position: [5, 5] },
    { op: 'set', id: 'units', position: [2, 5] },
  ]).house
  expect([thing('cat', moved).position, thing('herbs', moved).position]).toEqual([
    [5, 5],
    [2, 5],
  ])
  // It lies down on the mattress; the wall cupboards are a place to stand, too.
  expect(lifts(moved)).toEqual([0.56, 2.1, 2.1, 2.3])
  expect(lifts(applyOps(old, [{ op: 'set', id: 'units', size: [2.4, 0.62, 2.3] }]).house)).toEqual([
    0.74, 2.3, 2.3, 2.5,
  ])
  const without = applyOps(old, [{ op: 'remove', id: 'box' }]).house
  expect(thing('candle', without).stands).toBe('units/cupboards')
  expect(liftOf(without, thing('candle', without))).toBe(2.1)
  // What stands on the worktop stays on that.
  const low = applyOps(old, [{ op: 'set', id: 'herbs', lift: 0.92 }]).house
  expect(thing('herbs', low)).toMatchObject({ stands: 'units' })
  const higher = applyOps(low, [{ op: 'set', id: 'units', size: [2.4, 0.62, 2.3] }]).house
  expect(liftOf(higher, thing('herbs', higher))).toBe(0.92)
})

test('turning beside a wall makes room for the corners', () => {
  let next = house
  for (let i = 0; i < 8; i++) {
    next = applyOps(next, turnOps(next, thing('sofa', next))).house
    expect(placementWarnings(next, ['sofa']).filter((text) => text.includes('inside the wall'))).toEqual([])
  }
  expect(thing('sofa', next).rotation).toBe(thing('sofa').rotation)
})

// ---------------------------------------------------------------- names

test('every catalog type has a name in one group', () => {
  const grouped = GROUPS.flatMap((group) => group.types).sort()
  expect(grouped).toEqual(
    Object.keys(CATALOG)
      .filter((type) => type !== 'custom')
      .sort(),
  )
  for (const words of [ENGLISH, WORDS]) {
    expect(Object.keys(words.types).sort()).toEqual(grouped)
    expect(Object.keys(words.groups)).toEqual(GROUPS.map((group) => group.id))
  }
  expect([typeName('tiledstove', WORDS), typeName('custom')]).toEqual(['Kachelofen', 'Custom piece'])
})

test('things have names for people', () => {
  const german: House = structuredClone(house)
  const [living, hall, kitchen] = german.floors[0]!.rooms
  Object.assign(living!, { name: 'Wohnzimmer' })
  Object.assign(hall!, { name: 'Flur' })
  Object.assign(kitchen!, { name: 'Küche' })
  german.floors[0]!.name = 'Erdgeschoss'
  const de = names(german, WORDS)
  const wanted = {
    'front-door': 'Haustür',
    'kitchen-window': 'Fenster in der Küche',
    'living-window-west': 'Fenster 2 im Wohnzimmer',
    'kitchen-door': 'Tür zwischen Flur und Küche',
    'terrace-door': 'Terrassentür',
    'g-west': 'Westwand, Erdgeschoss',
    'garage-door': 'Garagentor',
    'main-roof': 'Dach',
    'garage-roof': 'Garagendach',
    chimney: 'Schornstein',
    armchair: "Grandma's armchair",
    fridge: 'Kühlschrank',
    'kitchen-chair-2': 'Stuhl 2 in der Küche',
    'bush-1': 'Strauch 1',
    kitchen: 'Küche',
  }
  expect(Object.fromEntries(Object.keys(wanted).map((id) => [id, de.get(id)]))).toEqual(wanted)
  expect(names(house).get('kitchen-door')).toBe('Door between hall and kitchen')
  expect([WORDS.inRoom('Annas Zimmer'), ENGLISH.inRoom("Children's room"), ENGLISH.inRoom("Anna's room")]).toEqual([
    'in Annas Zimmer',
    "in the children's room",
    "in Anna's room",
  ])
  expect(ENGLISH.between("Anna's room", "Children's room")).toBe("between Anna's room and children's room")
  expect(ENGLISH.outerWall('south', "Grandma's floor")).toEqual(['South wall', ", Grandma's floor"])
  for (const room of [
    'Dusche',
    'Lounge',
    'Loggia',
    'Veranda',
    'Empore',
    'Essecke',
    'Leseecke',
    'Kochnische',
    'Ankleide',
    'Garderobe',
    'Mansarde',
    'Wohnung',
    'Küche 2',
  ]) {
    expect(WORDS.inRoom(room)).toBe(`in der ${room}`)
  }
  for (const room of ['Bad', 'Flur', 'Bad 2']) {
    expect(WORDS.inRoom(room)).toBe(`im ${room}`)
  }
  expect(WORDS.inRoom('Kleines Wohnzimmer')).toBe('im Kleinen Wohnzimmer')
  expect(WORDS.inRoom('Sophies Zimmer')).toBe('in Sophies Zimmer')
  expect(WORDS.inRoom('Toiletten')).toBe('in den Toiletten')
  expect(WORDS.inRoom('Räume')).toBe('in den Räumen')
  expect(WORDS.inRoom('Bäckerei')).toBe('in der Bäckerei')
})

test('a thing can be turned to any angle, the usual ones hold on', () => {
  expect([43, 88, 100, -3, 361].map(settledAngle)).toEqual([45, 90, 100, -0, 360])
  const house = testHouse('de')
  const chair = house.objects.find((o) => o.type === 'armchair')!
  expect(turnedTo(house, chair, -30).rotation).toBe(330)
  const next = applyOps(house, moveOps(house, chair, turnedTo(house, chair, 123.4))).house
  expect(next.objects.find((o) => o.id === chair.id)!.rotation).toBe(123)
})

test('what stands on a table under a lamp belongs to the table, whichever came first', () => {
  const add = (item: object) => ({ op: 'add', to: 'objects', item: { floor: 'ground', position: [2.5, 5], ...item } })
  // Of a lamp the height counts from the ceiling: 0.05 + 0.7 is as high as this table, but it hangs above it.
  for (const [height, lift] of [
    [0.75, 0.05],
    [0.7, 0],
  ] as const) {
    const empty = { ...house, objects: [] }
    const { house: set } = applyOps(empty, [
      add({ id: 'lamp', type: 'pendant', lift }),
      add({ id: 'table', type: 'table', size: [1.6, 0.9, height] }),
      { op: 'add', to: 'objects', item: { id: 'arch', type: 'candles', place: { on: 'table' } } },
    ])
    expect(restsOn(set, thing('arch', set))?.id).toBe('table')
    const moved = applyOps(set, moveOps(set, thing('table', set), { position: [2, 2], rotation: 0 })).house
    expect(thing('arch', moved)).toMatchObject({ position: [2, 2], stands: 'table' })
    expect(liftOf(moved, thing('arch', moved))).toBe(height)
    expect(thing('arch', applyOps(set, [{ op: 'remove', id: 'lamp' }]).house).stands).toBe('table')
    expect(thing('arch', applyOps(set, [{ op: 'remove', id: 'table' }]).house).lift).toBeUndefined()
  }
  // Of two things about as high the one that fits better counts.
  const { house: two } = applyOps({ ...house, objects: [] }, [
    add({ id: 'low', type: 'dresser', size: [1, 0.5, 0.735] }),
    add({ id: 'table', type: 'table' }),
    add({ id: 'arch', type: 'candles', lift: 0.75 }),
  ])
  expect(restsOn(two, thing('arch', two))?.id).toBe('table')
})

test('a piece dragged in stands where it is let go, with its back to a wall that is near', () => {
  const living = (point: P2, type = 'custom', rest = {}) =>
    spotAt(house, { type, size: [1, 0.4, 1], ...rest }, 'ground', point)
  expect(living([2.5, 4])).toMatchObject({ floor: 'ground', position: [2.5, 4], rotation: 0 })
  // The east wall's face is at 4.94, the north one's at 7.85.
  const east = living([4.6, 4])!
  expect(east.position[0]).toBeCloseTo(4.94 - 0.2 - 0.02, 1)
  const north = living([2.5, 7.5])!
  expect(north.position[1]).toBeCloseTo(7.85 - 0.2 - 0.02, 1)
  expect(Math.abs(north.rotation - east.rotation) % 180).toBe(90)
  // In a corner it is inside, too.
  const corner = living([4.9, 7.8])!
  expect(corner.position[0]).toBeLessThan(4.94)
  expect(corner.position[1]).toBeLessThan(7.85)
  // The walls of another wing, which are behind it, don't draw it there.
  const u: House = structuredClone(house)
  const [ground] = u.floors
  const wall = (id: string, from: P2, to: P2) => ({ id, from, to, thickness: 0.12, exterior: true, openings: [] })
  const outline: P2[] = [
    [0, 0],
    [6, 0],
    [6, 6],
    [4, 6],
    [4, 2],
    [2, 2],
    [2, 6],
    [0, 6],
  ]
  ground!.rooms = [{ ...ground!.rooms[0]!, id: 'u', outline }]
  ground!.walls = outline.map((p, i) => wall(`w${i}`, p, outline[(i + 1) % outline.length]!)) as never
  expect(spotAt(u, { type: 'custom', size: [1, 0.4, 1] }, 'ground', [5, 4])!.position[0]).toBeGreaterThan(4)
  // Things on the wall find it, lamps stay where they are.
  expect(living([4, 4], 'mirror', { size: undefined })!.position[0]).toBeGreaterThan(4.8)
  expect(living([2, 4], 'pendant', { size: undefined })?.position ?? [2, 4]).toEqual([2, 4])
})

test('a piece dragged into the garden stays out of the house', () => {
  const tree = { type: 'custom', size: [1, 1, 1] as [number, number, number] }
  expect(spotAt(house, tree, undefined, [2.5, -3])).toMatchObject({ floor: undefined, position: [2.5, -3] })
  expect(spotAt(house, tree, undefined, [2.5, 4])).toBeUndefined()
  expect(spotAt(house, tree, 'ground', [2.5, -3])).toBeUndefined()
  // A wreath hangs on the wall it is held to, not on one far away.
  const wreath = spotAt(house, { type: 'wreath' }, undefined, [2.5, -0.2])!
  expect(wreath.lift).toBeCloseTo(CATALOG.wreath!.lift! + floorElevation(house, 'ground'))
  expect(spotAt(house, { type: 'wreath' }, undefined, [2.5, -4])).toBeUndefined()
})

test('while something is moved, the size of a built piece is worked out once, not at every move', () => {
  let reads = 0
  const board = { shape: 'box', size: [1.2, 0.6, 0.75] } as unknown as Part
  const parts = [new Proxy(board, { get: (part, name) => (name === 'size' && reads++, part[name as keyof Part]) })]
  const { floor, position } = thing('armchair')
  const desk = { id: 'desk', type: 'custom', floor, position, rotation: 0, parts } as HouseObject
  const lamp = { id: 'lamp', type: 'candles', floor, position, rotation: 0, lift: 0.75 } as HouseObject
  const full = { ...house, objects: [...house.objects, desk, lamp] }
  expect(moveOps(full, desk, { position: [1, 1], rotation: 0 }).map((op) => 'id' in op && op.id)).toEqual([
    'desk',
    'lamp',
  ])
  const once = reads
  expect(once).toBeGreaterThan(0)
  for (let x = 1; x < 3; x += 0.1) moveOps(full, desk, { position: [x, 1], rotation: 0 })
  expect(reads).toBe(once)
  // Other parts are another list.
  expect(objectSize({ ...desk, parts: [{ ...board, size: [2, 1, 1] }] })).toEqual([2, 1, 1])
})
