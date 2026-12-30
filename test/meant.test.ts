import { expect, test } from 'bun:test'
import example from './house.json'
import { readFilm, tryFilm } from '../src/agent/films'
import { guideText, MEANT_HINT, skills } from '../src/agent/guides'
import { systemPrompt } from '../src/agent/prompt'
import { createTools } from '../src/agent/tools'
import { checkHouse } from '../src/house/check'
import { climbOf } from '../src/house/climb'
import { applyOps } from '../src/house/edit'
import { doorBehind } from '../src/house/film'
import { Furniture, pieceOf } from '../src/house/furniture'
import { houseSchema } from '../src/house/json-schema'
import { placementFaults, stairOpenings } from '../src/house/place'
import { findWay } from '../src/house/route'
import type { House, HouseObject, Part } from '../src/house/schema'
import { HouseStore } from '../src/house/store'
import { terrainOf } from '../src/house/terrain'
import { validateHouse } from '../src/house/validate'
import { step } from '../src/house/walk'
import { type CameraSample, checkWay } from '../src/house/way-check'
import { isInTheWay, obstaclesOf } from '../src/house/ways'
import { Memory } from './memory'

/** Without furniture: only what a test puts there is in anybody's way. */
const empty: House = { ...(example as unknown as House), objects: [] }

const box = (...size: [number, number, number]): Part[] => [{ shape: 'box', size, surface: '#888' }]
const thing = (id: string, more: Partial<HouseObject>): HouseObject => ({
  id,
  type: 'custom',
  position: [0, 0],
  rotation: 0,
  ...more,
})
const withThings = (objects: HouseObject[]): House => ({ ...empty, objects })
/** What is told of these things, as `kind: message`. */
const told = (objects: HouseObject[]) =>
  placementFaults(
    withThings(objects),
    objects.map(({ id }) => id),
  ).map(({ kind, message }) => `${kind}: ${message}`)

const hedge = thing('hedge', { type: 'hedge', position: [2, -5] })
const fern = (more: Partial<HouseObject> = {}) =>
  thing('fern', { position: [2.5, -5], parts: box(0.8, 0.8, 0.9), ...more })

test("a plant of one's own stands in a hedge as a bush does, once it says that it is one", () => {
  expect(told([hedge, fern()])).toEqual(['overlap: hedge overlaps fern: move one of them'])
  expect(told([hedge, fern({ as: 'bush' })])).toEqual([])
  // Two in one spot are one that was added twice, as two bushes are.
  const twice = [fern({ as: 'bush' }), fern({ id: 'fern-2', as: 'bush' })]
  expect(told(twice)).toEqual(['overlap: fern overlaps fern-2: move one of them'])
  // It is no bush for a bench, or for a wall.
  const bench = thing('bench', { type: 'bench', position: [2.6, -5] })
  expect(told([fern({ as: 'bush' }), bench])).toEqual(['overlap: fern overlaps bench: move one of them'])
  expect(told([fern({ as: 'bush', position: [5, -0.3] })]).join()).toContain('partly inside the wall g-south')
})

test('as takes more rules of its type: before a window, in the opening of the stairs', () => {
  const pot = (more: Partial<HouseObject> = {}) =>
    thing('pot', { floor: 'ground', position: [2.5, 0.6], parts: box(1.4, 0.5, 2), ...more })
  expect(told([pot()]).join()).toContain('covers part of the window living-window-south')
  expect(told([pot({ as: 'plant' })])).toEqual([])
})

