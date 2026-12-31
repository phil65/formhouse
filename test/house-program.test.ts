import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'bun:test'
import { checkHouse, validateHouse } from '../src/index'
import { NO_VIEW } from '../src/agent/no-view'
import { runTool } from '../src/agent/script'
import { blankHouse } from '../src/house/blank'
import { HouseStore } from '../src/house/store'
import { growHouse, growScenery, houseProgramOptions, isHouseProgram, SceneryMemory } from '../src/scenery'
import { HOUSE_FUNCTIONS } from '../src/scenery/house-program'

const FILE = 'my-shed.house.ts'
const EXAMPLE = readFileSync(new URL('../examples/programs/tiny-home.house.ts', import.meta.url), 'utf8')
/** As wide as somebody wants it, and trees beside it. */
const SHED = `export const options = {
  width: { type: 'number', minimum: 4, maximum: 12, default: 6 },
  trees: { type: 'integer', minimum: 0, maximum: 4, default: 1 },
  walls: { type: 'string', format: 'color', default: '#aa8866' },
} as const
export default function shed({ width, trees, walls }: { width: number; trees: number; walls: string }, dice) {
  shell({ size: [width, 4], roof: { type: 'shed', pitch: 12 } })
  set(house.walls.map((wall) => wall.id), { surface: walls })
  for (let i = 0; i < trees; i++) add('tree', { at: [dice.between('tree ' + i, 1, width), -3 - i], id: 'tree-' + i })
}
`
const grow = (lines: object = {}, text = SHED, read?: (name: string) => string | undefined) =>
  growHouse({ from: FILE, inside: false, ...lines }, { styleOf: () => text, read })
const wrong = async (text: string, lines: object = {}) => {
  const { house, problems } = await grow(lines, text)
  expect(house).toBeUndefined()
  return problems[0]!.message
}
const widthOf = (house: { floors: { walls: { from: readonly number[]; to: readonly number[] }[] }[] }) =>
  Math.max(...house.floors[0]!.walls.flatMap(({ from, to }) => [from[0]!, to[0]!]))

