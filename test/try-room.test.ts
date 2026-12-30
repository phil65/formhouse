import { expect, setDefaultTimeout, test } from 'bun:test'
import { skills } from '../src/agent/guides'
import { createTools, type ViewControl } from '../src/agent/tools'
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

function setup(
  files: Record<string, string> = {},
  options: { timeout?: number; view?: ViewControl; onMoves?: () => void; onFilms?: () => void } = {},
) {
  const store = new HouseStore({ original: home() })
  const reads: string[] = []
  const props = (name: string) => (reads.push(name), files[name] ?? null)
  const { view, ...rest } = options
  const [tool] = createTools(store, view, { props, ...rest })
  const run = async (code: string) =>
    ((await tool!.handler({ label: 'x', code })) as { text?: string }[]).map(({ text }) => text).join('\n')
  return { store, reads, run }
}

const TRIES = `(() => {
  const start = mark(), out = []
  for (const seed of [1, 2, 3]) {
    set("big", {from: "living", seed})
    const things = furnish("big")
    out.push({things, freeFloor: freeFloor("big"), emptySpot: emptySpot("big")})
    back(start)
  }
  return out
})()`

test('mark, furnish and back try a room as it would be furnished, and the house stays as it is', async () => {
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
  expect(store.history).toEqual([])
})

test('the example of the guide takes the best of its seeds', async () => {
  const { store, run } = setup()
  const { body } = skills().find(({ name }) => name === 'rooms')!
  const [, example] = /the widest free spot:\n([^]*?return rooms\n)/.exec(body)!
  const text = await run(example!.replaceAll('("living"', '("big"').replace('<= 10', '<= 4'))
  const rooms = JSON.parse(text.split('\n').find((line) => line.startsWith('['))!) as {
    seed: number
    emptySpot: number
  }[]
  expect(rooms[0]!.emptySpot).toBe(Math.max(...rooms.map((one) => one.emptySpot)))
  expect(store.house.floors[0]!.rooms[0]).toMatchObject({ from: 'living', seed: rooms[0]!.seed })
  expect(text).not.toContain('several seeds')
})

test('a try can combine any edits, read furnished rooms and measures, and go back cleanly', async () => {
  const { store, run } = setup()
  const before = store.house
  const result = JSON.parse(
    await run(`
      const start = mark()
      const study = split("big", {side: "east", size: 2.5, name: "Study", from: "study"})
      set("big", {from: "living", seed: 1})
      const made = furnish()
      const out = {
        rooms: house.rooms.map((r) => ({id: r.id, size: r.size, through: r.through})),
        made: made.length,
        studyFree: freeFloor(study),
        bigSpot: emptySpot("big"),
        text: house.text(study),
        area: quantities().rooms.find((r) => r.id === study).floors,
      }
      back(start)
      return out
    `),
  )
  expect(result.rooms.map((r: { id: string }) => r.id)).toEqual(['big', 'study'])
  expect(result.made).toBeGreaterThan(2)
  expect(result.studyFree).toBeGreaterThan(0)
  expect(result.studyFree).toBeLessThan(1)
  expect(result.bigSpot).toBeGreaterThan(0)
  expect(result.text).toContain('study.')
  expect(store.house).toBe(before)
  expect(store.history).toEqual([])
})

test('back restores everything: house, changed, hints, patterns, films, moves, undo list and view', async () => {
  const seen: string[] = []
  const view: ViewControl = {
    current: () => ({ view: 'outside' }),
    selected: () => null,
    select: () => void seen.push('select'),
    show: () => void seen.push('show'),
    capture: async () => (seen.push('capture'), 'data:image/png;base64,AAAA'),
  }
  const { store, run } = setup(
    {},
    {
      view,
      onMoves: () => void seen.push('moves'),
      onFilms: () => void seen.push('films'),
    },
  )
  const before = store.house
  const text = await run(`
    const start = mark()
    const bed = add("bed", {room: "big"})
    pattern("stripes", {svg: '<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="#eee"/></svg>', size: [0.5, 0.5]})
    set("big", {walls: "stripes"})
    set("big", {from: "living", seed: 1})
    set("big", {from: "living", seed: 2})
    move(bed, [[2, 2], [3, 2]])
    film([{at: [1, 1, 1.5], look: [3, 2, 1]}], {keep: "Test"})
    look("big")
    show("big")
    select(bed)
    back(start)
    return {objects: house.objects.length, films: house.films.length, rooms: house.rooms.length}
  `)
  expect(text).toBe('{"objects":0,"films":0,"rooms":1}')
  expect(text).not.toContain('Done.')
  expect(text).not.toContain('several seeds')
  expect(text).not.toContain('The person now sees')
  expect(store.house).toBe(before)
  expect(store.history).toEqual([])
  expect(seen).toEqual([])
})

