import { expect, setDefaultTimeout, test } from 'bun:test'
import { skills } from '../src/agent/guides'
import { createTools } from '../src/agent/tools'
import { emptySpot, fillProps, freeFloor, HouseStore } from '../src/index'
import type { WrittenHouse } from '../src/house/props'
import { shellHouse } from './homes'

/** One room of 6 by 5 m with a door, which a living room fills quickly. */
function home(seed?: number): WrittenHouse {
  const house = shellHouse(6, 5, 1)
  const [room] = house.floors[0]!.rooms
  Object.assign(room!, { id: 'big' }, seed !== undefined && { from: 'living', seed })
  return house
}

setDefaultTimeout(60_000)

const BROKEN = 'export default function () { throw new Error("no such luck") }'

function setup(files: Record<string, string> = {}, options: { timeout?: number } = {}) {
  const store = new HouseStore({ original: home() })
  const reads: string[] = []
  const props = (name: string) => (reads.push(name), files[name] ?? null)
  const [tool] = createTools(store, undefined, { props, ...options })
  const run = async (code: string) =>
    ((await tool!.handler({ label: 'x', code })) as { text?: string }[]).map(({ text }) => text).join('\n')
  return { store, reads, run }
}
const TRIES = `[1, 2, 3].map((seed) => tryRoom("big", {from: "living", seed}))`

test('a room is tried as it would be furnished, and the house stays as it is', async () => {
  const { store, run } = setup()
  const before = store.house
  const seen = JSON.parse(await run(`return ${TRIES}`)) as Record<string, unknown>[]
  const direct = await Promise.all(
    [1, 2, 3].map(async (seed) => {
      const { house } = await fillProps(home(seed), {})
      return {
        things: house.objects.map(({ id }) => id),
        freeFloor: freeFloor(house, 'big'),
        emptySpot: emptySpot(house, 'big'),
      }
    }),
  )
  expect(seen).toMatchObject(direct)
  // They do differ.
  expect(new Set(seen.map(({ things }) => String(things))).size).toBeGreaterThan(1)
  expect(store.house).toBe(before)
})

test('the example of the guide takes the best of its seeds', async () => {
  const { store, run } = setup()
  const { body } = skills().find(({ name }) => name === 'rooms')!
  const [, example] = /the widest free spot:\n([^]*?return rooms\n)/.exec(body)!
  const text = await run(example!.replaceAll('"living", {', '"big", {').replace('<= 10', '<= 4'))
  const rooms = JSON.parse(text.split('\n').find((line) => line.startsWith('['))!) as {
    seed: number
    emptySpot: number
  }[]
  expect(rooms[0]!.emptySpot).toBe(Math.max(...rooms.map((one) => one.emptySpot)))
  expect(store.house.floors[0]!.rooms[0]).toMatchObject({ from: 'living', seed: rooms[0]!.seed })
  expect(text).not.toContain('several seeds')
})

test('it is tried in the house as the program has it by then', async () => {
  const { run } = setup()
  const things = `tryRoom("big", {from: "living", seed: 1})`
  const [empty, full] = JSON.parse(
    await run(`const empty = ${things}
      const id = add("wardrobe", {at: [3, 2.5], floor: "floor-0"})
      const full = ${things}
      remove(id)
      return [empty, full]`).then((text) => text.split('\n').find((line) => line.startsWith('['))!),
  ) as [object, object]
  // A wardrobe in the middle of the room.
  expect(full).not.toEqual(empty)
})

test('what is wrong is an error at its line that a program can catch', async () => {
  const { store, run } = setup({ 'broken.room.ts': BROKEN })
  const wrong = (call: string) => run(`return ${call}`).catch(String)
  expect(await wrong('tryRoom("big")')).toContain('the fields are missing, as in tryRoom("big", {from: "living"')
  expect(await wrong('tryRoom("big", {name: "Den"})')).toContain('nothing furnishes "big"')
  expect(await wrong('tryRoom("big", {from: "living", seeds: 2})')).toContain('did you mean "seed"?')
  expect(await wrong('tryRoom("attic", {from: "living"})')).toContain('attic')
  expect(await wrong('tryRoom("big", {from: "broken.room.ts"})')).toMatch(/line 1.*"broken.room.ts".*no such luck/)
  expect(await run('try { tryRoom("big", {from: "broken.room.ts"}) } catch { return "caught" }')).toContain('caught')
  expect(store.isOriginal).toBe(true)
})

