/* eslint-disable @typescript-eslint/no-explicit-any -- tool results have no fixed type */
import { expect, spyOn, test } from 'bun:test'
import example from './house.json'
import { differences, newsFor, runTool, viewOfChanges } from '../src/agent/script'
import type { Try } from '../src/agent/moves'
import type { ViewControl, ViewTarget } from '../src/agent/tools'
import { CATALOG } from '../src/house/catalog'
import { applyOps } from '../src/house/edit'
import { Furniture } from '../src/house/furniture'
import type { House } from '../src/house/schema'
import { HouseStore } from '../src/house/store'
import { Memory } from './memory'

const original = example as unknown as House

function setup(active = () => true) {
  const furniture = new Furniture(new Memory())
  const store = new HouseStore({ original })
  const shown: ViewTarget[] = []
  const taken: ViewTarget[] = []
  const carried: Try[][] = []
  let wishes = 0
  let during: (() => void) | undefined
  const tool = runTool(
    store,
    {
      current: () => ({ view: 'outside' }),
      selected: () => null,
      show: (target) => void shown.push(target),
      capture: (target) => {
        taken.push(target)
        return Promise.resolve('data:image/png;base64,AAAA')
      },
    },
    { furniture, active, materials: { brick: '' }, wish: () => wishes, onMoves: (tries) => void carried.push(tries) },
  )
  const run = async (code: string, label?: string) => {
    const result = tool.handler({ code, label })
    during?.()
    const content = (await result) as any[]
    return { text: content[0].text as string, pictures: content.filter((c) => c.type === 'image').length }
  }
  return {
    store,
    furniture,
    shown,
    taken,
    carried,
    run,
    begin: () => wishes++,
    meanwhile: (work: () => void) => (during = work),
  }
}
const get = (store: HouseStore, id: string) => store.house.objects.find((o) => o.id === id)!

test('a color: one step, no picture, the view stays where it shows', async () => {
  const { store, run, shown, taken } = setup()
  const { text, pictures } = await run('set("front-door", {surface: "#2f6b45"})', 'Haustür grün')
  expect(text).toBe('Done.\n- changed front-door: surface #8c3b2e -> #2f6b45')
  expect({ pictures, shown, taken }).toEqual({ pictures: 0, shown: [], taken: [] })
  expect(store.history).toEqual(['Haustür grün'])
  // In a room they don't see: they are taken there.
  await run('set("sofa", {surface: "#884444"})')
  expect(shown).toEqual([{ view: 'ground', focus: 'sofa' }])
  expect(taken).toEqual([])
})

test('a program computes, checks and places; it is one step to undo and comes back with a picture', async () => {
  const { store, run, shown, taken } = setup()
  const { text, pictures } = await run(`
    const garden = house.objects.filter((o) => o.type === 'fence')
    const ids = []
    for (let x = -7; x < 5 && ids.length < 5; x += 1.5) {
      const at = [x, garden[0].north + 1]
      if (!check('bush', { at }).length) ids.push(add('bush', { at, accent: ids.length % 2 ? 'white' : 'red' }))
    }
    return ids`)
  expect(text).toContain('["bush","bush-4","bush-5","bush-6","bush-7"]')
  expect(store.history).toHaveLength(1)
  expect(store.house.objects.length).toBe(original.objects.length + 5)
  expect(pictures).toBe(1)
  expect(taken).toEqual(shown)
  expect(taken[0]).toMatchObject({ view: 'outside', focus: 'bush', around: ['bush-4', 'bush-5', 'bush-6', 'bush-7'] })
  store.undo()
  expect(store.house).toEqual(original)
})

test('what goes wrong names the line, and nothing is changed', async () => {
  const { store, run, shown } = setup()
  const why = (code: string) => run(code).then(String, (error: Error) => error.message)
  expect(await why('set("sofa", {surface: "red"})\nset("soffa", {surface: "red"})')).toBe(
    'Nothing was changed. The program stopped (line 2): No thing "soffa"; did you mean "sofa"?',
  )
  expect(await why('return house.get("sofa").room +')).toContain('SyntaxError')
  expect(await why('while (true) {}')).toContain('timed out')
  expect(await why('add("sofa", {room: "living", against: "up"})')).toContain('against must be one of')
  expect(await why('look({focus: "sofa", form: "north"})')).toContain('not "form"')
  expect(await why('fetch("https://example.org")')).toContain("Unknown identifier 'fetch'")
  expect(store.house).toBe(original)
  expect(shown).toEqual([])
  // It can catch a refusal and go on.
  expect((await run('try { set("soffa", {}) } catch (e) { return "caught " + e.message }')).text).toContain(
    'caught No thing',
  )
}, 15_000)