test('nested marks and returning to a winning mark keep that variant without re-building', async () => {
  const { store, run } = setup()
  const text = await run(`
      const start = mark()
      let best = {spot: -1, at: 0, seed: 0}
      for (const seed of [1, 2, 3]) {
        set("big", {from: "living", seed})
        furnish("big")
        const spot = emptySpot("big")
        if (spot > best.spot) best = {spot, at: mark(), seed}
        back(start)
      }
      back(best.at)
      return {seed: best.seed, spot: emptySpot("big"), objects: house.get("big").objects.length}
    `)
  const chosen = JSON.parse(text.split('\n').find((line) => line.startsWith('{'))!)
  expect(chosen.objects).toBeGreaterThan(0)
  expect(store.house.floors[0]!.rooms[0]).toMatchObject({ from: 'living', seed: chosen.seed })
  expect(store.history).toHaveLength(1)
})

test('it is furnished in the house as the program has it by then', async () => {
  const { run } = setup()
  const measure = `(() => {
    const m = mark()
    set("big", {from: "living", seed: 1})
    const things = furnish("big")
    const out = {things, freeFloor: freeFloor("big"), emptySpot: emptySpot("big")}
    back(m)
    return out
  })()`
  const [empty, full] = JSON.parse(
    await run(`const empty = ${measure}
      const id = add("wardrobe", {at: [3, 2.5], floor: "floor-0"})
      const full = ${measure}
      remove(id)
      return [empty, full]`).then((text) => text.split('\n').find((line) => line.startsWith('['))!),
  ) as [object, object]
  // A wardrobe in the middle of the room.
  expect(full).not.toEqual(empty)
})

test('errors mid-try can be caught, leave a tellable state, and back restores cleanly', async () => {
  const { store, run } = setup({ 'broken.room.ts': BROKEN })
  const wrong = (code: string) => run(code).catch(String)
  expect(await wrong('return back(99)')).toContain('back(mark)')
  expect(await wrong('return furnish("attic")')).toContain('attic')
  expect(await wrong('return set("big", {from: "living", seeds: 2})')).toContain('did you mean "seed"?')
  expect(await wrong('set("big", {from: "broken.room.ts"}); return furnish("big")')).toMatch(
    /line 1.*"broken\.room\.ts".*no such luck/,
  )
  expect(await wrong('set("big", {from: "living", seed: 1}); return freeFloor("big")')).toContain(
    'call furnish("big") first',
  )
  const caught = JSON.parse(
    await run(`
      const start = mark()
      let state = ""
      try {
        add("chair", {id: "c1", at: [2, 2], floor: "floor-0"})
        set("big", {from: "broken.room.ts"})
        furnish("big")
      } catch (e) {
        // Failed furnish leaves the house at the valid state before it; back() restores all of it.
        state = house.objects.map((o) => o.id).join(",") + "|" + (e.message.includes("no such luck") ? "ok" : e.message)
        back(start)
      }
      return {state, after: house.objects.length, from: house.get("big").from ?? null}
    `),
  )
  expect(caught).toEqual({ state: 'c1|ok', after: 0, from: null })
  expect(store.isOriginal).toBe(true)
  expect(store.history).toEqual([])
})

// Room files: one with a sofa for which there is never a place, and one that goes by what the room is called.
const LEAVES = `export default () => ({ things: [thing('sofa', { from: 'sofa', place: [] })] })`
const NAMED = `export default ({ name, zones }) => ({
  things: [thing(name === 'Den' ? 'bench' : 'sofa', { from: 'sofa', place: zones[0].walls.map(({ place }) => ({ ...place, along: 0.5, clear: 0.5 })) })],
})`

