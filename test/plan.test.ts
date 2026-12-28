import { expect, test } from 'bun:test'
import { idsText, planText } from '../src/agent/plan'
import { describeHouse } from '../src/agent/text'
import { createTools } from '../src/agent/tools'
import { CATALOG } from '../src/house/catalog'
import { applyOps } from '../src/house/edit'
import { entries } from '../src/house/find'
import { HouseStore } from '../src/house/store'
import { validateHouse } from '../src/house/validate'
import type { HouseObject } from '../src/house/schema'
import { testHouse } from './house'

const house = testHouse('en')
const lineOf = (text: string, start: string) => text.split('\n').find((line) => line.trim().startsWith(`- ${start}`))

test('the plan in the prompt has every thing, and is shorter than the whole text', () => {
  const plan = planText(house)
  for (const { kind, id } of entries(house)) if (!['house', 'scene'].includes(kind)) expect(plan).toContain(id)
  expect(plan.length).toBeLessThan(describeHouse(house).length * 0.85)
})

test('a size is said where it is not the usual one', () => {
  const plan = planText(house)
  expect(lineOf(plan, 'sofa')).toBe('  - sofa (4.44, 3.9) faces west')
  expect(lineOf(plan, 'double-bed')).toBe('  - double-bed bed (2.4, 2.85) faces south, 1.8x2.1x0.95')
  // The text of a thing has it all the same.
  expect(describeHouse(house, 'sofa')).toContain('2.1x0.95x0.85')
  // A piece of one's own has no usual size: also a cube of a metre says it.
  const cube: HouseObject = {
    id: 'cube',
    type: 'custom',
    position: [2, 2],
    rotation: 0,
    floor: 'ground',
    parts: [{ shape: 'box', size: [1, 1, 1], at: [0, 0, 0] }],
  }
  expect(lineOf(planText({ ...house, objects: [...house.objects, cube] }), 'cube')).toContain('1x1x1')
})

test('doors and windows say where they are, walls only what is unusual', () => {
  const plan = planText(house)
  expect(plan).toContain('the outer ones plaster:#f3e6c8 unless it says otherwise')
  expect(lineOf(plan, 'g-south')).toBe('- g-south: outer south wall, (0, 0) to (10, 0)')
  expect(lineOf(plan, 'garage-east')).toEndWith(', plaster:#e9dcc0')
  expect(lineOf(plan, 'kitchen-window')).toEndWith('at 8.5 (x 7.9..9.1), sill 1, joins kitchen and outside')
  const thick = structuredClone(house)
  Object.assign(thick.floors[0]!.walls[0]!, { thickness: 0.4, surface: undefined })
  expect(lineOf(planText(thick), 'g-south')).toEndWith('(10, 0), 0.4 thick, no surface')
})

test('many of one type are one line, those with a name or a note keep theirs', () => {
  const bush = (i: number): HouseObject => ({
    id: `shrub-${i}`,
    type: 'bush',
    position: [i / 4, -5],
    rotation: 0,
  })
  const many = structuredClone(house)
  many.objects.push(...Array.from({ length: 200 }, (_, i) => bush(i + 1)))
  Object.assign(many.objects.at(-1)!, { name: 'The rose', note: 'from Rome' })
  const plan = planText(many)
  expect(lineOf(plan, '202 x bush')).toBe(
    '- 202 x bush, within x 0.25..49.75, y -5..-1.1: bush-1 to bush-3, shrub-1 to shrub-199 (each one: house.objects)',
  )
  expect(lineOf(plan, 'shrub-200')).toBe('- shrub-200 "The rose" bush (50, -5), note "from Rome"')
  expect(plan.length - planText(house).length).toBeLessThan(200)
  // A few of them all say where they are.
  expect(lineOf(plan, '4 x chair')).toContain('chair-1 (3.5, 5.95) faces north, chair-2 (4.3, 5.95) faces north')
  expect(lineOf(plan, '4 x fence')).toContain(', each faces south: fence-1 (-5.8, -9.6), ')
  expect(CATALOG.fence!.size[0]).toBe(4)
})

test('ids with numbers in a row', () => {
  expect(idsText(['bush', 'bush-2', 'bush-3', 'bush-5', 'tree-6'])).toBe('bush, bush-2 to bush-3, bush-5, tree-6')
  expect(idsText('abcdefghijk'.split(''))).toBe('a, b, c, d, e, f, g, h and 3 more')
})

test('cables are counted, a zone with many corners says how many', () => {
  const add = (item: object, to?: string) => ({ op: 'add', to: to ?? 'objects', item })
  const { house: wired } = applyOps(house, [
    add({ id: 'box', type: 'fusebox', place: { room: 'hall', against: 'north' } }),
    add({ id: 's1', type: 'socket', place: { room: 'living', against: 'north' } }),
    add({ id: 'cable-1', type: 'power', stops: ['box', 's1'] }, 'lines'),
  ])
  expect(planText(wired)).toContain('house.lines): 1 x power cable-1')
  expect(describeHouse(wired, 'cable-1')).toContain(' m: (')
  const pond = structuredClone(house)
  const outline = Array.from({ length: 20 }, (_, i): [number, number] => [
    -5 + 2 * Math.cos((i / 10) * Math.PI),
    -5 + 2 * Math.sin((i / 10) * Math.PI),
  ])
  pond.scene.zones.push({ id: 'pond', name: 'Pond', outline, surface: 'water' })
  expect(lineOf(planText(pond), 'zone pond')).toContain('outline of 20 points (house.text("pond") has them)')
  expect(describeHouse(pond, 'pond')).toContain('outline (-3, -5) ')
})

