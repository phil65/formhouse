import { expect, setDefaultTimeout, test } from 'bun:test'
import { createTools } from '../src/agent/tools'
import { HouseStore, roomThrough, roomWindows } from '../src/index'
import { growHouse, growPlan } from '../src/scenery'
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

test('mark and back try a plan as growPlan makes it, and the house stays as it is', async () => {
  const { store, run } = setup()
  const before = store.house
  const wishes = { people: 4, area: 130, storeys: 2, seed: 3 }
  const seen = JSON.parse(
    await run(`
      const start = mark()
      growPlan(${JSON.stringify(wishes)})
      const out = {
        rooms: house.rooms.map(({id, floor, area, size, windows, through}) => ({id, floor, area, size, windows, through})),
        problems: problems(),
      }
      back(start)
      return out
    `),
  )
  expect(store.house).toBe(before)
  expect(store.history).toEqual([])
  const { house, problems } = growPlan(wishes)
  expect(seen.rooms.map(({ id }: { id: string }) => id)).toEqual(house!.floors.flatMap((f) => f.rooms.map((r) => r.id)))
  expect(seen.problems).toEqual(problems.map(({ message }) => message))
})

test('house.rooms knows which rooms are behind others, and where their windows look', () => {
  // Drawn in the trial of 2026-12-30: with this seed a bedroom is behind the living room.
  const plans = Array.from({ length: 10 }, (_, i) => {
    const house = growPlan({ bedrooms: 4, area: 140, rooms: ['dining', 'study'], street: 'west', seed: i + 1 }).house!
    return {
      rooms: house.floors.flatMap((floor) =>
        floor.rooms.map((room) => ({
          id: room.id,
          through: roomThrough(house, room.id),
          windows: roomWindows(house, room.id),
        })),
      ),
    }
  })
  const rooms = plans.flatMap((plan) => plan.rooms)
  const behind = rooms.filter(({ through }) => through?.length)
  expect(behind.length).toBeGreaterThan(0)
  expect(rooms.some(({ id, through }) => /^(bedroom|children)/.test(id) && through?.length)).toBe(true)
  for (const { rooms: own } of plans) {
    const ids = own.map(({ id }) => id)
    for (const { id, through } of own) {
      expect(through).toBeDefined()
      for (const one of through!) expect(ids).toContain(one)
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
  expect(
    await run('const m = mark(); try { growPlan({area: 8}) } catch (error) { back(m); return error.message }'),
  ).toContain('area')
  await expect(run('growPlan({aera: 90})')).rejects.toThrow('line 1')
})

test('a loop over mark and back finds a plan with all beds at the hall', async () => {
  const { store, run } = setup()
  // With the first of these seeds a bedroom is behind another room, so the loop has something to look for.
  const wishes: Parameters<typeof growPlan>[0] = { bedrooms: 4, area: 140, rooms: ['dining', 'study'] }
  await run(`
    const wishes = ${JSON.stringify(wishes)}
    const start = mark()
    for (let seed = 4; seed <= 14; seed++) {
      growPlan({...wishes, seed})
      if (!house.rooms.some((r) => /^(bedroom|children)/.test(r.id) && r.through?.length)) return house.rooms.map((r) => r.id)
      if (seed < 14) back(start)
    }
  `)
  const plans = Array.from({ length: 11 }, (_, i) => {
    const house = growPlan({ ...wishes, seed: i + 4 }).house!
    return house.floors.flatMap((f) => f.rooms.map((r) => ({ id: r.id, through: roomThrough(house, r.id) })))
  })
  const isFine = (rooms: (typeof plans)[number]) =>
    rooms.every(({ id, through }) => !/^(bedroom|children)/.test(id) || !through?.length)
  expect(isFine(plans[0]!)).toBe(false)
  const ids = store.house.floors.flatMap((floor) => floor.rooms.map(({ id }) => id))
  expect(ids).toEqual(plans.find(isFine)!.map(({ id }) => id))
})

test('each seed of a room is told as it is furnished', async () => {
  const { run } = setup()
  const texts: string[] = JSON.parse(
    await run(`
      const start = mark()
      return [1, 2, 3, 4, 5, 6].map((seed) => {
        set("bedroom", {from: "bedroom", seed})
        furnish("bedroom")
        const text = house.text("bedroom")
        back(start)
        return text
      })
    `),
  )
  expect(new Set(texts).size).toBe(6)
  for (const text of texts) expect(text).toContain('bed')
})

test('a loop over plans ends at the time limit', async () => {
  const { run } = setup({ timeout: 500 })
  const began = performance.now()
  await expect(
    run('const m = mark(); for (let seed = 1; seed < 300; seed++) { growPlan({area: 110, seed}); back(m) }'),
  ).rejects.toThrow('stopped')
  expect(performance.now() - began).toBeLessThan(10_000)
})

test('a room called garden is told as a room', async () => {
  const { run } = setup({}, 'garden')
  expect(
    await run(
      'const m = mark(); set("garden", {from: "bedroom", seed: 1}); furnish("garden"); const t = house.text("garden"); back(m); return t',
    ),
  ).toContain('garden.bed')
})

test('the program of a house tries plans with mark and back, too', async () => {
  const text = (body: string) => `export default function () { ${body} }`
  const grow = (body: string) =>
    growHouse({ from: 'x.house.ts' }, { styleOf: () => text(body), inside: false } as never)
  const { house, problems } = await grow(`
    const start = mark()
    for (let seed = 1; seed <= 10; seed++) {
      growPlan({area: 90, seed})
      if (!problems().length && !house.rooms.some((r) => r.through?.length)) break
      if (seed < 10) back(start)
    }
  `)
  expect(problems).toEqual([])
  expect(house!.floors[0]!.rooms.length).toBeGreaterThan(3)
  expect(JSON.stringify((await grow('furnish()')).problems)).toContain('furnish')
})

test('growPlan inside mark/back does not inherit furniture from the previous house, and plan problems stay in the next call', async () => {
  const { run } = setup({}, 'living')
  await run('set("living", {from: "living", seed: 1})')
  const wishes = { people: 2, area: 80, rooms: ['study' as const], sizes: { living: 40, study: 20 }, seed: 1 }
  const direct = growPlan(wishes)
  expect(direct.house).toBeDefined()
  expect(direct.problems.length).toBeGreaterThan(0)
  const inside = JSON.parse(
    await run(`
      const m = mark()
      growPlan(${JSON.stringify(wishes)})
      const out = {objects: house.objects.length, problems: problems()}
      back(m)
      return out
    `),
  )
  // Old living room furniture did not leak into the tried plan.
  expect(inside.objects).toBe(0)
  expect(inside.problems).toEqual(direct.problems.map(({ message }) => message))

  // Plan warnings remain visible when the next program asks for problems() without making edits.
  await run(`growPlan(${JSON.stringify(wishes)})`)
  const nextProblems = JSON.parse(await run('return problems({kind: "plan"})'))
  expect(nextProblems).toEqual(direct.problems.map(({ message }) => message))
})

test('house.text("garden") describes the outside when only a zone is called garden', async () => {
  const { run } = setup()
  await run('add("zone", {id: "garden", outline: [[0, -4], [4, -4], [4, -1], [0, -1]], surface: "grass"})')
  const text = await run('return house.text("garden")')
  expect(text).toContain('Scene:')
  expect(text).toContain('Outside:')
})