test('what had no place is in problems, and things of others are not its own', async () => {
  const { store, reads, run } = setup({ 'leaves.room.ts': LEAVES, 'named.room.ts': NAMED })
  const left = JSON.parse(
    await run(`
      const start = mark(), out = []
      for (const seed of [1, 2]) {
        set("big", {from: "leaves.room.ts", seed})
        const things = furnish("big")
        out.push({things, roomProblems: problems("big"), allProblems: problems(), free: freeFloor("big")})
        back(start)
      }
      return out
    `),
  )
  expect(left).toMatchObject([
    { things: [], free: 1 },
    { things: [], free: 1 },
  ])
  expect(left[1].roomProblems.join()).toContain('there was no room for sofa')
  expect(left[1].allProblems.join()).toContain('there was no room for sofa')
  // Read once, however many seeds.
  expect(reads.filter((name) => name === 'leaves.room.ts')).toHaveLength(1)

  await run(
    'add("plant", {id: "big.saved", at: [1, 1], floor: "floor-0"}); set("big", {from: "named.room.ts", seed: 1})',
  )
  const things = JSON.parse(await run('return furnish("big")'))
  expect(things).toEqual(['big.sofa'])
  // Its file knows what it is called.
  const text = await run('const m = mark(); set("big", {name: "Den"}); const t = furnish("big"); back(m); return t')
  expect(text).toContain('["big.bench"]')
  expect(store.house.objects.map(({ id }) => id)).toEqual(['big.saved'])
})

test('furnish(id) only furnishes the named room, and replay does not furnish again', async () => {
  const piece = `export default () => ({ parts: [part('box', { shape: 'box', size: [1, 1, 1], at: [0, 0, 0], surface: 'wood' })] })`
  const { reads, run } = setup({ 'broken.room.ts': BROKEN, 'named.room.ts': NAMED, 'box.prop.ts': piece })
  const text = await run(`
      const other = split("big", {side: "east", size: 2.5, name: "Other", from: "broken.room.ts"})
      const start = mark()
      const seen = []
      for (const seed of [1, 2]) {
        set("big", {from: "named.room.ts", seed})
        // Naming only "big" never runs "other" (which would throw).
        seen.push(furnish("big"))
        back(start)
      }
      // Naming an unknown piece forces a second round of the whole program: furnishCache serves round 2.
      add("custom", {from: "box.prop.ts", id: "box", room: "big"})
      remove(other)
      return {seen, width: house.get("box").size[0]}
    `)
  const result = JSON.parse(text.split('\n').find((line) => line.startsWith('{'))!)
  expect(result).toEqual({ seen: [['big.sofa'], ['big.sofa']], width: 1 })
  expect(reads.filter((name) => name === 'broken.room.ts')).toHaveLength(0)
  expect(reads.filter((name) => name === 'named.room.ts')).toHaveLength(1)
})

test('a wrong seed stays wrong after a right one', async () => {
  const code = 'set("big", {from: "living", seed: null}); set("big", {from: "living", seed: NaN})'
  expect(await setup().run(code).catch(String)).toContain('seed must be')
})

test('several seeds set one after the other without furnish are told, and with furnish or back are not', async () => {
  const set = (seed: number) => `set("big", {from: "living", seed: ${seed}})`
  const said = 'This program gave "big" several seeds'
  expect(await setup().run(`${set(1)}\nconst n = house.objects.length\n${set(2)}\nreturn n`)).toContain(said)
  expect(await setup().run(`${set(2)}\nset("big", {seed: 2})`)).not.toContain(said)
  expect(await setup().run(`${TRIES}\n${set(3)}`)).not.toContain(said)
  expect(await setup().run(`${set(1)}\nfurnish("big")\n${set(2)}`)).not.toContain(said)
  const edited = (seed: number) => `edit([{op: "set", id: "big", item: {from: "living", seed: ${seed}}}])`
  expect(await setup().run(`${edited(1)}\n${edited(2)}`)).toContain(said)
})