describe('the program of a house', () => {
  test('is known by its name', () => {
    expect(isHouseProgram(FILE)).toBe(true)
    expect(isHouseProgram('my.style.ts')).toBe(false)
  })

  test('builds with what is set, and is the same again', async () => {
    const { house, problems } = await grow()
    expect(problems).toEqual([])
    expect(house!.name).toBe('My shed')
    expect(widthOf(house!)).toBe(6)
    expect(house!.floors[0]!.walls[0]!.surface).toBe('#aa8866')
    expect((await grow()).house).toEqual(house!)
    const other = (await grow({ seed: 2, options: { width: 9.5, trees: 3 } })).house!
    expect(widthOf(other)).toBe(9.5)
    expect(other.objects.filter(({ type }) => type === 'tree')).toHaveLength(3)
    expect(other.objects[0]!.position).not.toEqual(house!.objects[0]!.position)
    // Whoever gets the house may change it
    expect(checkHouse(other).filter(({ severity }) => severity === 'error')).toEqual([])
  })

  test('hears a look, and takes changes of single things on top', async () => {
    const look = { values: { walls: '#112233' } }
    const { house, problems } = await grow({
      look,
      changes: { 'tree-0': 'none', 'front-door': { surface: '#ff0000' } },
    })
    expect(problems).toEqual([])
    expect(house!.floors[0]!.walls[0]!.surface).toBe('#112233')
    expect(house!.objects).toEqual([])
    expect(JSON.stringify(house)).toContain('#ff0000')
  })

  test('says what is wrong with its line, and builds nothing then', async () => {
    const body = (code: string) => `export default function () {\n  ${code}\n}`
    expect(await wrong(body('set("sofa", {surface: "red"})'))).toMatch(
      /^the program "my-shed\.house\.ts", line 2: .*"sofa"/,
    )
    expect(await wrong(body('addRoom({beside: "room-9", side: "east", size: [3, 3]})'))).toMatch(/line 2: .*room-9/)
    expect(await wrong(body('look("house")'))).toMatch(/line 2: .*look/)
    expect(await wrong(body('Math.random()'))).toContain('dice.between')
    expect(await wrong(`const id = add('tree', {at: [1, 1]})\n${body('')}`)).toMatch(/line 1: add is there only while/)
    expect(await wrong('export const options = {}')).toContain('there is no "export default function"')
    expect(await wrong(SHED.replace('default: 6', 'default: 60'))).toMatch(/line 2: .*width/)
    expect(await wrong(SHED, { options: { high: 3 } })).toContain('options: the program "my-shed.house.ts"')
  })

  test('has no clock, and the same numbers in every engine', async () => {
    const text = (code: string) => `export default function () { ${code} }`
    expect(await wrong(text('AbortSignal.timeout(5)'))).toContain('AbortSignal')
    const { house } = await grow({}, text('shell({ size: [Math.hypot(7.2, 1), 1.2 ** 9] })'))
    expect(widthOf(house!)).toBe(7.2691)
  })

  test('places pieces as large as the look makes them, and gives no house with an id twice', async () => {
    const box = `export const options = { depth: { type: 'number', minimum: 1, maximum: 3, default: 1 } }
export default function (_, dice, { depth }) { return { parts: [part('box', { shape: 'box', size: [1, depth, 1], at: [0, 0, 0], surface: 'wood' })] } }`
    const put = `export default function () { add('custom', { from: 'box.prop.ts', id: 'box', place: { room: 'room-1', against: 'north' } }) }`
    const { house, problems } = await grow({ look: { values: { depth: 3 } } }, put, () => box)
    expect(problems).toEqual([])
    // Half of 3 m and the wall
    expect(house!.objects[0]!.position[1]).toBeLessThan(6.4)
    const twice = `export default function () { set('room-1', { from: 'bedroom' }); add('chair', { id: 'room-1.bed', at: [5, 4] }) }`
    // What the program put there stays, and the bed of the room is left out: no id is there twice.
    const { house: own } = await growHouse({ from: FILE }, { styleOf: () => twice })
    expect(validateHouse(own!)).toEqual([])
    expect(own!.objects.find(({ id }) => id === 'room-1.bed')).toMatchObject({ type: 'chair', position: [5, 4] })
  }, 20_000)

  test('that comes to no house leaves the memory as it was', async () => {
    const memory = new SceneryMemory()
    const pieces = () => undefined
    memory.pieces = pieces
    // Whether the room makes such a socket is only known once it is furnished.
    const text = `export default function () { set('room-1', { from: 'bedroom' }); add('floorlamp', { at: [5, 4], outlet: 'room-1.missing' }) }`
    const { house, problems } = await growHouse({ from: FILE }, { styleOf: () => text, memory })
    expect(house).toBeUndefined()
    expect(problems[0]!.message).toContain('"room-1.missing"')
    expect(memory.pieces).toBe(pieces)
  }, 20_000)

  test('stops when nobody waits for it any more', async () => {
    const controller = new AbortController()
    const read = () => (controller.abort(), undefined)
    const text = `export default function () { set('house', { look: 'my.look.json' }) }`
    const growing = growHouse({ from: FILE, inside: false }, { styleOf: () => text, read, signal: controller.signal })
    await expect(growing).rejects.toThrow()
  })

  test('that comes to no end is stopped', async () => {
    const text = 'export default function () { while (true) {} }'
    const { house, problems } = await growHouse({ from: FILE }, { styleOf: () => text, timeout: 300 })
    expect(house).toBeUndefined()
    expect(problems[0]!.message).toContain("isn't done after")
  })

  test('uses pieces from files, whose size it knows', async () => {
    const box = `export default function () { return { parts: [part('box', { shape: 'box', size: [2, 1, 1], at: [0, 0, 0], surface: 'wood' })] } }`
    const text = `export default function () {
  add('custom', { from: 'box.prop.ts', id: 'box', place: { room: 'room-1', against: 'north' } })
  if (house.get('box').size[0] !== 2) throw new Error('it is ' + house.get('box').size)
}`
    const { house, problems } = await grow({}, text, (name) => (name === 'box.prop.ts' ? box : undefined))
    expect(problems).toEqual([])
    expect(house!.objects.find(({ id }) => id === 'box')!.parts).toHaveLength(1)
  })

  test('tells what stands badly, and what it does not hear', async () => {
    const text = 'export default function () { add("sofa", {at: [5, 0.1], id: "sofa"}) }'
    const { house, problems } = await grow({ wishes: { bedrooms: 3 }, inside: undefined }, text)
    expect(house).toBeDefined()
    const said = problems.map(({ message }) => message)
    expect(said.some((one) => one.startsWith('wishes: the program'))).toBe(true)
    expect(said.some((one) => one.includes('sofa'))).toBe(true)
    expect(problems.every(({ severity }) => severity === 'warning')).toBe(true)
  })

  test('is no style of a place', async () => {
    const { grown, style } = await growScenery({ style: FILE, village: { houses: 3 } }, { styleOf: () => SHED })
    expect(grown).toBeUndefined()
    expect(style[0]!.message).toContain('the program of one house')
  })

  test('has the functions of the run tool, but for those that show something', async () => {
    const store = new HouseStore({ original: blankHouse('a', { floor: 'b', room: 'c' }) })
    let names: string[] = []
    const run = async (all: object) => {
      names = Object.keys(all)
      return { value: undefined, logs: [] }
    }
    const tool = runTool(store, NO_VIEW, { props: () => undefined }, { run })
    await tool.handler({})
    const seeing = ['look', 'show', 'select', 'move', 'film', 'guide', 'underlay']
    expect(names.filter((name) => !seeing.includes(name)).sort()).toEqual([...HOUSE_FUNCTIONS].sort())
  })
})