/** Large, and everything in it has a name: pieces of one's own, things of the catalog, cables. */
function largeHouse(times = 1) {
  const large = structuredClone(house)
  const places = [undefined, undefined, ...large.floors.flatMap(({ id, rooms }) => rooms.map((room) => ({ id, room })))]
  const kinds = ['chair', 'plant', 'dresser', 'floorlamp', 'picture', 'shelf']
  const words = ['Old', 'Blue', 'Carved', 'Small', 'Painted', 'Round', 'Tall']
  const things = ['cuckoo clock', 'milk churn', 'spinning wheel', 'coat rack', 'toy train', 'bread bin', 'stool']
  const pieces = 300 * times
  for (let i = 0; i < pieces + 150; i++) {
    const place = places[i % places.length]
    const [x0, y0] = place ? place.room.outline[0]! : [-7, -9]
    const own = i < pieces
    const name = `${words[i % 7]} ${own ? things[Math.floor(i / 7) % 7] : kinds[i % 6]} ${i}`
    large.objects.push({
      // Every tenth goes by an id that doesn't say its name.
      id: i % 10 ? name.toLowerCase().replaceAll(' ', '-') : `piece-of-${i}`,
      name,
      type: own ? 'custom' : kinds[i % 6]!,
      position: [x0 + 0.5 + (i % 5) / 3, y0 + 0.5 + (i % 7) / 3],
      rotation: (i % 4) * 90,
      ...(place && { floor: place.id }),
      ...(own && { parts: [{ shape: 'box', size: [0.3, 0.2, 0.4], at: [0, 0, 0], surface: 'wood' }] }),
    })
  }
  large.lines = Array.from({ length: 90 }, (_, i) => ({
    id: `cable-to-${words[i % 7]!.toLowerCase()}-${i}`,
    name: `Cable to ${words[i % 7]} ${i}`,
    type: (['power', 'cold', 'network'] as const)[i % 3]!,
    state: 'guessed' as const,
    floor: large.floors[i % 2]!.id,
    path: [
      [1, 0, 0.3],
      [1, 0, 2.3],
      [4, 0, 2.3],
    ],
  }))
  return large
}

test('a large house tells its things as ids by type, room by room', () => {
  const large = largeHouse()
  expect(validateHouse(large)).toEqual([])
  const plan = planText(large)
  expect(plan.length).toBeLessThan(20_000)
  expect(plan).toStartWith('A large house, in short: ')
  // Every id is there, as itself or between two others.
  const kitchen = plan.split('\n').findIndex((line) => line.startsWith('- kitchen '))
  const inKitchen = plan.split('\n')[kitchen + 1]!
  expect(inKitchen).toContain('; fridge; roundtable: kitchen-table; chair: kitchen-chair-1 to kitchen-chair-2')
  for (const { id } of large.objects.filter((o) => o.type === 'custom')) expect(plan).toContain(id)
  // The name where the id doesn't say it, never the place.
  expect(plan).toMatch(/piece-of-10 "Small milk churn 10"/)
  expect(plan).not.toContain('"Blue cuckoo clock 1"')
  expect(plan).not.toContain('sofa (4.44')
  // Rooms, walls and openings are as in a small one.
  for (const start of ['living', 'g-south', 'kitchen-window', 'front-door', 'roof main-roof', 'zone terrace'])
    expect(lineOf(plan, start)).toBe(lineOf(planText(house), start))
  const noted = largeHouse()
  noted.objects.find((o) => o.id === 'sofa')!.note = 'from Rome'
  expect(planText(noted)).toContain('sofa (has a note)')
})

test('what the plan of a large house says about looking things up is so', async () => {
  const large = largeHouse()
  const [tool] = createTools(new HouseStore({ original: large }))
  const run = async (code: string) =>
    ((await tool!.handler({ label: 'x', code })) as { text: string }[]).map(({ text }) => text).join('\n')
  const [first] = planText(large).split('\n')
  const [, inRoom, out] = /house\.objects\.filter\((.*?roomId)\).*?, (\(o\) => !o\.floor) /.exec(first!)!
  expect(
    JSON.parse(await run('const {x, y, faces, size, room} = house.get("sofa"); return {x, y, faces, size, room}')),
  ).toEqual({ x: 4.44, y: 3.9, faces: 'west', size: [2.1, 0.95, 0.85], room: 'living' })
  expect(
    await run(`const roomId = "living"
      const list = house.objects.filter(${inRoom})
      return list.length === house.get(roomId).objects.length && list.every((o) => o.x !== undefined)`),
  ).toBe('true')
  expect(await run(`return house.objects.filter(${out}).some((o) => o.id === "snowman")`)).toBe('true')
  expect(await run('return house.text("living")')).toContain('sofa (4.44, 3.9) faces west')
  expect(await run('return house.text("outside")')).toContain('snowman (3, -5)')
  expect(await run('return house.text("kitchen-window")')).toContain('panes 2, shutters #4f7a5a')
})

test('one that is still far too long counts what is outside', () => {
  const huge = largeHouse(3)
  const plan = planText(huge)
  expect(plan).toContain('Outside (all of it: house.text("outside")):')
  expect(plan).toMatch(/^- \d+ x custom: .* and \d+ more$/m)
  expect(plan).toContain('(their ways: house.text(id) or house.lines)')
  // What is in the rooms still has every id.
  for (const { id } of huge.objects.filter((o) => o.floor && o.type === 'custom')) expect(plan).toContain(id)
})

test('the plan of a small house has everything at its place', () => {
  expect(planText(house)).toMatchSnapshot()
})
