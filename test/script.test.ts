/* eslint-disable @typescript-eslint/no-explicit-any -- tool results have no fixed type */
import { describe, expect, spyOn, test } from 'bun:test'
import example from './house.json'
import { runProgram } from '../src/agent/program'
import { differences, newsFor, runTool, viewOfChanges } from '../src/agent/script'
import type { Try } from '../src/agent/moves'
import { NO_VIEW, type ViewControl, type ViewTarget } from '../src/agent/tools'
import { resolve } from '../src/build/poses'
import { skylightArea } from '../src/build/roofs'
import { CATALOG } from '../src/house/catalog'
import { applyOps } from '../src/house/edit'
import { Furniture } from '../src/house/furniture'
import type { House, Roof, RoofItem, View } from '../src/house/schema'
import { floorElevation } from '../src/house/plan'
import { roofItemBounds } from '../src/house/roof'
import { HouseStore } from '../src/house/store'
import { Memory } from './memory'

const original = example as unknown as House

function setup(active = () => true) {
  const furniture = new Furniture(new Memory())
  const store = new HouseStore({ original })
  const shown: ViewTarget[] = []
  const taken: ViewTarget[] = []
  const carried: Try[][] = []
  const captions: string[] = []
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
    {
      furniture,
      active,
      materials: { brick: '' },
      wish: () => wishes,
      onMoves: (tries) => void carried.push(tries),
      timeout: 4000,
    },
  )
  const run = async (code: string, label?: string) => {
    const result = tool.handler({ code, label })
    during?.()
    const content = (await result) as any[]
    captions.push(...content.slice(1).flatMap((c) => (c.type === 'text' ? [c.text as string] : [])))
    return { text: content[0].text as string, pictures: content.filter((c) => c.type === 'image').length }
  }
  return {
    store,
    furniture,
    shown,
    taken,
    captions,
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

test('a program has the time its host gives it', async () => {
  const store = new HouseStore({ original })
  const view = { current: () => ({}), selected: () => null, show: () => {}, capture: () => Promise.resolve('') }
  const { handler } = runTool(store, view, { timeout: 50 })
  const since = performance.now()
  await expect(handler({ code: 'while (true) {}' })).rejects.toThrow('timed out after 50ms')
  expect(performance.now() - since).toBeLessThan(2000)
  expect(store.house).toBe(original)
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
  expect(viewOfChanges(original, ['terrace'])).toEqual({ view: 'outside', focus: 'terrace' })
  expect(viewOfChanges(original, ['main-roof'])).toEqual({ view: 'outside', focus: 'main-roof' })
  expect(viewOfChanges(original, ['ground', 'g-south'])).toEqual({ view: 'outside' })
  // A single wall from its own side, and everything that was changed with a roof.
  expect(viewOfChanges(original, ['g-north'])).toEqual({ view: 'outside', focus: 'g-north', from: 'north' })
  expect(viewOfChanges(original, ['main-roof', 'solar', 'terrace', 'snowman'])).toEqual({
    view: 'outside',
    focus: 'main-roof',
    around: ['terrace', 'snowman'],
  })
  expect(viewOfChanges(original, ['scene', 'main-roof'])).toEqual({ view: 'outside' })
  // What was done on the roof does not lead away from the bedroom, nor a painted wall from the sofa.
  expect(viewOfChanges(original, ['landing-skylight', 'double-bed', 'wardrobe'])).toBeUndefined()
  expect(viewOfChanges(original, ['g-south', 'sofa'])).toBeUndefined()
  // Under the ground one sees nothing from outside.
  const wall = { id: 'c0', from: [0, 0], to: [5, 0], thickness: 0.3, exterior: true, openings: [] }
  const cellar = { id: 'cellar', name: 'Cellar', elevation: -2.4, height: 2.2, walls: [wall], rooms: [] }
  const deep = { ...original, floors: [cellar, ...original.floors] } as unknown as House
  expect(viewOfChanges(deep, ['c0'])).toEqual({ view: 'cellar' })
  // An inner wall: the whole floor.
  expect(viewOfChanges(original, ['g-hall-west'])).toEqual({ view: 'ground' })
})

test('a new building in the garden is in the picture, from outside', async () => {
  const { run, shown, taken } = setup()
  const corners = [
    [14, 10],
    [18, 10],
    [18, 13],
    [14, 13],
  ]
  const { text } = await run(`
    const corners = ${JSON.stringify(corners)}
    edit([
      ...corners.map((from, i) => ({op: "add", to: "ground", item: {kind: "wall", id: "o" + i, from, to: corners[(i + 1) % 4], exterior: true}})),
      {op: "add", to: "ground", item: {kind: "room", id: "orangerie", outline: corners}},
      {op: "add", to: "o0", item: {type: "glassdoor", id: "o-door"}},
    ])`)
  const target = { view: 'outside', focus: 'o0', around: ['o1', 'o2', 'o3'] }
  expect([taken, shown]).toEqual([[target], [target]])
  expect(text).toContain('now sees: outside, at o0 and 3 more')
  // A room as one asks for it; a thing in it can only be seen on its floor.
  await run(
    'look({focus: "orangerie", view: "outside", from: "south"}); look("orangerie"); look({focus: "sofa", view: "outside"})',
  )
  expect(taken.slice(1)).toEqual([
    { view: 'outside', focus: 'orangerie', from: 'south' },
    { view: 'ground', focus: 'orangerie' },
    { view: 'ground', focus: 'sofa' },
  ])
})

test('every new piece is shown alone, as many as there is room for', async () => {
  const { run, taken } = setup()
  const parts = '[{shape: "box", size: [0.4, 0.4, 0.4], at: [0, 0, 0.2], surface: "wood"}]'
  const { text } = await run(
    `for (const id of ["a", "b", "c", "d"]) add("custom", {id, name: id, room: "craft", parts: ${parts}})`,
  )
  expect(taken.filter((one) => one.alone).map((one) => one.focus)).toEqual(['a', 'b', 'c'])
  expect(text).toContain('Not shown alone: d;')
  // Those that are only moved aside look as before.
  taken.length = 0
  const more = await run(`
    for (const id of ["a", "b", "c", "d"]) set(id, {room: "child"})
    add("custom", {id: "e", name: "e", room: "craft", parts: ${parts}})`)
  expect(taken.filter((one) => one.alone).map((one) => one.focus)).toEqual(['e'])
  expect(more.text).not.toContain('Not shown alone')
})

test('a roof has edges and a short text like everything else', async () => {
  const { run } = setup()
  const roof = await run('return JSON.stringify(house.get("main-roof"))')
  expect(JSON.parse(roof.text)).toMatchObject({ west: -0.15, south: -0.15, east: 10.15, north: 8.15, x: 5, y: 4 })
  const { text } = await run('return house.text("main-roof")')
  expect(text).toStartWith('roof main-roof: gable, x -0.15..10.15')
  expect(text).toContain('\n  - chimney chimney (3.2, 4.9)')
  expect((await run('return house.text("solar")')).text).toStartWith('On roof main-roof: solar')
  expect((await run('return house.text("terrace")')).text).toStartWith('zone terrace')
  await run('set("terrace", {elevation: 0.45, outline: [[0, 8], [6, 8], [6, 10], [3, 10], [3, 12], [0, 12]]})')
  const terrace = (await run('return house.text("terrace")')).text
  expect(terrace).toContain('0.45 m above the ground')
  expect(terrace).toContain('outline (0, 8) (6, 8) (6, 10) (3, 10) (3, 12) (0, 12)')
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

test('selecting for the person, once the program went through', async () => {
  const store = new HouseStore({ original })
  const seen: { ids: string[]; steps: number }[] = []
  const view: ViewControl = {
    ...NO_VIEW,
    select: (ids) => void seen.push({ ids, steps: store.history.length }),
  }
  const tool = runTool(store, view)
  const run = async (code: string) => ((await tool.handler({ code })) as any[])[0].text as string
  const chairs = store.house.objects.filter((o) => o.type === 'chair').map((o) => o.id)
  expect(chairs.length).toBeGreaterThan(1)
  expect(await run('select(house.objects.filter((o) => o.type === "chair"))')).toBe(
    `The person now has selected: ${chairs.join(', ')}`,
  )
  // The last one counts, each thing once; what the program made is there, what it removed is not.
  await run(
    'select("sofa"); const id = add("plant", {id: "fern", room: "living"}); select([id, "front-door", id, "cat"]); remove("cat")',
  )
  expect(await run('select([])')).toBe('The person now has selected: nothing')
  expect(seen).toEqual([
    { ids: chairs, steps: 0 },
    { ids: ['fern', 'front-door'], steps: 1 },
    { ids: [], steps: 1 },
  ])
  await expect(run('select("sofa"); throw new Error("no")')).rejects.toThrow('no')
  await expect(run('select(["sofa", "sofaa"])')).rejects.toThrow('sofaa')
  await expect(run('select("ground")')).rejects.toThrow('ground')
  expect(seen).toHaveLength(3)
  await expect(runTool(store, NO_VIEW).handler({ code: 'select("sofa")' })).rejects.toThrow('nothing to select in')
  // One that is gone is not the other one with its name.
  await run(
    'for (let i = 0; i < 2; i++) add("plant", {name: "Ivy", room: "living"}); select(["ivy", "ivy-2"]); remove("ivy")',
  )
  expect(seen.at(-1)!.ids).toEqual(['ivy-2'])
  // The person takes it back while the files of the house are read.
  const files = () => Promise.resolve(void store.undo()).then(() => ({}))
  await runTool(store, view, { files }).handler({ code: 'select(["sofa", add("plant", {id: "oak", room: "living"})])' })
  expect(seen.at(-1)!.ids).toEqual(['sofa'])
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

test('a view that is gone at once does not undo a change either', async () => {
  const store = new HouseStore({ original })
  const broken = () => {
    throw new Error('the view is gone')
  }
  const view = { current: broken, selected: () => null, show: () => {}, capture: broken, sheet: broken }
  for (const [id, more] of [
    ['lamp', ''],
    ['second', '; show({mode: "free"})'],
    ['third', '; look({from: "south"})'],
  ]) {
    const code = `add("floorlamp", {id: "${id}", room: "living"})${more}`
    const [{ text }] = (await runTool(store, view).handler({ code })) as any[]
    expect(text).toStartWith('Done.')
    expect(get(store, id!)).toBeDefined()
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

describe('the person sees what was changed', () => {
  /** What they are shown when they look at `view`, and what only has to be in sight. */
  const after = async (view: View, code: string) => {
    const [shown, revealed]: [ViewTarget[], string[]] = [[], []]
    const control: ViewControl = {
      current: () => ({ view }),
      selected: () => null,
      show: (target) => void shown.push(target),
      reveal: (id) => void revealed.push(id),
      capture: () => Promise.resolve(''),
    }
    const content = (await runTool(new HouseStore({ original }), control, {}).handler({ code })) as { text?: string }[]
    return { shown, revealed, text: content.map((one) => one.text ?? '').join('\n') }
  }
  const turn = (...ids: string[]) =>
    ids.map((id) => `set("${id}", {rotation: house.get("${id}").rotation + 5})`).join('\n')

  test('what is gone: the room it was in, and nothing moves where they see that', async () => {
    expect((await after('ground', 'remove("double-bed")')).shown).toEqual([{ view: 'upper', focus: 'bedroom' }])
    expect(await after('ground', 'remove("coffee-table")')).toMatchObject({ shown: [], revealed: ['living'] })
    expect((await after('upper', 'remove("snowman")')).shown).toEqual([{ view: 'outside' }])
  })

  test('on several floors: theirs if something was changed there, else the one with most', async () => {
    const both = await after('upper', turn('coffee-table', 'armchair', 'double-bed'))
    expect(both.shown).toEqual([{ view: 'upper', focus: 'double-bed' }])
    expect(both.text).toContain("Changed where they don't look now: ground (coffee-table and armchair)")
    expect((await after('outside', turn('coffee-table', 'armchair', 'double-bed'))).shown).toEqual([
      { view: 'ground', focus: 'living' },
    ])
    expect((await after('ground', turn('armchair', 'pickup'))).shown).toEqual([{ view: 'ground', focus: 'armchair' }])
    expect((await after('outside', 'for (const r of house.rooms) set(r.id, {walls: "#ddeeff"})')).shown).toHaveLength(1)
  })

  test('a color moves them only if they do not see it, the time of day never', async () => {
    expect(await after('ground', 'set("kitchen", {walls: "#ddeeff"})')).toMatchObject({
      shown: [],
      revealed: ['kitchen'],
    })
    expect(await after('ground', 'set("scene", {time: "evening"})')).toMatchObject({ shown: [], revealed: [] })
    expect(
      (await after('ground', 'set("scene", {time: "evening"}); set("double-bed", {surface: "red"})')).shown,
    ).toEqual([{ view: 'upper', focus: 'double-bed' }])
  })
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

test('the helper hears which windows a new wall or a lower roof cuts through', async () => {
  const { run } = setup()
  const { text } = await run(
    'add("wall", {id: "new", from: [2, 0], to: [2, 3]}, "ground"); set("garage-roof", {eaves: 2})',
  )
  expect(text).toContain('living-window-south meets the wall new')
  expect(text).toMatch(/garage-door reaches [\d.]+ m, but the roof slope leaves only/)
  // Before it is done, too.
  const { text: tried } = await run('return check({id: "stairs"}, {position: house.get("double-bed").position})')
  expect(tried).toContain('bed stands over the opening the stairs come up through')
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

test('cables in one view: the picture is as near as they allow, and the change is told in metres', async () => {
  const { store, run, taken } = setup()
  await run(`
    add("fusebox", {id: "box", room: "hall", against: "south"})
    add("socket", {id: "s", room: "hall", against: "north"})
    add("power", {id: "c", stops: ["box", "s"]})`)
  expect(taken).toEqual([{ view: 'ground', lines: true, focus: 'box', around: ['s', 'c'] }])
  const { text } = await run('set("s", {room: "living", against: "north"})')
  expect(text).toMatch(/changed c: takes another way, [\d.]+ m -> [\d.]+ m\n/)
  const parts = [
    { shape: 'box', size: [1, 1, 0.1], at: [0, 0, 0.05], surface: 'wood' },
    { shape: 'box', size: [1, 1, 0.1], at: [0, 0, 0.5], surface: 'wood' },
  ]
  await run(`add("custom", {id: "p", name: "P", room: "craft", parts: ${JSON.stringify(parts)}})`)
  const change = async (list: unknown) => (await run(`set("p", {parts: ${JSON.stringify(list)}})`)).text
  expect(await change([parts[0], { ...parts[1], surface: 'red' }])).toContain('changed p: 1 of 2 parts changed')
  expect(await change([parts[0]])).toContain('changed p: parts 2 -> 1')
  expect(store.house.objects.find((o) => o.id === 'p')!.parts).toHaveLength(1)
})

test('a host gives a program plain data and functions by name', async () => {
  const functions = () => ({ twice: (n: unknown) => Number(n) * 2 })
  const data = { floor: { rooms: [1, 2] } }
  expect(await runProgram('return floor.rooms.map(twice)', functions, { data })).toEqual({ value: [2, 4], logs: [] })
})

test('programs run on a page that has no crypto.randomUUID', async () => {
  const { run } = setup()
  // What the browser leaves out on a page that comes neither by https nor from localhost.
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
  try {
    expect((await run('set("front-door", {surface: "#2f6b45"})')).text).toStartWith('Done.')
    expect(await runProgram('return 1 + 1', () => ({}), { foreign: true })).toEqual({ value: 2, logs: [] })
  } finally {
    Reflect.deleteProperty(crypto, 'randomUUID')
  }
  expect(crypto.randomUUID()).toHaveLength(36)
})

test('a film is shown whatever the program did to the house besides', async () => {
  const film = 'film([[{focus: "house", from: "south", height: 5}, {orbit: 40, seconds: 4}]])'
  const shows = async (code: string, photos?: { fill(house: House): House }) => {
    let films = 0
    const store = new HouseStore({ original, ...(photos && { photos }) })
    const tool = runTool(store, NO_VIEW, { onFilms: () => films++ })
    await tool.handler({ code: code + film })
    return films
  }
  expect(await shows('')).toBe(1)
  // What comes to nothing leaves the store with the house it had, and photos give it another one than the program made.
  expect(await shows('set("scene", {time: house.get("scene").time}); ')).toBe(1)
  expect(
    await shows('const {position} = house.get("sofa"); set("sofa", {at: [3, 3]}); set("sofa", {at: position}); '),
  ).toBe(1)
  expect(await shows('set("sofa", {surface: "red"}); ', { fill: (house) => ({ ...house }) })).toBe(1)
})

test('a photo the store brings into the house is no unknown material', async () => {
  const material = { image: 'data:image/png;base64,iVBORw0KGgo=', size: [1, 1] as [number, number] }
  const photos = {
    fill: (house: House): House =>
      JSON.stringify(house.objects).includes('photo-3k9f')
        ? { ...house, materials: { ...house.materials, 'photo-3k9f': material } }
        : house,
  }
  const store = new HouseStore({ original, photos })
  const tool = runTool(store, NO_VIEW, { materials: { brick: '' } })
  const run = async (code: string) => ((await tool.handler({ code })) as any[])[0].text as string
  const text = await run('set("sofa", {surface: "photo-3k9f"}); return problems()')
  expect(text).toContain('surface')
  expect(text).not.toContain('no material')
  expect(store.house.materials).toHaveProperty('photo-3k9f')
  expect(await run('set("sofa", {surface: "photo-0000"})')).toContain('no material or color "photo-0000"')
})

test('a pattern that is taken away while things still have it is told, once and only for them', async () => {
  const { run } = setup()
  const svg = '<svg viewBox="0 0 9 9"><rect width="9" height="9" fill="#d9773a"/></svg>'
  await run('set("armchair", {surface: "brik"})')
  await run(
    `pattern("roses", {svg: '${svg}', size: [0.4, 0.4]}); set("living", {walls: "roses"}); set("sofa", {surface: "roses"})`,
  )
  const { text } = await run('pattern("roses", null)')
  expect(text).toContain('- pattern "roses" gone')
  expect(text.match(/^- living: there is no material or color "roses"/gm)).toHaveLength(1)
  expect(text.match(/^- sofa: there is no material or color "roses"/gm)).toHaveLength(1)
  // That one was wrong before.
  expect(text).not.toContain('"brik"')
  expect((await run(`pattern("lilies", {svg: '${svg}'})`)).text).not.toContain('Check these')
})

test('check with a type and a place is about a new one, also when there is a thing called like it', async () => {
  const { run } = setup()
  const { position } = original.objects.find((o) => o.id === 'sofa')!
  const at = `{room: "living", at: ${JSON.stringify(position)}}`
  const { text } = await run(`return check("sofa", ${at})`)
  expect(text).toContain('sofa-2 overlaps sofa')
  // Whoever meant the one that is there reads how to say so.
  expect(text).toContain('check({id: "sofa"}, …)')
  expect((await run(`return check({id: "sofa"}, ${at})`)).text).toBe('[]')
  // Without a place it can only be that one.
  expect((await run('return check("sofa", {size: [2, 0.9, 0.8]})')).text).toBe('[]')
  // In a row the first one is in the way of the second.
  const row = await run(`const placed = []
    for (const x of [1, 1.2, 2]) {
      const place = {room: "living", at: [x, 6.6]}
      if (!check("chair", place).length) placed.push(add("chair", place))
    }
    return placed.map((id) => house.get(id).x)`)
  expect(row.text).toContain('\n[1,2]')
  await expect(run('return check("sofa", {room: "livin", at: [1, 1]})')).rejects.toThrow('did you mean "living"')
})

test('a list of ids may be empty: nothing happens to nothing', async () => {
  const { store, run } = setup()
  const { text } = await run(`set("front-door", {surface: "#2f6b45"})
    const none = house.objects.filter((o) => o.type === "piano").map((o) => o.id)
    set(none, {on: true}); set(none, {at: [1, 1]}); remove(none)`)
  expect(text).toBe('Done.\n- changed front-door: surface #8c3b2e -> #2f6b45')
  expect(store.history).toHaveLength(1)
  await expect(run('set([])')).rejects.toThrow('the fields to change are missing')
})

test('more warnings than fit are counted, and problems() has all of them', async () => {
  const { run, store } = setup()
  const row = 'for (let i = 0; i < 6; i++) add("chair", {id: "c" + i, room: "living", at: [2.2 + i * 0.1, 6.6]})'
  const { text } = await run(`${row}\nreturn problems()`)
  const all = JSON.parse(text.split('\n').at(-1)!) as string[]
  expect(all.length).toBeGreaterThan(9)
  expect(text).toContain(
    `Check these, ${all.length} in all:\n- overlap (${all.length}): c0, c1, c2, c3, c4; the first: ${all[0]}\nreturn problems({kind: "overlap"}) lists those of one kind, problems() all\n`,
  )
  expect(JSON.parse((await run('return problems({kind: "overlap"})')).text)).toEqual(all)
  expect((await run('return problems({kind: "door"})')).text).toBe('[]')
  expect(JSON.parse((await run('return problems({id: "c5", kind: "overlap"})')).text).length).toBeLessThan(all.length)
  // A thing itself is no question for a kind, although it has one.
  expect((await run('return problems(house.get("c5"))')).text).toBe((await run('return problems("c5")')).text)
  await expect(run('return problems({kind: "doors"})')).rejects.toThrow('kind must be one of plan, door, way, stairs')
  // As it says: in the next program, until something else is changed.
  expect(JSON.parse((await run('return problems()')).text)).toEqual(all)
  expect((await run('remove(["c1", "c2", "c3", "c4", "c5"])')).text).not.toContain('Check these')
  expect((await run('return problems()')).text).toBe('[]')
  store.restore()
  expect((await run('return problems()')).text).toBe('[]')
})

test('problems() is not about a change that was taken back, nor about what the person did since', async () => {
  const wrong = applyOps(original, [{ op: 'set', id: 'sofa', item: { surface: 'brik' } }]).house
  const store = new HouseStore({ original: wrong })
  const tool = runTool(store, NO_VIEW, { materials: { velvet: '' } })
  const run = async (code: string) => ((await tool.handler({ code })) as any[])[0].text as string
  await run('set("sofa", {surface: "velvet"})')
  expect(await run('return problems()')).toBe('[]')
  store.undo()
  expect(await run('return problems()')).toBe('[]')
  await run('set("sofa", {surface: "velvet"})')
  const { position } = original.objects.find((o) => o.id === 'sofa')!
  store.edit([{ op: 'set', id: 'armchair', item: { position } }])
  expect(await run('return problems()')).toBe('[]')
})

test('walls, roofs and what is on them have a middle and ends, as the prompt says', async () => {
  const { run } = setup()
  const { text } =
    await run(`const wall = house.get("g-south"), roof = house.get("main-roof"), chimney = house.get("chimney")
    const without = Object.entries(house).filter(([name]) => !["floors", "lines", "circuits", "underlays"].includes(name))
      .flatMap(([, list]) => Array.isArray(list) ? list : [])
      .filter((one) => !["x", "y", "west", "east", "south", "north"].every((key) => Number.isFinite(one[key])))
    return [[wall.x, wall.y], [roof.x, roof.y, roof.west, roof.north], [chimney.x, chimney.west, chimney.north],
      house.get("bedroom-skylight").north < 1.7 + 0.6, without.map((one) => one.id)]`)
  expect(text).toBe('[[5,0],[5,4,-0.15,8.15],[3.2,2.9,5.2],true,[]]')
})

test('a window in a roof ends where the 3D model has it, on every slope', () => {
  const item: RoofItem = { id: 'light', type: 'skylight', position: [0, 0], size: [0.8, 1.4] }
  const rest: Omit<Roof, 'type'> = {
    id: 'roof',
    rect: [0, 0, 10, 8],
    eaves: 3,
    pitch: 40,
    overhang: 0.4,
    surface: 'red',
    items: [],
  }
  const roofs = (['gable', 'hip', 'shed', 'flat'] as const).flatMap((type) =>
    (['x', 'y'] as const).map((ridge) => ({ ...rest, type, ridge, ...(ridge === 'y' && { fall: 'east' }) }) as Roof),
  )
  for (const one of roofs) {
    for (const position of [
      [5, 1.5],
      [5, 6.5],
      [1.5, 4],
      [8.5, 4],
    ] as [number, number][]) {
      const bounds = roofItemBounds(one, { ...item, position })
      const built = skylightArea(one, { ...item, position })
      for (const [i, edge] of bounds.entries()) expect(edge, JSON.stringify([one, position])).toBeCloseTo(built[i]!, 6)
    }
  }
})

test('that the house became a flat, or has another name, is told', () => {
  const building = { storey: 3, storeys: 5, rect: [-5, -5, 15, 13] }
  const { house: flat } = applyOps(original, [{ op: 'set', id: 'house', item: { building } }])
  expect(differences(original, flat)).toEqual([
    'changed: house "Example house", a flat on storey 3 (0 = ground floor) of a building with 5 storeys, outer faces x -5..15, y -5..13',
  ])
  expect(newsFor(flat, original)).toEqual(['changed: house "Example house", a house of its own, not a flat'])
  expect(differences(original, { ...original, name: 'Summer house' })).toEqual([
    'changed: house "Summer house", a house of its own, not a flat',
  ])
})

describe('a picture from a place of its own', () => {
  const cable = {
    floor: 'ground',
    path: [
      [4.9, 7.9, 0.3],
      [4.9, 7.9, 2.3],
      [4.9, 1, 2.3],
    ],
  }
  test('looks at a thing or a point, in the house as it is', async () => {
    const { run, taken } = setup()
    const { text, pictures } = await run(
      'look({at: [1, 1.2, 1.6], focus: "sofa"}); look({at: [12, -8, 3], focus: [5, 4, 2]})',
    )
    expect(pictures).toBe(2)
    expect(text).not.toContain('Error')
    expect(taken).toEqual([
      { at: [1, 1.2, 1.6], focus: 'sofa' },
      { at: [12, -8, 3], look: [5, 4, 2] },
    ])
    for (const target of taken) expect(resolve(original, target, 'ground').view).toBe('outside')
  })
  test('upstairs it says how high the floor is, and with a view that floor is open', async () => {
    const { run, taken, captions } = setup()
    const low = floorElevation(original, 'upper')
    await run(`look({at: [0.6, 3.5, house.get("upper").elevation + 1.6], focus: "wardrobe"})
      look({at: [0.6, 3.5, ${low + 1.6}], focus: "wardrobe", view: "upper"})
      look({at: [0.6, 3.5, 1.6], focus: "wardrobe", view: "upper"})`)
    expect(taken.map(({ view }) => view)).toEqual([undefined, 'upper', 'upper'])
    expect(captions[0]).toBe(
      `Picture: from [0.6, 3.5, ${low + 1.6}], in bedroom on upper, 1.6 m above its floor (elevation ${low}), at wardrobe`,
    )
    expect(captions[2]).toContain(`below upper, whose floor is at ${low}: z counts from the ground`)
  })
  test('with the cables, from inside of the room; one in focus shows them by itself', async () => {
    const { run, taken } = setup()
    await run(`const id = add("power", ${JSON.stringify(cable)})
      look({at: [1, 4, 1.6], focus: id}); look({at: [1, 4, 1.6], focus: "sofa", lines: true, view: "ground"})
      look({at: [1, 4, 1.6], focus: id, lines: false, underlay: false})`)
    const focus = taken[0]!.focus
    expect(taken.slice(0, 3)).toEqual([
      { at: [1, 4, 1.6], focus, lines: true },
      { at: [1, 4, 1.6], focus: 'sofa', lines: true, view: 'ground' },
      { at: [1, 4, 1.6], focus, lines: false, underlay: false },
    ])
  })
  test('says why nothing can be seen from there', async () => {
    const { run, captions } = setup()
    await run(`look({at: [4.62, 1.55, 3.6], focus: "double-bed"}); look({at: [-4, -4, -1], focus: "house"})
      look({at: [5, 3.9, 1.6], focus: "sofa"}); look({at: [1, 1.2, 1.6], focus: "wardrobe", view: "ground"})`)
    expect(captions[0]).toContain('The camera is inside of wardrobe.')
    expect(captions[1]).toContain('The camera is below the ground: z counts from the ground.')
    expect(captions[2]).toMatch(/The camera is in the wall \S+ or right at it\./)
    expect(captions[3]).toContain('wardrobe is on upper, which view: "ground" doesn\'t show; leave view out.')
  })
  test('what makes no sense with it is an error', async () => {
    const { run, taken } = setup()
    for (const [more, wrong] of [
      ['focus: "sofa", from: "north"', 'leave out from'],
      ['focus: "sofa", eyes: "armchair"', 'leave out eyes'],
      ['focus: "sofa", alone: true', 'leave out alone'],
      ['view: "ground"', 'what does it look at?'],
      ['focus: []', 'what does it look at?'],
    ] as const)
      await expect(run(`look({at: [1, 1, 1.6], ${more}})`)).rejects.toThrow(wrong)
    await expect(run('look({at: [1, 1, "high"], focus: "sofa"})')).rejects.toThrow('look: ')
    await expect(run('show({at: [1, 1, 1.6], focus: "sofa"})')).rejects.toThrow('a film of one key')
    expect(taken).toEqual([])
  })
})

describe('what a change did besides', () => {
  test('what went with a thing is told, unless the program named it itself', async () => {
    const { run } = setup()
    const { text } = await run('remove("living-window-west"); remove(["g-west", "g-hall-east"])')
    expect(text).toContain('\n- removed living-window-west\n')
    expect(text).toContain('\n- removed g-west\n')
    expect(text).toContain('\n- removed g-hall-east, with kitchen-door and study-door\n')
  })

  test('of a floor its rooms and things, a long list in short', async () => {
    const { run, store } = setup()
    const { rooms } = store.house.floors[1]!
    const things = store.house.objects.filter(({ floor }) => floor === 'upper')
    const { text } = await run('remove("upper")')
    const names = rooms.map(({ id }) => id).join(', ')
    expect(text).toMatch(new RegExp(`- removed upper, with ${names}.* and ${rooms.length + things.length - 6} more\\n`))
  })

  test('a wall that is gone leaves rooms open to the outside, or to each other', async () => {
    const { run } = setup()
    const { text } = await run('remove("g-hall-east")')
    // Hall, kitchen and study are one now: a way, no fault.
    expect(text).not.toContain('no wall on')
    expect((await run('remove("g-north")')).text).toContain('no wall on the north')
  })

  test('a room that is told of together with others is found by its own name', async () => {
    const { run } = setup()
    await run('remove(["kitchen-door", "study-door"])')
    expect((await run('return problems("study")')).text).toContain('no way leads into study:')
  })

  test('what one does not get to any more, once and only when it is new', async () => {
    const { run } = setup()
    const across = 'add("shelf", {at: [2.5, 4.6], size: [4.7, 0.4, 2], name: "Rack"}, "ground")'
    const { text } = await run(across)
    const line = text.split('\n').filter((one) => one.includes("can't get"))
    expect(line).toEqual([expect.stringMatching(/^- rack is in the way in Living room \(living\): /)])
    expect((await run('return problems({kind: "way"})')).text).toContain('rack')
    expect((await run('set("sofa", {surface: "red"})')).text).not.toContain("can't get")
  })

  test('another window saves while a program runs: it is refused, and the change there stays', async () => {
    const storage = new Memory()
    const [here, there] = [0, 1].map(() => new HouseStore({ original, storage, lasting: true, real: () => original }))
    const tool = runTool(here!, NO_VIEW)
    const running = tool.handler({ label: 'mine', code: 'set("sofa", {surface: "blue"})' })
    there!.edit([{ op: 'set', id: 'sofa', surface: 'red' }])
    await expect(running).rejects.toThrow('Run it again')
    expect([get(here!, 'sofa').surface, get(new HouseStore({ original, storage }), 'sofa').surface]).toEqual([
      'red',
      'red',
    ])
  })
})

test('a wall moves with what hangs on it, in one step, and what stayed is told', async () => {
  const { store, run } = setup()
  const { text } = await run('return moveWall("g-hall-west", 0.5, {to: "living"}).includes("sofa")', 'Larger hall')
  expect(text).toContain('moveWall: stairs stood at that wall and stayed')
  expect(text).toContain('sofa')
  expect(get(store, 'sofa').position[0]).toBeCloseTo(3.94)
  expect(store.history).toEqual(['Larger hall'])
  const caught = await run('try { moveWall("g-east", 1) } catch (e) { return e.message }')
  expect(caught.text).toContain('at most 0.5 m that way')
  const room = await run(
    'remove("study"); add("room", {name: "Office", at: [8.5, 6]}, "ground"); return house.get("office").area',
  )
  expect(room.text).toMatch(/\b9\.\d+$/)
})

test('rooms in one step: added, divided and joined, with what one may not expect', async () => {
  const { store, run } = setup()
  const { text } = await run(
    'const id = addRoom({beside: "living", side: "west", size: [4, 3], name: "Guests"}); return [id, house.get(id).area, house.get(id + "-door").wall]',
    'A room for guests',
  )
  expect(text).toContain('addRoom: "guests" has no window yet.')
  expect(text).toMatch(/guests[^]*g-west/)
  expect(store.history).toEqual(['A room for guests'])
  const two = await run('return split("living", {side: "north", size: 3, name: "Dining"})')
  expect(two.text).toContain('dining')
  expect(two.text).toContain('rug')
  const one = await run('join("living", "dining", {name: "Large room"}); return house.get("living").name')
  expect(one.text).toContain('gone with the wall: dining-door')
  expect(one.text).toContain('Large room')
  const caught = await run('try { split("living", {side: "north", size: 9}) } catch (e) { return e.message }')
  expect(caught.text).toContain('size must be')
  await expect(run('join("living", "sofa")')).rejects.toThrow('sofa')
})

test('without a screen it tells what was changed, and nothing of who sees it', async () => {
  const content = (await runTool(new HouseStore({ original }), NO_VIEW).handler({
    code: 'addStorey({name: "Attic"}); set("sofa", {surface: "red"}); return house.floors.length',
  })) as { type: string; text?: string }[]
  const text = content.map((one) => one.text).join('\n')
  expect(content).toHaveLength(1)
  expect(text).toContain('added "attic"')
  expect(text).toMatch(/^3$/m)
  expect(text).not.toMatch(/person|picture|look now/)
  // Asked for a picture, it says that there is none.
  const asked = (await runTool(new HouseStore({ original }), NO_VIEW).handler({ code: 'look("sofa")' })) as {
    text?: string
  }[]
  expect(asked.at(-1)!.text).toContain('go by the numbers')
  expect(() => new HouseStore(original as never)).toThrow('new HouseStore({ original: house })')
})

test('programs from anybody can not stop the clock with a regular expression', async () => {
  const code = 'return /^(a+)+$/.test("a".repeat(40) + "!")'
  const tool = runTool(new HouseStore({ original }), NO_VIEW, { foreign: true })
  const began = performance.now()
  await expect(Promise.resolve(tool.handler({ code }))).rejects.toThrow('Nothing was changed')
  expect(performance.now() - began).toBeLessThan(3000)
  const fine = await tool.handler({ code: 'return "sofa-2".match(/^sofa-([0-9]+)$/)[1]' })
  expect(fine).toMatchObject([{ text: '2' }])
})

test('a storey in one step, then divided', async () => {
  const { run } = setup()
  const { text } = await run(
    'const all = addStorey({name: "Attic", room: "Loft"}); const bath = split(all, {side: "south-east", size: [3, 2], name: "Upper bath"}); return [all, bath, house.get(bath).area, house.get("main-roof").eaves]',
    'One more storey',
  )
  expect(text).toContain('addStorey: "attic" is one room, "loft"')
  expect(text).toMatch(/loft[^]*upper-bath[^]*7\.15/)
  const caught = await run('try { addStorey({on: "ground"}) } catch (e) { return e.message }')
  expect(caught.text).toContain('addStorey takes id, name, height')
})

test('a new bathroom is not a change of the bath that is called so', async () => {
  const { text } = await setup().run('return split("bedroom", {side: "west", size: 2, name: "Bathroom", from: "bath"})')
  expect(text).toContain('added "bathroom"')
  expect(text).not.toContain('changed bathroom')
})

test('a pattern that something can not do without stays', async () => {
  const storage = new Memory()
  const store = new HouseStore({ original, storage })
  const { handler } = runTool(store, { current: () => ({}), selected: () => null, show: () => {}, capture: async () => '' }) // prettier-ignore
  const run = (code: string) => handler({ code })
  const svg = '<svg viewBox="0 0 9 9"><rect width="9" height="9" fill="#d9773a"/></svg>'
  await run(`pattern("red", { svg: '${svg}' })\nadd("underlay", { id: "old-plan", surface: "red", position: [3, 3] })`)
  await expect(run('pattern("red", null)')).rejects.toThrow(/pattern "red" is still needed: underlay "old-plan"/)
  await run('remove("old-plan")\npattern("red", null)')
  expect(store.house.materials.red).toBeUndefined()
  expect(new HouseStore({ original, storage }).unreadable).toBe(false)
})