test('a file that is read forever ends with the program', async () => {
  const store = new HouseStore({ original: home() })
  const props = () => new Promise<string>(() => {})
  const [tool] = createTools(store, undefined, { props, timeout: 300 })
  const slow = '{from: "slow.room.ts", seed: 1}'
  for (const code of [
    `const m = mark(); set("big", ${slow}); furnish("big"); back(m)`,
    `set("big", ${slow}); return furnish("big")`,
  ])
    expect(await Promise.resolve(tool!.handler({ label: 'x', code })).catch(String)).toContain('Nothing was changed')
})

test('furnish is only where rooms come from files, while mark, back, freeFloor and emptySpot are always there', async () => {
  const [tool] = createTools(new HouseStore({ original: home() }))
  const out = JSON.parse(
    (
      (await tool!.handler({
        label: 'x',
        code: `
        const m = mark()
        add("bed", {room: "big"})
        const f = freeFloor("big"), s = emptySpot("big")
        back(m)
        return {furnish: typeof furnish, f, s, after: house.objects.length}
      `,
      })) as { text: string }[]
    )[0]!.text,
  )
  expect(out.furnish).toBe('undefined')
  expect(out.f).toBeLessThan(1)
  expect(out.s).toBeGreaterThan(0)
  expect(out.after).toBe(0)
})

test('prop() before mark/furnish/back does not loop on replay', async () => {
  const piece = `export default () => ({ parts: [part('box', { shape: 'box', size: [1, 1, 1], at: [0, 0, 0], surface: 'wood' })] })`
  const { store, run } = setup({ 'box.prop.ts': piece })
  const text = await run(`
    const info = prop("box.prop.ts")
    const m = mark()
    set("big", {from: "living", seed: 1})
    furnish("big")
    back(m)
    set("big", {from: "living", seed: 1})
    return info.size
  `)
  expect(text).toContain('[1,1,1]')
  expect(store.house.floors[0]!.rooms[0]).toMatchObject({ from: 'living', seed: 1 })
})

test('furnish(a) accepts a lamp plugged into a socket of room b', async () => {
  const lampRoom = `export default () => ({
    things: [thing('lamp', { from: 'floorlamp', place: { against: 'north' } })],
  })`
  const socketRoom = `export default () => ({
    things: [thing('sock', { type: 'socket', size: [0.1, 0.1, 0.1], place: { against: 'south' } })],
  })`
  const { run } = setup({ 'lamp.room.ts': lampRoom, 'sock.room.ts': socketRoom })
  const result = JSON.parse(
    await run(`
      const b = split("big", {side: "east", size: 2.5, name: "B", from: "sock.room.ts"})
      set("big", {from: "lamp.room.ts", changes: {lamp: {outlet: b + ".sock"}}})
      // Works before b is furnished, and also after b is furnished.
      const beforeB = furnish("big")
      furnish(b)
      const afterB = furnish("big")
      return {beforeB, afterB, lampOutlet: house.get("big.lamp").outlet}
    `).then((t) => t.split('\n').find((line) => line.startsWith('{'))!),
  )
  expect(result.beforeB).toEqual(['big.lamp'])
  expect(result.afterB).toEqual(['big.lamp'])
  expect(result.lampOutlet).toBe('b.sock')
})

test('an edit after rename + furnish keeps the new furniture instead of resurrecting the old one', async () => {
  const { run } = setup({ 'named.room.ts': NAMED })
  await run('set("big", {from: "named.room.ts", seed: 1})')
  const seen = JSON.parse(
    await run(`
      set("big", {name: "Den"})
      furnish("big")
      add("chair", {id: "c1", at: [1, 1], floor: "floor-0"})
      return house.objects.map((o) => o.id).sort()
    `).then((t) => t.split('\n').find((line) => line.startsWith('['))!),
  )
  expect(seen).toEqual(['big.bench', 'c1'])
})

test('furnish() never returns an id that now belongs to a house object elsewhere', async () => {
  const { run } = setup({ 'named.room.ts': NAMED })
  const result = JSON.parse(
    await run(`
      const m = mark()
      set("big", {from: "named.room.ts", seed: 1})
      const first = furnish("big")
      back(m)
      add("plant", {id: "big.sofa", at: [20, 20]})
      set("big", {from: "named.room.ts", seed: 1})
      const second = furnish("big")
      back(m)
      return {first, second}
    `),
  )
  expect(result).toEqual({ first: ['big.sofa'], second: [] })
})