test('things tell where they are and what they join', async () => {
  const { run } = setup()
  const value = async (code: string) => JSON.parse((await run(`return JSON.stringify(${code})`)).text)
  expect(await value('house.get("sofa")')).toMatchObject({
    room: 'living',
    floor: 'ground',
    west: 3.97,
    east: 4.92,
    south: 2.85,
    north: 4.95,
    top: 0.85,
  })
  expect(await value('house.get("front-door")')).toMatchObject({ kind: 'opening', wall: 'g-south', x: 6, y: 0 })
  expect(await value('house.get("front-door").rooms')).toEqual(['hall', 'outside'])
  expect(await value('house.get("living")')).toMatchObject({ area: 36.88, west: 0, east: 5, surface: 'parquet' })
  expect(await value('house.walls.filter((w) => w.side === "south").map((w) => w.id)')).toContain('g-south')
  expect(await value('house.rooms.length')).toBe(original.floors.flatMap((f) => f.rooms).length)
  expect((await run('return house.text("kitchen")')).text).toContain('Room on floor ground')
  for (const list of ['objects', 'rooms', 'walls', 'openings', 'zones', 'floors', 'roofs']) {
    expect(await value(`house.${list}.every((t) => t.id && t.kind && house.get(t.id).id === t.id)`)).toBe(true)
  }
})

test('over the fireplace, opposite it, and turned to it', async () => {
  const { store, run } = setup()
  await run('add("picture", {id: "new", above: "fireplace"})')
  const [fire, picture] = [get(store, 'fireplace'), get(store, 'new')]
  expect(picture).toMatchObject({ floor: 'ground', rotation: fire.rotation, lift: 1.35 })
  expect(picture.position[1]).toBe(fire.position[1])
  await run('set("armchair", {facing: "fireplace"})')
  const chair = get(store, 'armchair')
  expect(chair.position).toEqual(original.objects.find((o) => o.id === 'armchair')!.position)
  expect(chair.rotation).toBeGreaterThan(180)
  await run('set("sofa", {next_to: "fireplace", side: "front", distance: 2})')
  const sofa = get(store, 'sofa')
  expect(sofa.rotation).toBe((fire.rotation + 180) % 360)
  expect(sofa.position[0]).toBeCloseTo(fire.position[0] + 0.25 + 2 + CATALOG.sofa!.size[1] / 2, 1)
  await expect(run('add("picture", {above: "coffee-table"})')).rejects.toThrow('no wall right behind it')
})

test('walls, rooms and openings, one by one or as a list', async () => {
  const { store, run } = setup()
  await run(`
    const id = add('window', { at: 1.2 }, 'g-west')
    add('skylight', { at: [2, 2] }, 'main-roof'.length ? house.roofs[0].id : '')
    set(id, { shutters: 'green' })
    add('zone', { name: 'Beet', outline: [[-6, 2], [-4, 2], [-4, 4], [-6, 4]], surface: 'soil' })
    edit([{ op: 'set', id: 'kitchen', item: { walls: '#eee2d0' } }, { op: 'remove', id: 'snowman' }])`)
  const walls = store.house.floors[0]!.walls.find((w) => w.id === 'g-west')!
  expect(walls.openings.some((o) => o.shutters === 'green' && o.at === 1.2)).toBe(true)
  expect(store.house.scene.zones.at(-1)!.name).toBe('Beet')
  expect(store.house.objects.some((o) => o.id === 'snowman')).toBe(false)
  expect(store.history).toHaveLength(1)
})

test('pictures: from the sofa, alone, and a piece that was designed', async () => {
  const { run, taken, shown } = setup()
  expect((await run('look({eyes: "sofa", focus: "fireplace"}); look({focus: "sofa", alone: true})')).pictures).toBe(2)
  expect(taken).toEqual([
    { eyes: 'sofa', focus: 'fireplace' },
    { focus: 'sofa', alone: true, view: 'ground' },
  ])
  expect(shown).toEqual([])
  taken.length = 0
  await run(
    'add("custom", {room: "living", parts: [{shape: "box", size: [0.4, 0.4, 0.4], at: [0, 0, 0], surface: "red"}]})',
  )
  expect(taken).toMatchObject([{ focus: 'custom' }, { focus: 'custom', alone: true }])
  await expect(run('for (let i = 0; i < 9; i++) look("sofa")')).rejects.toThrow('at most 4 pictures')
})