test("a staircase of one's own stands over the stairs from below, with a floor before its first step", () => {
  const stairs = thing('stairs', { type: 'stairs', floor: 'ground', position: [5.6, 4.5], size: [0.95, 3.2, 2.85] })
  const OVER = 'stairs: flight stands over the opening the stairs come up through: move it off there'
  /** The doors of the landing are another matter. */
  const over = (objects: HouseObject[]) => told(objects).filter((line) => line.startsWith('stairs:'))
  const flight = (more: Partial<HouseObject> = {}) =>
    thing('flight', { floor: 'upper', position: [5.6, 4.5], parts: box(0.95, 3.2, 2.4), ...more })
  // The next flight above the one from below: its front is where one steps onto it, on the landing.
  expect(over([stairs, flight()])).toEqual([OVER])
  expect(over([stairs, flight({ as: 'stairs' })])).toEqual([])
  // Further on, one would step onto it from the stairs below: as with a flight of the catalog there.
  const on = { position: [5.6, 5.3] as [number, number] }
  expect(over([stairs, flight({ as: 'stairs', ...on })])).toEqual([OVER])
  expect(over([stairs, thing('flight', { type: 'stairs', floor: 'upper', size: [0.95, 3.2, 2.4], ...on })])).toEqual([
    OVER,
  ])
  // The other way round its first step is where the stairs from below arrive.
  expect(over([stairs, flight({ as: 'stairs', rotation: 180 })])).toEqual([])
  // Which way a winding one turns it does not say: told where one would step on over the opening either way.
  const winding = (more: Partial<HouseObject> = {}) =>
    flight({ as: 'windingstairs', parts: box(1.4, 2.2, 2.4), ...more })
  expect(over([stairs, winding({ position: [5.6, 4] })])).toEqual([])
  expect(over([stairs, winding({ position: [5.6, 5.5] })])).toEqual([OVER])
  // Beside the opening it is told nothing that another thing there would not be told.
  const beside = { position: [4.4, 4.5] as [number, number], rotation: 270 }
  expect(over([stairs, flight({ as: 'stairs', parts: box(0.95, 1.2, 2.4), ...beside })])).toEqual([])
})

const beam = (more: Partial<HouseObject> = {}) =>
  thing('beam', { floor: 'ground', position: [2.5, 4], lift: 2.3, parts: box(4, 0.14, 0.4), ...more })

test("what takes no room is in nobody's way, and nothing is in its way", () => {
  expect(told([beam()])).toEqual([
    'height: beam reaches 2.7 m, but the ceiling is at 2.6 m there: move it or make it lower',
  ])
  expect(told([beam({ solid: false })])).toEqual([])

  const wardrobe = thing('wardrobe', { type: 'wardrobe', floor: 'ground', position: [2.5, 4] })
  const garland = (more: Partial<HouseObject> = {}) =>
    thing('garland', { floor: 'ground', position: [3.4, 4], lift: 1.5, parts: box(2.4, 0.3, 0.3), ...more })
  expect(told([wardrobe, garland()])).toEqual(['overlap: wardrobe overlaps garland: move one of them'])
  expect(told([wardrobe, garland({ solid: false })])).toEqual([])

  // Flat stairs that only open the ceiling over a room.
  const opening = (more: Partial<HouseObject> = {}) =>
    thing('void', { type: 'stairs', floor: 'ground', position: [4.2, 3.5], size: [0.95, 3, 0.05], ...more })
  expect(told([opening()])).toEqual([
    'door: void blocks the door living-door: move it away from there',
    'stairs: void is 0.05 m high, but "upper" is 2.85 m above "ground": adjust its height',
  ])
  expect(told([opening({ solid: false })])).toEqual([])
  // The floor above is open there as before.
  const above = thing('chest', { type: 'dresser', floor: 'upper', position: [4.2, 3.5] })
  expect(told([opening({ solid: false }), above]).join()).toContain('chest stands over the opening')

  // A door opens through it, and one walks through it.
  const post = (more: Partial<HouseObject> = {}) =>
    thing('post', { floor: 'ground', position: [4.2, 2], parts: box(0.3, 0.3, 1), ...more })
  expect(told([post()]).join()).toContain('door living-door opens 47° only, then meets post')
  expect(told([post({ solid: false })])).toEqual([])
  const crate = (more: Partial<HouseObject> = {}) =>
    thing('crate', { floor: 'ground', position: [2.5, 4], parts: box(1, 1, 1), ...more })
  expect(isInTheWay(withThings([crate()]), crate())).toBe(true)
  expect(obstaclesOf(withThings([crate()]), crate())).toHaveLength(1)
  expect(isInTheWay(withThings([crate({ solid: false })]), crate({ solid: false }))).toBe(false)
  expect(obstaclesOf(withThings([crate({ solid: false })]), crate({ solid: false }))).toEqual([])
})

