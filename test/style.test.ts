import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { checkHouse } from '../src/index.js'
import {
  type GrowOptions,
  checkScenery,
  describeScenery,
  growScenery,
  type Scenery,
  styleLines,
  STYLES,
  styleText,
} from '../src/scenery/index.js'
import { plainHouse } from '../src/scenery/plain.js'
import { styleFiles } from './styles'

const PLACE: Scenery = {
  seed: 5,
  style: 'box',
  ground: { size: 200, hills: 9 },
  village: { houses: 14, ways: ['Mill Lane', 'Church Way'] },
  trees: 10,
}
/** A box with one room, `say` of it told to have something else. */
const style = (change = '', before = ''): string => `${before}
export default function house(plot, dice) {
  const [w, s, e, n] = [1, 1, plot.wide - 1, 1 + dice.between('deep', 6, 9)]
  const outline = [[w, s], [e, s], [e, n], [w, n]]
  const house = {
    version: 1,
    name: 'Box',
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [0, 0, plot.wide, plot.deep], zones: [] },
    materials: {},
    floors: [{
      id: 'ground', name: 'Ground', height: 3,
      walls: outline.map((from, i) => ({ id: 'wall-' + i, from, to: outline[(i + 1) % 4], thickness: 0.3, exterior: true, openings: [] })),
      rooms: [{ id: 'room', name: 'Room', outline, floor: 'planks', walls: '#ffffff' }],
    }],
    roofs: [{ id: 'roof', type: 'gable', rect: [w, s, e, n], eaves: 3, pitch: dice.whole('pitch', 30, 45), ridge: 'x', overhang: 0.4, surface: 'rooftiles', items: [] }],
    objects: [],
  }
  ${change}
  return house
}`
const grow = (text: string, more: Partial<Scenery> = {}, options: GrowOptions = {}) =>
  growScenery({ ...PLACE, ...more }, { styleOf: () => text, ...options })