test('never over what the person did meanwhile, nor into another house', async () => {
  const { store, run, meanwhile } = setup()
  meanwhile(() => store.edit([{ op: 'remove', id: 'snowman' }]))
  await expect(run('set("sofa", {surface: "red"})')).rejects.toThrow('the person changed the house just now')
  expect(store.history).toHaveLength(1)
  await expect(setup(() => false).run('return 1')).rejects.toThrow('another house')
})

test('what the person changed is told in a line each', () => {
  const { house } = applyOps(original, [
    { op: 'set', id: 'sofa', item: { surface: 'red' } },
    { op: 'remove', id: 'snowman' },
    { op: 'set', id: 'scene', item: { season: 'summer' } },
    { op: 'add', to: 'objects', item: { type: 'plant', place: { room: 'kitchen' } } },
  ])
  const lines = differences(original, house)
  expect(lines).toHaveLength(4)
  expect(lines[0]).toBe('changed: scene day, summer')
  expect(lines[1]).toStartWith('changed: sofa (4.44, 3.9) faces west')
  expect(lines[2]).toStartWith('new: plant')
  expect(lines[3]).toBe('gone: snowman')
  expect(differences(original, original)).toEqual([])
})

test('what the person painted or built on walls, roofs and floors is told, their parts only by themselves', () => {
  const after = (...ops: object[]) => differences(original, applyOps(original, ops).house)
  expect(after({ op: 'set', id: 'g-south', item: { surface: '#335588' } })).toEqual([
    'changed: wall g-south: outer south wall running east, (0, 0) to (10, 0), 10 m, 0.3 thick, #335588',
  ])
  const [roof, ...others] = after({ op: 'set', id: 'main-roof', item: { surface: 'metal:#222222', lights: 'multi' } })
  expect(roof).toStartWith('changed: roof main-roof: gable, x ')
  expect(roof).toEndWith('metal:#222222, ridge x, lights multi')
  expect(others).toEqual([])
  expect(after({ op: 'set', id: 'upper', item: { name: 'Attic' } })).toEqual([
    'changed: floor upper "Attic": walls 2.5 m high, floor 3 m above the ground',
  ])
  const floor = structuredClone(original.floors[1]!)
  floor.id = 'attic'
  for (const part of [...floor.walls, ...floor.walls.flatMap((wall) => wall.openings), ...floor.rooms])
    part.id = `a-${part.id}`
  const higher = differences(original, { ...original, floors: [...original.floors, floor] })
  expect(higher[0]).toStartWith('new: floor attic')
  expect(higher.filter((line) => line.includes('wall ')).length).toBe(0)
  // What is in a wall, on a roof, on a floor or on the ground has a line of its own.
  expect(after({ op: 'set', id: 'front-door', item: { surface: 'green' } })).toEqual(['changed: opening front-door'])
  expect(after({ op: 'set', id: 'chimney', item: { surface: 'red' } })).toEqual(['changed: roofItem chimney'])
  expect(after({ op: 'set', id: 'kitchen', item: { walls: 'red' } })).toEqual(['changed: room kitchen'])
  expect(after({ op: 'set', id: 'terrace', item: { surface: 'gravel' } })).toEqual(['changed: zone terrace'])
})

test('the view follows the change', () => {
  expect(viewOfChanges(original, ['sofa', 'armchair'])).toEqual({ view: 'ground', focus: 'living' })
  expect(viewOfChanges(original, ['front-door'])).toEqual({ view: 'outside', from: 'south', focus: 'front-door' })
  expect(viewOfChanges(original, ['sofa', 'snowman'])).toBeUndefined()
  expect(viewOfChanges(original, ['scene'])).toEqual({ view: 'outside' })
})