describe('houseProgramOptions', () => {
  test('has a schema for controls, and the errors of a file', async () => {
    const { schema, meta, problems } = await houseProgramOptions(EXAMPLE)
    expect(problems).toEqual([])
    expect(Object.keys(schema!.properties)).toEqual(['bedrooms', 'area', 'study', 'walls'])
    expect(meta!.about).toContain('small home')
    expect((await houseProgramOptions('export default 3 +')).problems).toHaveLength(1)
  })
})

test('the examples build with each of their settings', async () => {
  const homes = [{}, { bedrooms: 4, area: 60 }, { bedrooms: 4, area: 140, study: true }, { bedrooms: 1, study: true }]
  for (const options of homes)
    for (const seed of [1, 2]) {
      const lines = { from: 'tiny-home.house.ts', seed, options, inside: false }
      const { house, problems } = await growHouse(lines, { styleOf: () => EXAMPLE, read: () => undefined })
      expect(problems).toEqual([])
      const rooms = house!.floors.flatMap((floor) => floor.rooms)
      const beds = rooms.filter(({ from }) => from === 'bedroom' || from === 'children')
      expect(beds.length).toBeGreaterThanOrEqual(options.bedrooms ?? 2)
      expect(rooms.some(({ from }) => from === 'study')).toBe(options.study === true)
    }
  const text = readFileSync(new URL('../examples/programs/shed.house.ts', import.meta.url), 'utf8')
  for (const options of [{}, { width: 2, depth: 2 }, { width: 8, depth: 5, windows: 3, roof: 'gable' }]) {
    const { house, problems } = await growHouse({ from: 'shed.house.ts', options }, { styleOf: () => text })
    expect(problems).toEqual([])
    expect(widthOf(house!)).toBe(options.width ?? 4)
    // The room is the one there is: nobody divides it
    expect(house!.floors[0]!.rooms).toHaveLength(1)
  }
}, 30_000)

test('rooms are empty while a program runs, and furnished afterwards', async () => {
  const text = `export default function () {
  const room = shell({ size: [5, 4] })
  set(room, { from: 'bedroom' })
  if (house.objects.length) throw new Error('there is ' + house.objects[0].id)
}`
  const { house, problems } = await grow({ inside: undefined }, text)
  expect(problems).toEqual([])
  expect(house!.objects.some(({ id }) => id === 'room-1.bed')).toBe(true)
}, 20_000)

describe('shell', () => {
  test('is an empty house of a size, and says what it takes', async () => {
    const make = async (fields: string) => (await grow({}, `export default function () { shell(${fields}) }`)).house!
    const house = await make('{ size: [5, 3], height: 3, roof: { type: "hip", pitch: 20 } }')
    expect(house.floors[0]!.height).toBe(3)
    expect(house.floors[0]!.walls.flatMap(({ openings }) => openings).map(({ id }) => id)).toEqual(['front-door'])
    expect(house.roofs[0]).toMatchObject({ type: 'hip', pitch: 20, eaves: 3.25, rect: [-0.15, -0.15, 5.15, 3.15] })
    expect(await wrong('export default function () { shell({ size: [1, 3] }) }')).toContain('each 2 to 30')
    expect(await wrong('export default function () { shell({ size: [5, 3], doors: 2 }) }')).toContain('no "doors"')
    expect(await wrong('export default function () { shell({ size: [5, 3], roof: "dome" }) }')).toContain(
      'one of gable',
    )
  })
})