describe('a style as a program', () => {
  test('makes a house for each plot, always the same', async () => {
    const { grown, problems, style: wrong } = await grow(style())
    expect({ problems, wrong }).toEqual({ problems: [], wrong: [] })
    expect(grown!.style).toBe('box')
    expect(grown!.houses).toHaveLength(14)
    expect((await grow(style())).grown).toEqual(grown)
    // It stands where the program has put it: a metre behind the front of its plot.
    for (const { id, at, half, rotation, walls } of grown!.houses) {
      const plot = grown!.plots.find((one) => one.id === id)!
      const turn = ((rotation + 90) * Math.PI) / 180
      const deeper = (at[0] - plot.at[0]) * Math.cos(turn) + (at[1] - plot.at[1]) * Math.sin(turn)
      expect(deeper).toBeCloseTo((walls[1] + walls[3]) / 2 - plot.half[1], 2)
      expect(walls[1]).toBeCloseTo(0.85, 3)
      expect(half[0]).toBeLessThan(plot.half[0])
    }
  })

  test('hears about its plot', async () => {
    const { grown } = await grow(style('house.name = JSON.stringify(plot)'))
    const plots = grown!.houses.map(({ house }) => JSON.parse(house.name))
    expect(Object.keys(plots[0])).toEqual(['id', 'at', 'number', 'wide', 'deep', 'edges', 'free', 'slope', 'central'])
    expect(new Set(plots.map(({ edges }) => edges.front))).toEqual(new Set(['square', 'street']))
    const sides = plots.flatMap(({ edges }) => [edges.left, edges.right, edges.back])
    expect(new Set(sides)).toEqual(new Set(['neighbour', 'open', 'street']))
    for (const { free, edges, wide, deep } of plots) {
      expect(edges.left === 'neighbour').toBe(free.left < 8)
      expect([wide >= 11, wide <= 16, deep]).toEqual([true, true, 18])
    }
    const slopes = plots.flatMap(({ slope }) => Object.values(slope) as number[])
    expect(Math.max(...slopes)).toBeGreaterThan(0.3)
    expect(Math.min(...slopes)).toBeLessThan(-0.3)
  })

  test('has a street only on the side where one is, and hears of far plots when they are large', async () => {
    const seen = async (room: string, more: Partial<Scenery>) => {
      const ways = ['A', 'B', 'C', 'D', 'E']
      const text = style('house.name = JSON.stringify(plot)', `export const room = ${room}\n`)
      const small = text.replace("dice.between('deep', 6, 9)", '4')
      const { grown } = await grow(small, { village: { houses: 60, ways }, ...more })
      return new Map(grown!.houses.map(({ id, house }) => [id, JSON.parse(house.name)]))
    }
    const small = await seen('{ wide: [6, 6], deep: 6 }', { seed: 5 })
    expect(small.get('square-9').edges).toMatchObject({ right: 'street', back: 'open' })
    const large = await seen('{ wide: [24, 24], deep: 30 }', {
      seed: 1,
      ground: { size: 340 },
      village: { houses: 14, ways: ['A', 'B', 'C', 'D', 'E'] },
    })
    expect(large.get('d-r1').free.right).toBeLessThan(18)
  })

  test('says how large its plots are, also at the square', async () => {
    const { grown } = await grow(style('', 'export const room = { wide: [13, 14], deep: 22 }\n'))
    for (const { half, way } of grown!.plots) {
      expect(half[1]).toBe(11)
      expect(half[0] * 2).toBeGreaterThanOrEqual(13)
      if (!way) expect(half[0]).toBe(6.5)
    }
    expect(describeScenery(grown!)).toContain('Square, 44 m across')
    const wrong = await grow(style('', 'export const room = { wide: [3, 40], deep: 18 }\n'))
    expect(wrong.grown).toBeUndefined()
    expect(styleLines(wrong.style)).toEqual([
      "The style can't be used: room must be like { wide: [11, 16], deep: 18 }: wide from 6 to 24 m, deep from 6 to 30 m",
    ])
  })

  test('keeps everything else when it takes one decision more', async () => {
    const before = await grow(style())
    const after = await grow(style("if (dice.chance('red', 0.5)) house.roofs[0].surface = 'rooftiles:#a04030'"))
    const shape = ({ grown }: typeof before) =>
      grown!.houses.map(({ house: { roofs, floors } }) => ({ floors, roof: { ...roofs[0], surface: '' } }))
    expect(shape(after)).toEqual(shape(before))
    expect(new Set(after.grown!.houses.map(({ house }) => house.roofs[0]!.surface)).size).toBe(2)
  })

  test('has another house where a plot has a seed of its own', async () => {
    const [before, after] = [await grow(style()), await grow(style(), { changes: { 'mill-lane-l1': { seed: 2 } } })]
    const changed = after.grown!.houses.filter(({ id, house }) => {
      const old = before.grown!.houses.find((one) => one.id === id)!
      return JSON.stringify(old.house) !== JSON.stringify(house)
    })
    expect(changed.map(({ id }) => id)).toEqual(['mill-lane-l1'])
  })
})