test('what is mostly under the ground is seen on its floor, not from the garden', async () => {
  const house = structuredClone(original)
  const cellar = (id: string, elevation: number) => ({
    ...structuredClone(house.floors[0]!),
    id,
    elevation,
    height: 2.2,
    rooms: [],
    walls: [
      {
        id: `${id}-wall`,
        from: [0, 0] as [number, number],
        to: [4, 0] as [number, number],
        thickness: 0.3,
        exterior: true,
        openings: [{ id: `${id}-window`, type: 'window' as const, at: 2, width: 1, height: 0.4, sill: 1.7 }],
      },
    ],
  })
  house.floors.unshift(cellar('deep', -2.3))
  expect(viewOfChanges(house, ['deep-wall'])).toEqual({ view: 'deep' })
  expect(viewOfChanges(house, ['deep-window'])).toEqual({ view: 'deep', focus: 'deep-window' })
  // Its window is above the ground, its wall for the greater part not.
  house.floors[0] = cellar('half', -1.5)
  expect(viewOfChanges(house, ['half-wall'])).toEqual({ view: 'half' })
  expect(viewOfChanges(house, ['half-window'])).toMatchObject({ view: 'outside', focus: 'half-window' })
  const taken: ViewTarget[] = []
  const view: ViewControl = {
    current: () => ({ view: 'outside' }),
    selected: () => null,
    show: () => {},
    capture: (target) => (taken.push(target), Promise.resolve('')),
  }
  await runTool(new HouseStore({ original: house }), view, {}).handler({ code: 'look("half-wall")' })
  expect(taken).toEqual([{ view: 'half', focus: 'half-wall' }])
})

test('another way of looking leads out of the plan', async () => {
  let now: ViewTarget = { view: 'ground' }
  const view: ViewControl = {
    current: () => now,
    selected: () => null,
    // As HouseView does it.
    show: ({ mode, ...rest }) => (now = { ...rest, ...(mode === 'plan' && { from: 'above' as const }) }),
    capture: () => Promise.resolve(''),
  }
  const tool = runTool(new HouseStore({ original }), view, {})
  const after = async (code: string) => (await tool.handler({ code }), now)
  expect(await after('show({mode: "plan"})')).toEqual({ view: 'ground', from: 'above' })
  expect(await after('show({lines: true})')).toEqual({ view: 'ground', from: 'above', lines: true })
  expect(await after('show({lines: false, mode: "free"})')).toEqual({ view: 'ground', lines: false })
  // A side they were looking from stays.
  await after('show({from: "south"})')
  expect(await after('show({mode: "dollhouse"})')).toMatchObject({ view: 'ground', from: 'south' })
  expect(await after('show({mode: "plan"})')).toMatchObject({ view: 'ground', from: 'above' })
})

test('a view that fails does not make a change look undone', async () => {
  const reported = spyOn(globalThis, 'reportError').mockImplementation(() => {})
  try {
    const store = new HouseStore({ original })
    const broken = () => {
      throw new Error('the view is gone')
    }
    const view = { current: () => ({}), selected: () => null, show: broken, capture: () => Promise.resolve('') }
    const tool = runTool(store, view, { onMoves: broken })
    const code = 'add("floorlamp", {id: "lamp", room: "living"}); move("lamp", [{}, {at: [2.5, 2.2]}])'
    const [{ text }] = (await tool.handler({ code })) as any[]
    expect(get(store, 'lamp')).toBeDefined()
    expect(text).toStartWith('Done.')
    expect(text).toContain('Their view could not be moved (the view is gone)')
    expect(text).toContain('The way of lamp')
    expect(text).not.toContain('The person now sees')
    expect(reported).toHaveBeenCalledTimes(2)
  } finally {
    reported.mockRestore()
  }
})

test('an exact spot in a room wins over a free one; a search reports only its end', async () => {
  const { store, run } = setup()
  await run('add("chair", {id: "exact", room: "craft", at: [8.123, 6], facing: "craft-window"})')
  expect(get(store, 'exact')).toMatchObject({ position: [8.12, 6], floor: 'upper' })
  const { text } = await run(
    'for (let x = 2; x < 4; x += 0.1) set("cat", {at: [x, 3.3]})\nset("rug", {surface: "red"}); set("rug", {surface: house.get("rug").accent ?? null})',
  )
  expect(text.match(/changed cat/g)).toHaveLength(1)
  expect(text).toContain('-> [3.9,3.3]')
})