/** The example with its stairs another way, or with something in their place. */
const withStairs = (change: (stairs: HouseObject) => HouseObject): House => {
  const house = example as unknown as House
  return { ...house, objects: house.objects.map((one) => (one.id === 'stairs' ? change(one) : one)) }
}
const NO_STAIRS = 'no stairs lead to "upper": add stairs on "ground", up to "upper"'
const ways = (house: House) =>
  checkHouse(house).flatMap(({ kind, message }) => (kind === 'plan' || kind === 'stairs' ? [message] : []))

test('nobody climbs a void: it opens the floor above and leads nowhere', () => {
  const flight = withStairs((stairs) => stairs)
  const open = withStairs((stairs) => ({ ...stairs, size: [0.95, 3, 0.05], solid: false }))
  const [stairs] = open.objects.filter(({ id }) => id === 'stairs')
  expect(stairOpenings(open, 1)).toEqual(
    stairOpenings(
      withStairs((one) => ({ ...one, size: [0.95, 3, 2.85] })),
      1,
    ),
  )
  expect(stairOpenings(open, 1)).toHaveLength(1)

  expect(ways(flight)).toEqual([])
  expect(ways(open)).toEqual([NO_STAIRS])
  expect(findWay(flight, 'living', 'bedroom')).not.toHaveProperty('why')
  expect(findWay(open, 'living', 'bedroom')).toEqual({
    why: 'no door, passage or stairs lead from Living room (living) to bedroom',
  })
  expect(terrainOf(flight).climbs).toHaveLength(1)
  expect(terrainOf(open).climbs).toEqual([])
  expect(
    climbOf(
      flight,
      flight.objects.find(({ id }) => id === 'stairs')!,
    ),
  ).toBeDefined()
  expect(climbOf(open, stairs!)).toBeUndefined()
  // Over it one walks on the floor of the room: there are no steps.
  const foot = { position: [5.55, 4.2] as [number, number], floor: 'ground', height: 0.15 }
  expect(step(flight, foot, [0, 1.2]).height).toBeGreaterThan(0.6)
  const over = step(open, foot, [0, 1.2])
  expect([over.position[1], over.height]).toEqual([expect.closeTo(5.4), 0.15])
  // As high as the storey it is none either, once it says that it takes no room.
  expect(ways(withStairs((one) => ({ ...one, solid: false })))).toEqual([NO_STAIRS])
})

test('a change that makes a void of the only stairs is told that nobody gets up any more', () => {
  const { warnings } = applyOps(example as unknown as House, [
    { op: 'set', id: 'stairs', item: { size: [0.95, 3, 0.05], solid: false } },
  ])
  expect(warnings).toContain(NO_STAIRS)
})

test("a piece of one's own that takes no room leads up as little", () => {
  const pole = (more: Partial<HouseObject> = {}) =>
    withStairs(({ floor, position }) => thing('pole', { floor, position, parts: box(0.3, 0.3, 2.85), ...more }))
  expect(ways(pole())).toEqual([])
  expect(ways(pole({ solid: false }))).toEqual([NO_STAIRS])
  // Not by its name either.
  expect(ways(pole({ id: 'ladder', parts: box(0.5, 0.1, 2) }))).toEqual([])
  expect(ways(pole({ id: 'ladder', parts: box(0.5, 0.1, 2), solid: false }))).toEqual([NO_STAIRS])
})

test('what takes no room is still somewhere: in a room of its floor, or outside on the plot', () => {
  const nowhere = beam({ solid: false, position: [30, 3] })
  expect(told([nowhere])).toEqual(['room: beam is outside every room of "ground": give it a place with `room`'])
  const outside = { solid: false, floor: undefined }
  expect(told([beam({ ...outside, position: [50, 4] })])).toEqual([
    "room: beam stands beyond the garden's edge (plot -8, -10, 20, 18)",
  ])
  expect(told([beam({ ...outside, position: [2, 4] })]).join()).toContain('counts as outside but stands in Living room')
  expect(told([beam({ solid: false, lift: undefined, stands: 'shelf' })]).join()).toContain(
    'stands on "shelf", which isn\'t there',
  )
})