describe('a house that can not be shown', () => {
  const plain = ({ grown }: Awaited<ReturnType<typeof grow>>) =>
    grown!.houses.filter((house) => house.plain).map(({ id }) => id)

  test('is a plain one when the program fails there, with the line', async () => {
    const found = await grow(style("if (plot.id === 'square-1') {\n    house.none.there = 1\n  }"))
    expect(plain(found)).toEqual(['square-1'])
    expect(found.style).toEqual([
      { severity: 'error', message: expect.stringContaining('undefined'), line: 19, plots: ['square-1'] },
    ])
    expect(styleLines(found.style)[0]).toStartWith('square-1 got a plain house: line 19: ')
    expect(describeScenery(found.grown!)).toContain('A plain house stands on square-1: the style has none for it.')
    // The others are what they were.
    const all = await grow(style())
    expect(found.grown!.houses.filter((house) => !house.plain)).toEqual(
      all.grown!.houses.filter(({ id }) => id !== 'square-1'),
    )
  })

  test('is a plain one when it has errors, and the same error in many is told once', async () => {
    const found = await grow(style("if (plot.at === 'way') house.floors[0].walls[1].thickness = -plot.number"))
    expect(found.style).toEqual([
      { severity: 'error', message: expect.stringContaining('wall "wall-1": thickness'), plots: plain(found) },
    ])
    expect(found.style[0]!.plots.length).toBeGreaterThan(4)
    expect(styleLines(found.style)[0]).toMatch(
      /^[\w-]+, [\w-]+, [\w-]+ and \d+ more got a plain house: floor "ground", wall "wall-1"/,
    )
  })

  test('is a plain one when it is larger than its plot, roof and all', async () => {
    const roof = await grow(style("if (plot.id === 'square-2') house.roofs[0].overhang = 2"))
    expect(plain(roof)).toEqual(['square-2'])
    expect(roof.style[0]!.message).toBe(
      'roof "roof" with its overhang reaches 1 m beyond the left of its plot: x is from 0 to plot.wide, y from 0 at the front to plot.deep',
    )
    const crane = `house.objects.push({ id: 'crane', type: 'custom', position: [plot.wide / 2, 1], rotation: 0,
      parts: [{ shape: 'box', size: [0.2, 9, 0.2], at: [0, 4.5, 4], surface: 'wood' }] })`
    // Its beam goes to the back, where there is room; turned round it is over the street.
    expect((await grow(style(crane))).style).toEqual([])
    const [over] = (await grow(style(crane.replace('rotation: 0', 'rotation: 180')))).style
    expect(over!.message).toStartWith('object "crane" reaches 8 m beyond the front of its plot')
  })

  test('is a plain one also when only its rooms, its building or its trees are larger', async () => {
    const wide = '[[-90, -90], [90, -90], [90, 90], [-90, 90]]'
    const tree = (size: number) =>
      `house.objects.push({ id: 'tree', type: 'tree', position: [3, 14], rotation: 0, size: [${size}, ${size}, 6] })`
    expect((await grow(style(tree(4)))).style).toEqual([])
    for (const [change, says] of [
      [`house.floors[0].rooms[0].outline = ${wide}`, 'room "room" reaches 9'],
      [
        "house.building = { storey: 0, storeys: 3, rect: [-90, -90, 90, 90], surface: 'plaster' }",
        'its building reaches',
      ],
      [tree(40), 'object "tree" reaches 16.5 m beyond the left'],
    ] as const) {
      const found = await grow(style(change))
      expect(plain(found)).toHaveLength(14)
      expect(found.style[0]!.message).toStartWith(says)
    }
  })

  test('is a plain one when it holds too much', async () => {
    const trees = (many: number) =>
      `for (let i = 0; i < ${many}; i++) house.objects.push({ id: 'tree-' + i, type: 'tree', position: [4, 4], rotation: 0, size: [3, 3, 5] })`
    expect((await grow(style(trees(40)))).style).toEqual([])
    const [found] = (await grow(style(trees(60)))).style
    expect(found!.message).toStartWith('it holds too much: 18')
    const mirrored = `house.objects.push({ id: 'wood', type: 'custom', position: [4, 4], rotation: 0,
      parts: Array.from({ length: 15 }, () => ({ shape: 'piece', piece: 'tree', mirror: 'xy' })) })`
    expect((await grow(style(mirrored))).style[0]!.message).toStartWith('it holds too much: 18')
  })

  test('is a plain one without outer walls', async () => {
    for (const change of [
      'house.floors[0].walls = []; house.floors[0].rooms = []',
      'for (const wall of house.floors[0].walls) wall.exterior = false',
    ]) {
      const found = await grow(style(change))
      expect(plain(found)).toHaveLength(14)
      expect(found.style[0]!.message).toStartWith('it has no outer walls: walls with exterior: true, or for a tent')
      for (const { at, half, walls } of found.grown!.houses)
        expect([...at, ...half, ...walls].every(Number.isFinite)).toBe(true)
    }
  })

  test('is a plain one when it is no data, or far too much of it', async () => {
    const none = await grow(`export default (plot) => plot.id === 'square-1' ? undefined : { me: () => 1 }`)
    expect(plain(none)).toHaveLength(14)
    const much = await grow(style("if (plot.id === 'square-1') house.name = 'x'.repeat(400000)"))
    expect(styleLines(much.style)).toEqual(['square-1 got a plain house: it gives back more than 300 kB'])
  })

  test('is a plain one that has nothing wrong with it, on every plot', () => {
    const edges = { front: 'street', right: 'open', back: 'open', left: 'open' } as const
    const free = { left: 9, right: 9, back: 9 }
    const slope = { front: 0, right: 0, back: 0, left: 0 }
    for (const [wide, deep] of [
      [6, 6],
      [11, 18],
      [24, 30],
    ] as const) {
      const house = plainHouse({ id: 'a-l1', at: 'way', number: 1, wide, deep, edges, free, slope, central: 1 })
      expect(checkHouse(house)).toEqual([])
    }
  })
})