test('facing a point; check without changes; the view covers the whole wish', async () => {
  const { store, run, shown, begin } = setup()
  await run('set("armchair", {facing: [2.2, 0]})')
  expect(get(store, 'armchair').rotation).toBe(0)
  await expect(run('set("armchair", {facing: 3})')).rejects.toThrow('an id or a point')
  expect((await run('return check("sofa", {})')).text).toBe('[]')
  expect((await run('return check("sofa", {at: [2.5, 0]})')).text).toContain('wall')
  await run('add("picture", {id: "p", room: "craft", against: "west", at: [7.1, 6.2]})')
  expect(get(store, 'p').position[1]).toBeCloseTo(6.2, 1)
  begin()
  await run('set("snowman", {at: [2, -4]})')
  await run('set("sled", {at: [3.5, -3]})')
  expect(shown.at(-1)).toMatchObject({ view: 'outside', focus: 'snowman', around: ['sled'] })
})

test('cables: laid by a program, shown through the walls', async () => {
  const { store, run, shown, taken } = setup()
  const { text } = await run(`
    const box = add("fusebox", {room: "hall", against: "north"})
    const socket = add("socket", {room: "living", against: "north"})
    const id = add("power", {stops: [box, socket], state: "planned", name: "Sicherung 3"})
    return [id, house.lines[0].length > 1, house.get(id).floor]`)
  expect(text).toContain('["sicherung-3",true,"ground"]')
  expect(store.house.lines).toHaveLength(1)
  expect(shown[0]).toMatchObject({ view: 'ground', lines: true })
  expect(taken[0]).toMatchObject({ view: 'ground', lines: true })
  await run('look({view: "ground", lines: true})')
  expect(taken.at(-1)).toEqual({ view: 'ground', lines: true })
  await run('set("sicherung-3", {state: "measured"}); remove("sicherung-3")')
  expect(store.house).not.toHaveProperty('lines')
})

test('power on every floor: the walls get see-through by themselves', async () => {
  const { run, shown, taken } = setup()
  const { text } = await run(`
    const box = add("fusebox", {room: "hall", against: "north"})
    const below = add("socket", {room: "living", against: "north"})
    const above = [0.2, 0.5, 0.8].map((along) => add("socket", {room: "child", against: "north", along}))
    add("power", {stops: [box, below], state: "planned"})
    add("power", {stops: [box, ...above], state: "planned"})`)
  expect(shown).toEqual([{ view: 'ground', lines: true }])
  expect(taken[0]).toEqual({ view: 'ground', lines: true })
  expect(text).toContain('now sees: ground, with the cables in the walls')
  expect(text).not.toContain('No cable goes to')
})

test('mostly furniture on two floors: no look into the walls', () => {
  const { house } = applyOps(original, [
    { op: 'add', to: 'objects', item: { id: 'plug', type: 'socket', place: { room: 'living', against: 'north' } } },
  ])
  const [below, above] = ['ground', 'upper'].map((floor) => house.objects.filter((o) => o.floor === floor))
  expect(viewOfChanges(house, ['plug', below![0]!.id, above![0]!.id])).toBeUndefined()
})

test('outlets without a cable are named, over all programs of a wish', async () => {
  const { run, begin } = setup()
  const first = await run(`
    add("fusebox", {id: "box", room: "hall", against: "north"})
    add("socket", {id: "below", room: "living", against: "north"})
    add("socket", {id: "above", room: "child", against: "north"})`)
  expect(first.text).toContain('No cable goes to below, above.')
  const second = await run('add("power", {stops: ["box", "below"], state: "planned"})')
  expect(second.text).toContain('No cable goes to above.')
  const third = await run('add("power", {stops: ["box", "above"], state: "planned"})')
  expect(third.text).not.toContain('No cable goes to')
  // What was there before is not the matter of the next wish.
  await run('add("socket", {id: "alone", room: "kitchen", against: "north"})')
  begin()
  expect((await run('set("sled", {at: [3.5, -3]})')).text).not.toContain('No cable goes to')
})

test('a hanging lamp has the height of its lower edge, as everything else', async () => {
  const { store, run } = setup()
  // The ceiling is at 2.6 m, the lamp 0.7 m high.
  const read = 'const { lift, top } = house.get("dining-lamp"); return [lift, top]'
  expect((await run(read)).text).toBe('[1.9,2.6]')
  expect((await run('return house.text("dining-lamp")')).text).toContain('lift 1.9')
  const lower = await run('set("dining-lamp", {lift: 1.5}); ' + read)
  expect(lower.text).toContain('changed dining-lamp: lift 1.9 -> 1.5')
  expect(lower.text).toContain('[1.5,2.2]')
  expect(lower.text).not.toContain('Check these')
  // In the house it counts from the ceiling, as in the houses there are.
  expect(get(store, 'dining-lamp').lift).toBeCloseTo(0.4)
  // Its size counts, too, and a new one is as low.
  await run('add("pendant", {id: "low", room: "kitchen", size: [0.4, 0.4, 1], lift: 1.2})')
  expect(get(store, 'low').lift).toBeCloseTo(0.4)
  await run('set("dining-lamp", {lift: null})')
  expect(get(store, 'dining-lamp').lift).toBeUndefined()

  expect((await run('set("dining-lamp", {lift: 0.4})')).text).toContain('hangs down to 0.4 m, into dining-table')
  expect((await run('set("dining-lamp", {lift: -0.5})')).text).toContain('through the floor')
  expect((await run('return check("dining-lamp", {lift: 0.4}).length')).text).toBe('1')
  expect((await run('return check("dining-lamp", {lift: 1.4})')).text).toBe('[]')
})

