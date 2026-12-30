/* eslint-disable @typescript-eslint/no-explicit-any -- tool results have no fixed type */
import { expect, test } from 'bun:test'
import { createTools, describeHouse, type ViewTarget } from '../src/agent/index'
import { guideText } from '../src/agent/guides'
import { planText } from '../src/agent/plan'
import { blankHouse } from '../src/house/blank'
import { HouseStore } from '../src/house/store'

const FENCE = `export const options = { posts: { type: 'integer', minimum: 2, maximum: 30, default: 4 } } as const
const APART = 2
export default function fence({ posts }) {
  return { things: Array.from({ length: posts }, (_, i) => thing('post-' + (i + 1), { at: [i * APART, 0], parts: [{ name: 'pole', shape: 'box', size: [0.1, 0.1, 1.2], surface: 'wood' }] })) }
}`

function setup() {
  const blank = blankHouse('A house', { floor: 'Ground floor', room: 'Room' })
  const store = new HouseStore({ original: { ...blank, scene: { ...blank.scene, plot: [-60, -60, 60, 60] } } })
  const looked: ViewTarget[] = []
  const view = {
    current: () => ({ view: 'outside' as const }),
    selected: () => null,
    show: () => undefined,
    capture: (target: ViewTarget) => {
      looked.push(target)
      return Promise.resolve('data:image/png;base64,AAAA')
    },
  }
  const tools = createTools(store, view, {})
  const call = async (name: string, args: object) =>
    (await tools.find((one) => one.name === name)!.handler(args as any)) as any
  const run = async (code: string) => (await call('run', { code, label: 'x' }))[0].text as string
  return { store, run, call, looked }
}
const make = `build("fence", {at: [10, 10], code: ${JSON.stringify(FENCE)}})`

test('an agent makes one, and another one changes it with a line', async () => {
  const { store, run, call } = setup()
  expect(await run(`return ${make}.things`)).toContain('fence.post-4')
  expect(store.house.objects.map(({ position }) => position[0])).toEqual([10, 12, 14, 16])
  // What the plan says is enough to do it.
  for (const text of [planText(store.house), describeHouse(store.house)])
    expect(text).toContain('Build "fence": 4 things ("fence.…") made by one program; options: "posts": 4 (2 to 30)')
  await run('set("fence", {options: {posts: 6}})')
  expect(store.house.objects).toHaveLength(6)
  expect(await run('return build("fence").code')).toContain('const APART = 2')
  await run('build("fence", {code: build("fence").code.replace("APART = 2", "APART = 3")})')
  expect(store.house.objects[1]!.position).toEqual([13, 10])
  expect(store.house.builds![0]!.options).toEqual({ posts: 6 })
  // Each of them is one step.
  await call('undo', {})
  expect(store.house.objects[1]!.position).toEqual([12, 10])
})

test('several steps of one program, on what the ones before have made', async () => {
  const { store, run } = setup()
  await run(`${make}
set("fence.post-1", {name: "The first"})
set("fence", {options: {posts: 5}, at: [20, 10]})
set("fence", {options: {posts: 3}})`)
  expect(store.house.objects.map(({ id, position }) => [id, position[0]])).toEqual([['fence.post-1', 20], ['fence.post-2', 22], ['fence.post-3', 24]]) // prettier-ignore
  expect(store.house.objects[0]!.name).toBe('The first')
})

test('what was tried and taken back does not come back with it', async () => {
  const { store, run } = setup()
  await run(make)
  await run(
    `const m = mark(); set("scene", {season: "winter"}); set("fence", {at: [1, 0]}); back(m); set("fence", {at: [1, 0]})`,
  )
  expect(store.house.scene.season).toBe('summer')
  expect(store.house.objects[0]!.position).toEqual([1, 0])
})

test('its id stands for all its things', async () => {
  const { store, run, looked } = setup()
  await run(make)
  await run('look("fence")')
  expect(JSON.stringify(looked.at(-1))).toContain('fence.post-4')
  await run('set("fence", {note: "from grandfather"})')
  expect(store.house.objects.every(({ note }) => note === 'from grandfather')).toBe(true)
  await run('remove("fence")')
  expect([store.house.objects, store.house.builds]).toEqual([[], undefined])
})

test('mistakes have the line, can be caught and change nothing', async () => {
  const { store, run } = setup()
  await expect(run(`build("fence", {code: "export default function () {\\n return { things: [thing('a b', {})] }\\n}"})`)).rejects.toThrow(/Nothing was changed.*line 2.*letters, digits/s) // prettier-ignore
  await expect(run('build("fence", {options: {posts: 3}})')).rejects.toThrow('A new one needs code')
  await run(make)
  await expect(run('set("fence", {options: {posts: 99}})')).rejects.toThrow('2 to 30')
  expect(await run('try { set("fence", {options: {post: 3}}) } catch (e) { return e.message }')).toContain('did you mean "posts"') // prettier-ignore
  expect(store.house.objects).toHaveLength(4)
})

test('what somebody has changed by hand is read with it, and told when it goes along', async () => {
  const { run } = setup()
  await run(make)
  await run('set("fence.post-4", {at: [17, 10], name: "The last"}); remove("fence.post-1")')
  expect(JSON.parse(await run('return build("fence").byHand'))).toEqual({
    'post-1': 'none',
    'post-4': { name: 'The last', move: [1, 0] },
  })
  const said = await run('build("fence", {code: build("fence").code.replace("APART = 2", "APART = 3")})')
  expect(said).toContain(
    'fence.post-4 from [17, 10] to [20, 10]. If it is to stay where it was: set("fence.post-4", {at: [17, 10]})',
  )
  // Whoever moves all of it knows.
  expect(await run('set("fence", {at: [0, 0]})')).not.toContain('went along')
})

test('changes by hand that have nothing to hold on to are told', async () => {
  const { run } = setup()
  await run(make)
  await run('set("fence.post-4", {name: "The last"})')
  expect(await run('set("fence", {options: {posts: 3}})')).toContain(
    'Changed by hand in "fence", but not there now: post-4',
  )
  expect(await run('set("fence", {options: {posts: 4}}); return house.get("fence.post-4").name')).toContain('The last')
})

test('the program in the guide does what the guide says', async () => {
  const { store, run } = setup()
  const guide = guideText('builds')
  const code = /^build\("market"[^]*?^}`}\)$/m.exec(guide)![0]
  const said = await run(code)
  expect(said).not.toContain('Check these')
  expect(store.house.objects.map(({ id }) => id)).toEqual([1, 2, 3, 4, 5].map((n) => `market.stall-${n}`).concat('market.bench')) // prettier-ignore
  for (const [line] of guide.matchAll(/(?:set|build)\("market(?:-2)?", \{(?:options|code: build|like)[^\n]*?\}\)/g))
    await run(line)
  expect(store.house.builds!.map(({ id, options }) => [id, options])).toEqual([['market', { stalls: 8 }], ['market-2', { stalls: 3 }]]) // prettier-ignore
  expect(store.house.sources!['market.build.ts']).toContain('APART = 4')
})