describe('a house without walls', () => {
  const TENT = `house.floors[0].walls = []
    house.roofs = []
    const round = Array.from({ length: 12 }, (_, i) => [5 + 2 * Math.cos(i * Math.PI / 6), 4 + 1.5 * Math.sin(i * Math.PI / 6)])
    house.floors[0].rooms[0].outline = round.map((p) => p.map((n) => Math.round(n * 1000) / 1000))
    house.objects = [{ id: 'cloth', type: 'custom', position: [5, 4], rotation: 0, parts: [
      { shape: 'box', size: [4, 3, 2], surface: 'fabric:#d8c8a0' },
      { shape: 'box', size: [0.05, 7, 0.05], at: [0, 0, 1], surface: 'fabric:#d8c8a0' },
    ] }]`

  test('is where its room is, without the ropes', async () => {
    const { grown, style: said } = await grow(style(TENT))
    expect(said).toEqual([])
    expect(grown!.houses).toHaveLength(14)
    for (const { half, house, plain } of grown!.houses) {
      expect(plain).toBeUndefined()
      expect(half).toEqual([2, 1.5])
      expect(checkHouse(house)).toEqual([])
    }
  })

  test('has other things in the room told as before', async () => {
    const { grown } = await grow(style(TENT))
    const { house } = grown!.houses[0]!
    const bush = { id: 'bush', type: 'bush', position: [5, 4] as [number, number], rotation: 0 }
    const said = checkHouse({ ...house, objects: [bush] }).map(({ message }) => message)
    expect(said.join()).toContain('counts as outside')
  })
})

describe('a style that can not run', () => {
  const said = async (text: string, options?: GrowOptions) => {
    const { grown, style: wrong } = await grow(text, {}, options)
    expect(grown).toBeUndefined()
    return styleLines(wrong)[0]!
  }

  test('says why, with the line', async () => {
    expect(await said('export default (plot) => {\n  retrun plot\n}')).toStartWith(
      "The style can't be used: line 2: SyntaxError",
    )
    expect(await said('const a = 1\nnone.there = 5\nexport default () => a')).toStartWith(
      "The style can't be used: line 2: ",
    )
    expect(await said('function house() {}')).toContain('no "export default function"')
    expect(await said('while (true) {}\nexport default () => 1', { timeout: 100 })).toContain('it comes to no end')
  }, 20_000)

  test('takes no longer than it may', async () => {
    const start = performance.now()
    const text = await said(style('while (true) {}'), { timeout: 300 })
    expect(text).toContain('the style takes too long')
    expect(performance.now() - start).toBeLessThan(10_000)
    const stop = new AbortController()
    const long = grow(style('while (true) {}'), {}, { signal: stop.signal })
    setTimeout(() => stop.abort(), 50)
    await expect(long).rejects.toThrow()
  }, 20_000)
})