const part = (id: string, east: number, more: Partial<HouseObject> = {}) =>
  thing(id, { position: [east, -5], parts: box(2, 2, 3), ...more })
const stadium = (more: Partial<HouseObject> = {}) => [
  part('stand', 14, more),
  part('roof', 15.5, more),
  part('pylon', 17, more),
]

test('the parts of one building touch and stand in each other', () => {
  expect(told(stadium())).toEqual([
    'overlap: stand overlaps roof: move one of them',
    'overlap: roof overlaps pylon: move one of them',
  ])
  expect(told(stadium({ group: 'stadium' }))).toEqual([])
  // Another building is another one.
  const [stand, roof, pylon] = stadium({ group: 'stadium' }) as [HouseObject, HouseObject, HouseObject]
  expect(told([stand, { ...roof, group: 'hall' }, pylon])).toHaveLength(2)
})

test('a part of a building is checked against everything else as before', () => {
  const bench = thing('bench', { type: 'bench', position: [17.5, -5] })
  expect(told([...stadium({ group: 'stadium' }), bench])).toEqual(['overlap: pylon overlaps bench: move one of them'])
  // Through a wall, before a door.
  const atHouse = [
    part('stand', 5, { group: 'stadium', position: [5, -0.5] }),
    part('roof', 5, { group: 'stadium', position: [5, -1.5] }),
  ]
  expect(told(atHouse)).toEqual([
    'wall: stand is partly inside the wall g-south: move it 0.67 m or use place.against',
    'door: stand blocks the door front-door: move it away from there',
    'door: roof blocks the door front-door: move it away from there',
  ])
})

test('the fields are in the format, the schema and the checks', () => {
  const house = withThings([fern({ as: 'bush' }), beam({ solid: false }), ...stadium({ group: 'stadium' })])
  expect(validateHouse(house)).toEqual([])
  expect(checkHouse(house).filter(({ kind }) => kind !== 'plan')).toEqual([])
  expect(validateHouse(withThings([beam({ solid: 'no' as never })]))).toEqual([
    'object "beam": solid must be true or false, got "no"',
  ])
  expect(validateHouse(withThings([beam({ group: 7 as never })]))).toEqual([
    'object "beam": group must be a text, got 7',
  ])
  const { object } = houseSchema().$defs as Record<string, { properties: Record<string, { description?: string }> }>
  expect(object!.properties.solid).toMatchObject({ type: 'boolean' })
  expect(object!.properties.solid!.description).toContain('it takes no room')
  expect(object!.properties.group!.description).toContain('The building it is a part of')
  expect(object!.properties.as!.description).toContain('rules of placing')
})

test('edits: another type is no longer what the old one said, a building keeps its parts', () => {
  const house = withThings([beam({ solid: false, group: 'roof' })])
  const { house: sofa } = applyOps(house, [{ op: 'set', id: 'beam', item: { type: 'sofa' } }])
  expect(sofa.objects[0]).toMatchObject({ type: 'sofa', group: 'roof' })
  expect(sofa.objects[0]).not.toHaveProperty('solid')
  // A catalog type is what it is: `as` is only for a piece of one's own, and goes with it.
  const { house: bush } = applyOps(withThings([fern({ as: 'bush' })]), [
    { op: 'set', id: 'fern', item: { type: 'sofa' } },
  ])
  expect(bush.objects[0]).toMatchObject({ type: 'sofa' })
  expect(bush.objects[0]).not.toHaveProperty('as')
  const { house: solid } = applyOps(house, [{ op: 'set', id: 'beam', item: { solid: null, group: null } }])
  expect(solid.objects[0]).not.toHaveProperty('solid')
  expect(solid.objects[0]).not.toHaveProperty('group')
  // A piece that is kept takes no room wherever it goes; of which building it is a part is a matter of the house.
  expect(pieceOf(house.objects[0]!)).toMatchObject({ solid: false })
  expect(pieceOf(house.objects[0]!)).not.toHaveProperty('group')
  const furniture = new Furniture(new Memory())
  const { id } = furniture.add(pieceOf(house.objects[0]!), 'Beam')
  const { house: again } = applyOps(
    empty,
    [{ op: 'add', to: 'objects', item: { type: id, room: 'living', at: [2.5, 4] } }],
    (type) => furniture.find(type),
  )
  expect(again.objects[0]).toMatchObject({ type: 'custom', solid: false })
})