test('a kept lamp hangs as low as it did, whatever the ops say about others', () => {
  const kept = { type: 'pendant', lift: 0.3 }
  const add = (item: object) =>
    applyOps(
      original,
      [{ op: 'add', to: 'objects', item: { id: 'new', type: 'mine', room: 'kitchen', ...item } }],
      () => kept,
      {
        fromFloor: true,
      },
    ).house.objects.at(-1)!.lift
  expect([add({}), add({ lift: 1.5 })]).toEqual([0.3, 0.4])
})

test('what an edit says about a lamp is the height the house has', () => {
  const [text] = applyOps(original, [{ op: 'set', id: 'dining-lamp', item: { lift: 1.2 } }], undefined, {
    fromFloor: true,
  }).summary
  expect(text).toContain('-> 0.7')
})

test('the helper hears that the roof came down with a storey and that the stairs lead nowhere', async () => {
  const { text } = await setup().run('remove("upper")')
  expect(text).toContain('changed main-roof: eaves 4.4 -> 2.75')
  expect(text).toContain('stairs leads nowhere now')
})

test('what the person changed goes along with a message, and that there was more', () => {
  const chairs = (count: number) =>
    applyOps(
      original,
      Array.from({ length: count }, () => ({ op: 'add', to: 'objects', item: { type: 'chair', room: 'living' } })),
    ).house
  expect(newsFor(original, chairs(3))).toEqual(differences(original, chairs(3)))
  expect(newsFor(original, chairs(13))).toHaveLength(13)
  const news = newsFor(original, chairs(20))
  expect(news).toHaveLength(13)
  expect(news.at(-1)).toBe('... and 8 more: read the house again')
})

test('carrying something: the person sees every try, the house stays as it is', async () => {
  const { store, run, carried, shown } = setup()
  expect((await run('return move()')).text).toContain('move(id, stations')
  expect(carried).toEqual([])
  const { text } = await run(`
    const without = ["living-lamp", "coffee-table"]
    const past = (faces) => [{at: [3.4, 2], faces}, {at: "living-door", say: "Durch die Tür"}, {at: [6, 2]}]
    const first = move("sofa", past("south"), {without})
    if (!first.fits) move("armchair", past("east"), {without})
    return first.problems.map((one) => one.what)`)
  expect(text).toContain('"living-door"')
  expect(text).toContain('The person now sees the way of sofa, armchair, and that it gets stuck.')
  expect(carried.map((tries) => tries.map((one) => one.motion.tracks.map((track) => track.id)))).toEqual([
    [['sofa', 'armchair']],
  ])
  // The same thing again is another try; nothing returned: it is told all the same.
  const again = await run(`
    for (const faces of ["south", "east"]) move("armchair", [{at: [3.4, 2], faces}, {at: "living-door"}, {at: [6, 2]}], {without: "living-lamp"})`)
  expect(carried[1]!.map((one) => one.motion.tracks.length)).toEqual([1, 1])
  expect(again.text).toContain('armchair gets through')
  expect({ steps: store.history, shown }).toEqual({ steps: [], shown: [] })
  // Another try of the second thing forgets what was put aside for its first.
  await run(`
    move("cat", [{}, {at: [2, 5]}])
    for (const without of [["living-lamp"], []]) move("armchair", [{}, {at: [3, 2]}], {without})`)
  expect(carried[2]!.map((one) => one.motion.tracks.map((track) => track.aside))).toEqual([
    [undefined, ['living-lamp']],
    [undefined, undefined],
  ])
  await expect(run('move("sofa", [{}, {at: "nowhere"}])')).rejects.toThrow('station 2')
})