test('the name of a style is that of one that is there', async () => {
  const [problem] = checkScenery({ ...PLACE, style: 'coast.style.ts' })
  expect(problem!.message).toStartWith('style must be "fachwerk"')
  expect(problem!.path).toEqual(['style'])
  expect(checkScenery({ ...PLACE, style: 'coast.style.ts' }, { styles: ['coast.style.ts'] })).toEqual([])
  const { grown, problems } = await growScenery({ ...PLACE, style: 'none' }, { styleOf: () => undefined })
  expect([grown, problems.map(({ path }) => path)]).toEqual([undefined, [['style']]])
  // How many houses there is room for is only known with the style.
  const many = await grow(style(), { village: { houses: 90 } })
  expect(many.problems[0]!.message).toContain('have room for')
})

describe('the styles that come along', () => {
  const root = resolve(import.meta.dir, '..')

  test('are what is in styles/ (bun scripts/styles.ts)', async () => {
    const files = await styleFiles(`${root}/styles`)
    const found = readdirSync(`${root}/src/scenery/styles`).sort()
    expect(found).toEqual(Object.keys(files).sort())
    for (const [file, text] of Object.entries(files))
      expect(readFileSync(`${root}/src/scenery/styles/${file}`, 'utf8')).toBe(text)
    for (const name of STYLES.slice(1))
      expect(await styleText(name)).toBe(readFileSync(`${root}/styles/${name}.style.ts`, 'utf8'))
    expect(await styleText('fachwerk')).toBeUndefined()
    expect(await styleText('toString')).toBeUndefined()
  })

  test('a festival has one stage and a room for each tent, all of them on their plots', async () => {
    const grow = async (more: Partial<Scenery>) => {
      const { grown, problems, style } = await growScenery({ ...PLACE, style: 'festival', ...more })
      expect([...problems, ...style]).toEqual([])
      return grown!.houses
    }
    const all = await grow({
      village: { houses: 24, ways: ['Mill Lane', 'Church Way', 'Hill Way'] },
      ground: { size: 300 },
    })
    const square = all.filter(({ id }) => id.startsWith('square')).map(({ house }) => house.name)
    expect(square.filter((name) => name === 'Main stage')).toHaveLength(1)
    expect(new Set(square).size).toBeGreaterThan(5)
    for (const { house } of all.filter(({ house }) => house.name.startsWith('Camp'))) {
      const { walls, rooms } = house.floors[0]!
      expect([house.floors.length, walls.length, rooms.length > 3]).toEqual([1, 0, true])
      // Each tent is a thing of its own, with the room in it.
      for (const { id } of rooms) expect(house.objects.map((one) => `${one.id}-inside`)).toContain(id)
    }
    // Any of them where somebody wants it.
    const [bar] = await grow({ village: { houses: 1 }, options: { houses: 'bar' } })
    expect([bar!.house.name, bar!.house.floors[0]!.walls.length, bar!.house.roofs.length]).toEqual(['Bar', 4, 1])
  })

  test.each(STYLES.slice(1))(
    '%s has a house for every plot',
    async (name) => {
      // The plots of a suburb are wide: a garage, or two homes side by side.
      const ways = ['Mill Lane', 'Church Way', ...(name === 'suburb' ? ['Hill Way'] : [])]
      // Those of a big city are, too.
      const houses = name === 'downtown' || name === 'warehouse' ? 18 : 24
      const scenery = { ...PLACE, style: name, village: { houses, ways } }
      scenery.ground = { size: 340, hills: 9 }
      expect(checkScenery(scenery)).toEqual([])
      const { grown, problems, style: wrong } = await growScenery(scenery, { timeout: 60_000 })
      expect({ problems, wrong, houses: grown!.houses.length }).toEqual({ problems: [], wrong: [], houses })
      expect(describeScenery(grown!).split('\n').length).toBeLessThan(26)
      // A copy is a style like any other.
      const copy = await growScenery(
        { ...scenery, style: 'mine' },
        { styleOf: async () => styleText(name), timeout: 60_000 },
      )
      expect(copy.grown!.houses).toEqual(grown!.houses)
    },
    60_000,
  )
})