test('problems() and the end report include room furniture that lost its place after another edit', async () => {
  // Sofa only tries the center; placing a wardrobe in the center leaves no room for it.
  const tight = `export default () => ({
    things: [thing('sofa', { from: 'sofa', place: [{ center: true, clear: 0.2 }] })],
  })`
  const { run } = setup({ 'tight.room.ts': tight })
  await run('set("big", {from: "tight.room.ts", seed: 1})')
  const text = await run(`
    add("wardrobe", {id: "w1", at: [3, 2.5], floor: "floor-0"})
    furnish("big")
    return {room: problems("big"), all: problems()}
  `)
  const parsed = JSON.parse(text.split('\n').find((line) => line.startsWith('{'))!)
  expect(parsed.room.join()).toContain('there was no room for sofa')
  expect(parsed.all.join()).toContain('there was no room for sofa')
  expect(text).toContain('Check these:')
  expect(text).toContain('there was no room for sofa')
})

test('house.get(room).size is accurate for L-shaped rooms', async () => {
  const store = new HouseStore({ original: shellHouse(6, 6, 1) })
  const [tool] = createTools(store)
  const run = async (code: string) =>
    ((await tool!.handler({ label: 'x', code })) as { text?: string }[]).map(({ text }) => text).join('\n')
  const size = JSON.parse(
    await run(`
      split("main-0", {side: "north-east", size: [2, 2], name: "Nook"})
      return house.get("main-0").size
    `).then((t) => t.split('\n').find((line) => line.startsWith('['))!),
  )
  // 6 x 6 m outer walls (0.2 m thick) -> clear span is 5.8 x 5.8 m (not 5.7 x 5.7).
  expect(size).toEqual([5.8, 5.8])
})

test('trying more than 24 seeds does not overwrite before room furniture on replay', async () => {
  // Each seed names its sofa after its first roll so before (seed 1) is distinguishable from winner (seed 26).
  const bySeed = `export default ({ zones }, dice) => ({
    things: [thing('s' + dice.whole('id', 0, 100000), { from: 'sofa', place: zones[0].walls.map(({ place }) => ({ ...place, along: 0.5, clear: 0.4 })) })],
  })`
  const { store, run } = setup({ 'by-seed.room.ts': bySeed })
  await run('set("big", {from: "by-seed.room.ts", seed: 1})')
  const firstId = JSON.parse(await run('return house.objects.map((o) => o.id)'))[0] as string
  const seen = JSON.parse(
    await run(`
      const initialIds = house.objects.map((o) => o.id)
      const m = mark()
      for (let seed = 2; seed <= 27; seed++) {
        set("big", {from: "by-seed.room.ts", seed})
        furnish("big")
        back(m)
      }
      if (initialIds.includes(${JSON.stringify(firstId)})) set("big", {from: "by-seed.room.ts", seed: 26})
      return initialIds
    `).then((t) => t.split('\n').find((line) => line.startsWith('['))!),
  )
  // On replay, initialIds still sees before's seed-1 object (not evicted & replaced by seed 26's object).
  expect(seen).toEqual([firstId])
  expect(store.house.floors[0]!.rooms[0]).toMatchObject({ from: 'by-seed.room.ts', seed: 26 })
})

test('furnish() refreshes room-height pieces inside mark/back after a floor height edit', async () => {
  const tall = `export default ({ high }) => ({
    parts: [part('body', { shape: 'box', size: [1, 0.5, Math.max(0.5, high - 0.1)], at: [0, 0, 0], surface: 'wood' })],
  })`
  const { run } = setup({ 'tall.prop.ts': tall })
  await run('add("custom", {id: "bookcase", from: "tall.prop.ts", at: [2, 2], floor: "floor-0"})')
  const heights = JSON.parse(
    await run(`
      const beforeH = house.get("bookcase").size[2]
      const m = mark()
      set("floor-0", {height: 3.5})
      furnish()
      const tallerH = house.get("bookcase").size[2]
      back(m)
      return {beforeH, tallerH, restoredH: house.get("bookcase").size[2]}
    `),
  )
  expect(heights.tallerH).toBeCloseTo(3.4, 2)
  expect(heights.restoredH).toBe(heights.beforeH)
})