// Room files: one with a sofa for which there is never a place, and one that goes by what the room is called.
const LEAVES = `export default () => ({ things: [thing('sofa', { from: 'sofa', place: [] })] })`
const NAMED = `export default ({ name, zones }) => ({
  things: [thing(name === 'Den' ? 'bench' : 'sofa', { from: 'sofa', place: zones[0].walls.map(({ place }) => ({ ...place, along: 0.5, clear: 0.5 })) })],
})`

test('what had no place is a problem, and things of others are not its own', async () => {
  const { store, reads, run } = setup({ 'leaves.room.ts': LEAVES, 'named.room.ts': NAMED })
  const left = JSON.parse(await run('return [1, 2].map((seed) => tryRoom("big", {from: "leaves.room.ts", seed}))'))
  expect(left).toMatchObject([{ things: [] }, { things: [] }])
  expect(left[1].problems.join()).toContain('there was no room for sofa')
  // Read once, however many seeds.
  expect(reads.filter((name) => name === 'leaves.room.ts')).toHaveLength(1)

  await run(
    'add("plant", {id: "big.saved", at: [1, 1], floor: "floor-0"}); set("big", {from: "named.room.ts", seed: 1})',
  )
  const things = JSON.parse(await run('return tryRoom("big", {seed: 1}).things'))
  expect(things).toEqual(['big.sofa'])
  // Its file knows what it is called.
  const text = await run('set("big", {name: "Den"}); return tryRoom("big", {seed: 1}).things')
  expect(text).toContain('["big.bench"]')
  expect(store.house.objects.map(({ id }) => id)).toEqual(['big.saved'])
})

test('a wrong seed stays wrong after a right one', async () => {
  const code = 'tryRoom("big", {from: "living", seed: null}); return tryRoom("big", {from: "living", seed: NaN})'
  expect(await setup().run(code).catch(String)).toContain('seed must be')
})

test('several seeds set one after the other are told: only the last one is furnished', async () => {
  const set = (seed: number) => `set("big", {from: "living", seed: ${seed}})`
  const said = 'This program gave "big" several seeds'
  expect(await setup().run(`${set(1)}\nconst n = house.objects.length\n${set(2)}\nreturn n`)).toContain(said)
  expect(await setup().run(`${set(2)}\nset("big", {seed: 2})`)).not.toContain(said)
  expect(await setup().run(`${TRIES}\n${set(3)}`)).not.toContain(said)
  const edited = (seed: number) => `edit([{op: "set", id: "big", item: {from: "living", seed: ${seed}}}])`
  expect(await setup().run(`${edited(1)}\n${edited(2)}`)).toContain(said)
})

test('a file that is read forever ends with the program', async () => {
  const store = new HouseStore({ original: home() })
  const props = () => new Promise<string>(() => {})
  const [tool] = createTools(store, undefined, { props, timeout: 300 })
  const slow = '{from: "slow.room.ts", seed: 1}'
  // Also where the house itself names it by then: that is not read again without a limit.
  for (const code of [`return tryRoom("big", ${slow})`, `set("big", ${slow}); return tryRoom("big", {seed: 2})`])
    expect(await Promise.resolve(tool!.handler({ label: 'x', code })).catch(String)).toContain('Nothing was changed')
})

test('only where rooms come from files', async () => {
  const [tool] = createTools(new HouseStore({ original: home() }))
  expect(await Promise.resolve(tool!.handler({ label: 'x', code: 'return typeof tryRoom' })).then(JSON.stringify)).toContain('undefined') // prettier-ignore
})