test('edits: a thing that another file makes, or another kept piece, is no longer what the old one said', () => {
  const garland = thing('garland', { floor: 'ground', position: [2.5, 4], parts: box(2.4, 0.3, 0.3) })
  const said = { as: 'plant', solid: false, group: 'party' } as const
  const set = (object: HouseObject, item: Record<string, unknown>, find?: Parameters<typeof applyOps>[2]) =>
    applyOps(withThings([object]), [{ op: 'set', id: object.id, item }], find).house.objects[0]!
  // It is where it was, so in the building it was in; what it is and whether it takes room the new file says.
  const other = set({ ...garland, ...said }, { from: 'wardrobe.prop.ts' })
  expect(other).toMatchObject({ type: 'custom', from: 'wardrobe.prop.ts', group: 'party' })
  expect(other).not.toHaveProperty('as')
  expect(other).not.toHaveProperty('solid')
  const { parts: _, ...fromFile } = { ...garland, ...said, from: 'garland.prop.ts' }
  const next = set(fromFile, { from: 'wardrobe.prop.ts' })
  expect(Object.keys(next).filter((key) => key in said)).toEqual(['group'])
  // What the same change says of the new one counts, and the same file again changes nothing.
  expect(set(fromFile, { from: 'lantern.prop.ts', as: 'floorlamp', solid: false })).toMatchObject({
    from: 'lantern.prop.ts',
    as: 'floorlamp',
    solid: false,
  })
  expect(set(fromFile, { from: 'garland.prop.ts', seed: 'b' })).toMatchObject(said)
  // Other parts are still the same thing.
  expect(set({ ...garland, ...said }, { parts: box(3, 0.3, 0.3) })).toMatchObject(said)

  // A kept bench that says nothing of itself in the place of a bush of one's own.
  const furniture = new Furniture(new Memory())
  const bench = furniture.add(pieceOf(thing('bench', { parts: box(1.6, 0.5, 0.45) })), 'Bench')
  const sits = set(fern({ as: 'bush', solid: false }), { type: bench.id }, (type) => furniture.find(type))
  expect(sits).toMatchObject({ type: 'custom', parts: box(1.6, 0.5, 0.45) })
  expect(sits).not.toHaveProperty('as')
  expect(sits).not.toHaveProperty('solid')
  // One that says what it is brings that along.
  const ivy = furniture.add(pieceOf(thing('ivy', { parts: box(1, 0.2, 2), as: 'plant', solid: false })), 'Ivy')
  expect(set(fern({ as: 'bush' }), { type: ivy.id }, (type) => furniture.find(type))).toMatchObject({
    as: 'plant',
    solid: false,
  })
})

/** The `run` tool on a house with these things: the text of its answer. */
function program(objects: HouseObject[]) {
  const store = new HouseStore({ original: withThings(objects) })
  const [tool] = createTools(store)
  const run = async (code: string) =>
    ((await tool!.handler({ label: 'x', code })) as { text?: string }[]).map(({ text }) => text).join('\n')
  return { store, run }
}

test('the helper hears of the guide with the notes it is about, once, and not in the prompt', async () => {
  const guide = skills().find(({ name }) => name === 'meant')!
  expect(systemPrompt(empty)).not.toContain('meant:')
  expect(guideText(undefined)).toContain(`- meant: ${guide.description}`)
  expect(MEANT_HINT).toContain('guide("meant")')

  const { store, run } = program([hedge, fern(), ...stadium()])
  const first = await run('set("fern", {position: [2.4, -5]})')
  expect(first).toContain('fern overlaps hedge')
  expect(first).toContain(MEANT_HINT)
  expect(await run('return guide("meant")')).toBe(guide.body)
  // What it shows works, and takes the notes away.
  const said = await run(`set("fern", {as: "bush"})
    for (const id of ["stand", "roof", "pylon"]) set(id, {group: "stadium"})
    return problems()`)
  expect(said).not.toContain('overlaps')
  expect(store.house.objects.map(({ as, group }) => as ?? group)).toEqual([
    undefined,
    'bush',
    'stadium',
    'stadium',
    'stadium',
  ])
  expect(await run('return house.text("fern")')).toContain('as bush')
  expect(await run('return house.text("roof")')).toContain('group stadium')
  // Once in a chat.
  const later = await run('set("roof", {group: null})')
  expect(later).toContain('overlaps')
  expect(later).not.toContain(MEANT_HINT)
})

