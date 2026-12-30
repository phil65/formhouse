import { expect, setDefaultTimeout, test } from 'bun:test'
import { createTools } from '../src/agent/tools'
import { HouseStore } from '../src/index'
import { growHouse, growPlan } from '../src/scenery'
import { tryPlan } from '../src/scenery/plans/try'
import { shellHouse } from './homes'

setDefaultTimeout(60_000)

/** A home of one bedroom. */
function setup(options: { timeout?: number } = {}, id = 'bedroom') {
  const house = shellHouse(4, 4, 1)
  Object.assign(house.floors[0]!.rooms[0]!, { id })
  const store = new HouseStore({ original: house })
  const [tool] = createTools(store, undefined, { props: () => null, ...options })
  const run = async (code: string) =>
    ((await tool!.handler({ label: 'x', code })) as { text?: string }[]).map(({ text }) => text).join('\n')
  return { store, run }
}

test('a plan is told as growPlan would make it, and the house stays as it is', async () => {
  const { store, run } = setup()
  const before = store.house
  const wishes = { people: 4, area: 130, storeys: 2, seed: 3 }
  const seen = JSON.parse(await run(`return tryPlan(${JSON.stringify(wishes)})`))
  expect(seen).toEqual(tryPlan(wishes))
  expect(store.house).toBe(before)
  const { house } = growPlan(wishes)
  expect(seen.rooms.map(({ id }: { id: string }) => id)).toEqual(house!.floors.flatMap((f) => f.rooms.map((r) => r.id)))
})

test('it knows which rooms are behind others, and where their windows look', () => {
  // Drawn in the trial of 2026-12-30: with this seed a bedroom is behind the living room.
  const plans = Array.from({ length: 10 }, (_, i) =>
    tryPlan({ bedrooms: 4, area: 140, rooms: ['dining', 'study'], street: 'west', seed: i + 1 }),
  )
  const rooms = plans.flatMap((plan) => plan.rooms)
  const behind = rooms.filter(({ through }) => through.length)
  expect(behind.length).toBeGreaterThan(0)
  expect(rooms.some(({ id, through }) => /^(bedroom|children)/.test(id) && through.length)).toBe(true)
  for (const { rooms: own } of plans) {
    const ids = own.map(({ id }) => id)
    for (const { id, through } of own) {
      for (const one of through) expect(ids).toContain(one)
      expect(through).not.toContain(id)
      expect(through).not.toContain(ids[0]!)
    }
    // Living rooms, kitchens and bedrooms have daylight in every plan.
    for (const { id, windows } of own)
      if (/^(living|kitchen|bedroom|children)/.test(id)) expect(windows.length).toBeGreaterThan(0)
  }
})

test('wishes no plan fits are an error a program can catch', async () => {
  const { run } = setup()
  expect(await run('try { tryPlan({area: 8}) } catch (error) { return error.message }')).toContain('area')
  await expect(run('tryPlan({aera: 90})')).rejects.toThrow('line 1')
})

test('a loop over tryPlan finds a plan with all beds at the hall', async () => {
  const { store, run } = setup()
  // With the first of these seeds a bedroom is behind another room, so the loop has something to look for.
  const wishes: Parameters<typeof tryPlan>[0] = { bedrooms: 4, area: 140, rooms: ['dining', 'study'] }
  await run(`
    const wishes = ${JSON.stringify(wishes)}
    const beds = (seed) => tryPlan({...wishes, seed}).rooms.filter((r) => /^(bedroom|children)/.test(r.id) && r.through.length).length
    let seed = 4
    while (beds(seed) && seed < 14) seed++
    return growPlan({...wishes, seed})
  `)
  const plans = Array.from({ length: 11 }, (_, i) => tryPlan({ ...wishes, seed: i + 4 }).rooms)
  const isFine = (rooms: (typeof plans)[number]) =>
    rooms.every(({ id, through }) => !/^(bedroom|children)/.test(id) || !through.length)
  expect(isFine(plans[0]!)).toBe(false)
  const ids = store.house.floors.flatMap((floor) => floor.rooms.map(({ id }) => id))
  expect(ids).toEqual(plans.find(isFine)!.map(({ id }) => id))
})

test('each seed of a room is told as it is furnished', async () => {
  const { run } = setup()
  const texts: string[] = JSON.parse(
    await run('return [1, 2, 3, 4, 5, 6].map((seed) => tryRoom("bedroom", {from: "bedroom", seed}).text)'),
  )
  expect(new Set(texts).size).toBe(6)
  for (const text of texts) expect(text).toContain('bed')
})

test('a loop over plans ends at the time limit', async () => {
  const { run } = setup({ timeout: 500 })
  const began = performance.now()
  await expect(run('for (let seed = 1; seed < 300; seed++) tryPlan({area: 110, seed})')).rejects.toThrow('stopped')
  expect(performance.now() - began).toBeLessThan(10_000)
})

test('a room called garden is told as a room', async () => {
  const { run } = setup({}, 'garden')
  expect(await run('return tryRoom("garden", {from: "bedroom", seed: 1}).text')).toContain('garden.bed')
})

test('the program of a house looks at plans, too', async () => {
  const text = (body: string) => `export default function () { ${body} }`
  const grow = (body: string) =>
    growHouse({ from: 'x.house.ts' }, { styleOf: () => text(body), inside: false } as never)
  const { house, problems } = await grow(
    'let seed = 1; while (tryPlan({area: 90, seed}).problems.length) seed++; growPlan({area: 90, seed})',
  )
  expect(problems).toEqual([])
  expect(house!.floors[0]!.rooms.length).toBeGreaterThan(3)
})
