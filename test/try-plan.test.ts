import { expect, setDefaultTimeout, test } from 'bun:test'
import { skills } from '../src/agent/guides'
import { MOST_QUESTIONS } from '../src/agent/judge'
import { createTools } from '../src/agent/tools'
import { HouseStore } from '../src/index'
import { type Decide, growHouse, growPlan } from '../src/scenery'
import { tryPlan } from '../src/scenery/plans/try'
import { shellHouse } from './homes'

setDefaultTimeout(60_000)

type Asked = Parameters<Decide>[0]
/** A home of one bedroom, and a model that answers as it is told to. */
function setup(
  answer?: (asked: Asked, count: number) => Awaited<ReturnType<Decide>>['answers'][string],
  options: { timeout?: number; active?: () => boolean } = {},
  id = 'bedroom',
) {
  const house = shellHouse(4, 4, 1)
  Object.assign(house.floors[0]!.rooms[0]!, { id })
  const store = new HouseStore({ original: house })
  const asked: Asked[] = []
  const decide: Decide = async (request) => {
    asked.push(request)
    return { answers: { it: answer!(request, asked.length) } }
  }
  const [tool] = createTools(store, undefined, { props: () => null, ...(answer && { decide }), ...options })
  const run = async (code: string) =>
    ((await tool!.handler({ label: 'x', code })) as { text?: string }[]).map(({ text }) => text).join('\n')
  return { store, asked, run }
}
const example = (title: string) => {
  const { body } = skills().find(({ name }) => name === 'rooms')!
  return body.split(`${title}:\n`)[1]!.split(/\nExample|\n\nStandard/)[0]!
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

test('the example of the guide finds a plan with all beds at the hall', async () => {
  const { store, run } = setup()
  await run(example('walks through a room to get to bed'))
  const ids = store.house.floors.flatMap((floor) => floor.rooms.map(({ id }) => id))
  expect(ids).toContain('study')
})

test('the one the model likes best: the example of the guide', async () => {
  const { store, asked, run } = setup((_, count) => ({ type: 'noul', noul: count === 3 ? 0.9 : 0.2 }))
  const text = await run(example('and the one a model likes best'))
  expect(text).toContain('"score":0.9')
  expect(asked).toHaveLength(6)
  expect(new Set(asked.map(({ state }) => state)).size).toBe(6)
  // What stands in the room, not only that there is one.
  expect(asked[0]!.state).toContain('bed')
  expect(store.house.floors[0]!.rooms[0]).toMatchObject({ from: 'bedroom', seed: 3 })
})

test('a choice is one of its names, and data is asked about as well as text', async () => {
  const { asked, run } = setup(() => ({ type: 'choice', choice: 'b', probabilities: { a: 0.3, b: 0.7 } }))
  expect(await run('return judge({rooms: 3}, "Which is it?", {a: "small", b: "large"})')).toContain('b')
  expect(asked[0]).toEqual({
    state: '{"rooms":3}',
    questions: { it: { type: 'choice', instructions: 'Which is it?', criteria: { a: 'small', b: 'large' } } },
  })
})

test('the same is asked once, and a loop without an end stops', async () => {
  const { asked, run } = setup(() => ({ type: 'noul', noul: 0.1 }))
  await run('for (let i = 0; i < 5; i++) judge("a room", "It is nice.")')
  expect(asked).toHaveLength(1)
  await expect(run('let i = 0; while (judge("room " + i++, "It is nice.") < 0.5) {}')).rejects.toThrow(
    'Give the loop an end',
  )
  expect(asked).toHaveLength(1 + MOST_QUESTIONS)
})

test('what got no answer is not asked and paid for again when the program runs again', async () => {
  const { asked, run, store } = setup(() => ({ type: 'refusal' }))
  // The room is furnished for the first time, so the program runs twice.
  await run(`set("bedroom", {from: "bedroom", seed: 2})
    try { judge("a room", "It is nice.") } catch {}
    return house.objects.length`)
  expect(store.house.floors[0]!.rooms[0]).toMatchObject({ from: 'bedroom', seed: 2 })
  expect(asked).toHaveLength(1)
})

test('what makes no question counts for nothing, and the same said otherwise is the same', async () => {
  const { asked, run } = setup(() => ({ type: 'noul', noul: 0.7 }))
  const code = `for (let i = 0; i < 50; i++) try { judge("", "It is nice.") } catch {}
    judge({a: 1}, "It is nice.")
    judge('{"a":1}', "It is nice.", undefined)
    judge({a: NaN}, "It is nice.")
    return judge({a: "NaN"}, "It is nice.")`
  expect(await run(code)).toContain('0.7')
  expect(asked.map(({ state }) => state)).toEqual(['{"a":1}', '{"a":null}', '{"a":"NaN"}'])
})

test('nobody is asked any more once the person has opened another house', async () => {
  let isOpen = true
  const { asked, run } = setup(() => ((isOpen = false), { type: 'noul', noul: 0.1 }), { active: () => isOpen })
  await expect(run('for (let i = 0; i < 9; i++) judge("room " + i, "It is nice.")')).rejects.toThrow('another house')
  expect(asked).toHaveLength(1)
})

test('probabilities that are none leave the choice as it is', async () => {
  const { run } = setup(() => ({ type: 'choice', choice: 'b', probabilities: { a: 0, b: 0 } }))
  expect(await run('return judge("x", "Which?", {a: "one", b: "two"})')).toContain('b')
})

test('a loop over plans ends at the time limit', async () => {
  const { run } = setup(undefined, { timeout: 500 })
  const began = performance.now()
  await expect(run('for (let seed = 1; seed < 300; seed++) tryPlan({area: 110, seed})')).rejects.toThrow('stopped')
  expect(performance.now() - began).toBeLessThan(10_000)
})

test('a room called garden is told as a room', async () => {
  const { run } = setup(undefined, {}, 'garden')
  expect(await run('return tryRoom("garden", {from: "bedroom", seed: 1}).text')).toContain('garden.bed')
})

test('the program of a house looks at plans, too, and asks nobody', async () => {
  const text = (body: string) => `export default function () { ${body} }`
  const grow = (body: string) =>
    growHouse({ from: 'x.house.ts' }, { styleOf: () => text(body), inside: false } as never)
  const { house, problems } = await grow(
    'let seed = 1; while (tryPlan({area: 90, seed}).problems.length) seed++; growPlan({area: 90, seed})',
  )
  expect(problems).toEqual([])
  expect(house!.floors[0]!.rooms.length).toBeGreaterThan(3)
  expect(JSON.stringify((await grow('judge("x", "y")')).problems)).toContain('judge')
})

test('what can not be asked says why', async () => {
  const wrong = (run: (code: string) => Promise<string>, call: string) => run(`return ${call}`).catch(String)
  expect(await wrong(setup().run, 'judge("a room", "It is nice.")')).toContain('no decision model')
  const { asked, run } = setup(() => ({ type: 'refusal', noul: 0.9 }))
  expect(await wrong(run, 'judge("a room")')).toContain('the statement is missing')
  expect(await wrong(run, 'judge(undefined, "It is nice.")')).toContain('nothing to judge')
  expect(await wrong(run, 'judge("a room", "Which?", {a: "one"})')).toContain('two or more names')
  expect(asked).toHaveLength(0)
  expect(await wrong(run, 'judge("a room", "It is nice.")')).toContain('gave no answer')
})