test('the helper hears of the guide also when the thing of the catalog was the one that moved', async () => {
  const { run } = program([hedge, fern()])
  const answer = await run('set("hedge", {position: [2.1, -5]})')
  expect(answer).toContain('hedge overlaps fern')
  expect(answer).toContain(MEANT_HINT)
})

test("the helper hears of the guide when a piece of one's own stands before a window", async () => {
  const pot = thing('pot', { floor: 'ground', position: [2.5, 0.8], parts: box(1.4, 0.5, 2) })
  const { run } = program([pot])
  const answer = await run('set("pot", {position: [2.5, 0.6]})')
  expect(answer).toContain('covers part of the window living-window-south')
  expect(answer).toContain(MEANT_HINT)
  // What the guide says takes the note away.
  expect(await run('set("pot", {as: "plant"})\nreturn problems()')).not.toContain('window')
})

test('a note about two things names both, whichever came first', () => {
  const faults = (ids: string[]) => placementFaults(withThings([hedge, fern()]), ids)
  expect(faults(['fern', 'hedge'])).toMatchObject([{ kind: 'overlap', item: { id: 'fern' }, other: 'hedge' }])
  expect(faults(['hedge', 'fern'])).toMatchObject([{ kind: 'overlap', item: { id: 'hedge' }, other: 'fern' }])
})

test('a host finds both of two things that are in each other, without reading the text', () => {
  const [problem] = checkHouse(withThings([hedge, fern()]))
  expect(problem).toEqual({
    message: 'hedge overlaps fern: move one of them',
    severity: 'warning',
    kind: 'overlap',
    id: 'hedge',
    other: 'fern',
    path: ['objects', 0],
  })
  // Of one thing there is no other.
  const [alone] = checkHouse(withThings([beam()]))
  expect(alone).toMatchObject({ kind: 'height', id: 'beam' })
  expect(alone).not.toHaveProperty('other')
  expect(applyOps(withThings([hedge, fern()]), [{ op: 'set', id: 'fern', item: { rotation: 90 } }]).wrong).toEqual([
    { kind: 'overlap', message: 'fern overlaps hedge: move one of them', id: 'fern', other: 'hedge' },
  ])
})

test('a note about furniture of the catalog names no guide', async () => {
  const sofa = thing('sofa', { type: 'sofa', floor: 'ground', position: [2.5, 4] })
  const table = thing('table', { type: 'table', floor: 'ground', position: [2.5, 6] })
  const { run } = program([sofa, table])
  const answer = await run('set("table", {position: [2.5, 4.2]})')
  expect(answer).toContain('overlaps')
  expect(answer).not.toContain('guide("meant")')
})

/** Along the wall outside at the height of a wreath, past the front door. */
const along: CameraSample[] = Array.from({ length: 61 }, (_, i) => ({
  time: i * 0.05,
  at: [4.5 + i * 0.05, -0.33, 1.8],
  yaw: Math.PI / 2,
  pitch: 0,
}))

test("a wreath of one's own hangs on the front door as a wreath does", () => {
  const ring = (more: Partial<HouseObject> = {}) =>
    thing('ring', { position: [6, -0.24], lift: 1.55, parts: box(0.4, 0.06, 0.4), ...more })
  expect(told([ring()])).toEqual(['door: ring blocks the door front-door: move it away from there'])
  expect(told([ring({ as: 'wreath' })])).toEqual([])
  // A shelf of one's own before the door stays a mistake, whatever else it says.
  expect(told([ring({ as: 'shelf' })])).toHaveLength(1)

  // Put there by the door's name it hangs as high as the catalog's.
  const hang = (item: Record<string, unknown>) =>
    applyOps(empty, [{ op: 'add', to: 'objects', item: { id: 'ring', under: 'front-door', ...item } }])
  const own = hang({ type: 'custom', parts: box(0.5, 0.12, 0.5), as: 'wreath' })
  const { lift, position } = hang({ type: 'wreath' }).house.objects[0]!
  expect([lift, position]).toEqual([1.55, [6, -0.22]])
  expect(own.house.objects[0]).toMatchObject({ lift: 1.55, position: [6, -0.23], rotation: 0 })
  expect(own.house.objects[0]).not.toHaveProperty('floor')
  expect(own.warnings).toEqual([])
  // A height of its own stays.
  expect(hang({ type: 'custom', parts: box(0.4, 0.06, 0.4), as: 'wreath', lift: 1.2 }).house.objects[0]!.lift).toBe(1.2)

  // It is on the door: in a film it swings away with it, and is in no camera's way then.
  expect(doorBehind(own.house, own.house.objects[0]!)).toBe('front-door')
  expect(doorBehind(own.house, { ...own.house.objects[0]!, as: undefined })).toBeUndefined()
  const inWay = (doors: { id: string; time: number; open: number }[]) =>
    checkWay(own.house, along, { doors }).map(({ kind, id }) => `${kind} ${id}`)
  expect(inWay([])).toEqual(['thing ring'])
  expect(inWay([{ id: 'front-door', time: 0, open: 1 }])).toEqual([])
})

test('a camera goes through what takes no room, as people do', () => {
  const beam = (more: Partial<HouseObject> = {}) =>
    thing('beam', { floor: 'ground', position: [6, 1], lift: 1.5, parts: box(2, 0.3, 0.4), ...more })
  // In at the front door, at the height of the eyes.
  const way: CameraSample[] = Array.from({ length: 81 }, (_, i) => ({
    time: i * 0.05,
    at: [6, -2 + i * 0.05, 1.7],
    yaw: 0,
    pitch: 0,
  }))
  const through = (object: HouseObject) =>
    checkWay(withThings([object]), way, {}).map(({ kind, id }) => `${kind} ${id}`)
  expect(through(beam())).toContain('thing beam')
  expect(through(beam({ solid: false }))).not.toContain('thing beam')
})

test('what takes no room still hides what is behind it', () => {
  const chair = thing('chair', { type: 'chair', floor: 'ground', position: [4, 2] })
  const panel = (more: Partial<HouseObject> = {}) =>
    thing('panel', { floor: 'ground', position: [2.5, 2], parts: box(0.1, 3, 2.2), ...more })
  const film = (objects: HouseObject[], to: [number, number, number]) => {
    const house = withThings(objects)
    const shots = [[{ at: [1, 2, 1.2], look: 'chair' }, { at: to, seconds: 3 }]] // prettier-ignore
    return tryFilm(house, readFilm(house, shots)).remarks.map(({ kind, id, by }) => [kind, id, by].join(' ').trim())
  }
  // A look from this side of it, then a way through it.
  const stay: [number, number, number] = [1.2, 2, 1.2]
  const through: [number, number, number] = [3.2, 2, 1.2]
  expect(film([chair], stay)).toEqual([])
  expect(film([chair, panel()], stay)).toEqual(['hidden chair panel'])
  expect(film([chair, panel({ solid: false })], stay)).toEqual(['hidden chair panel'])
  expect(film([chair, panel()], through)).toContain('thing panel')
  expect(film([chair, panel({ solid: false })], through)).not.toContain('thing panel')
  // A change behind it nobody sees.
  const house = withThings([chair, panel({ solid: false })])
  const shots = [[{ at: [1, 2, 1.2], look: 'chair' }, { at: stay, seconds: 3 }]] // prettier-ignore
  const change = { things: [{ what: 'chair', shot: 1, to: { color: 'red' } }] }
  expect(tryFilm(house, readFilm(house, shots, change)).remarks.map(({ kind }) => kind)).toContain('unseen')
})

test('a group has a name: an empty one would make one building of all that have none', () => {
  for (const group of ['', '  ']) {
    const [problem] = checkHouse(withThings([thing('stand', { parts: box(1, 1, 1), group })]))
    expect(problem).toMatchObject({
      severity: 'error',
      message: `object "stand": group must be a text, got "${group}"`,
    })
  }
})
