import { describe, expect, test } from 'bun:test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { checkHouse, fillProps, type Floor, type House, houseSchema, type Room } from '../src/index'
import { isOverhead } from '../src/house/place'
import { clearArea } from '../src/house/plan'
import {
  checkScenery,
  checkStyledHouse,
  freezeScenery,
  growHouse,
  growInsides,
  growScenery,
  isStyledHouse,
  type Scenery,
  STYLED_HOUSE_SCHEMA,
  type StyledHouse,
  type Wishes,
} from '../src/scenery/index'
import { withInside } from '../src/scenery/insides/index'
import { liesAt, SIDES, unmet } from '../src/scenery/insides/wishes'
import { atOnce } from '../src/steps'
import { HOMES } from './homes'

const texts = (all: { message: string }[]) => all.map(({ message }) => message)
const thing = (house: House, id: string) => house.objects.find((one) => one.id === id)
const roomsOf = ({ floors }: House) => floors.flatMap((floor) => floor.rooms.map((room) => ({ floor, room })))
const kinds = (house: House) => roomsOf(house).map(({ room }) => room.id.replace(/-\d+$/, ''))
const count = (house: House, ...ids: string[]) => kinds(house).filter((id) => ids.includes(id)).length
const errorsOf = (house: House) =>
  checkHouse(house, { placement: false }).filter(({ severity }) => severity === 'error')

async function grow(file: StyledHouse, options?: Parameters<typeof growHouse>[1]): Promise<House> {
  const { house, problems, plain } = await growHouse(file, options)
  expect([texts(problems), plain]).toEqual([[], undefined])
  return house!
}

describe('a house from a few lines', () => {
  test.each(HOMES)(
    'of the style %s is whole, and plain data',
    async (from) => {
      // A tower has the same storey many times.
      const house = await grow({ from, seed: 7, ...(from === 'downtown' && { options: { storeys: 4 } }) })
      expect(errorsOf(house)).toEqual([])
      expect(JSON.parse(JSON.stringify(house))).toEqual(house)
      expect(kinds(house)).toEqual(expect.arrayContaining(['living', 'kitchen', 'bedroom', 'bath']))
      expect(thing(house, 'living.sofa')?.parts?.length).toBeGreaterThan(0)
      expect(house.name).not.toContain('house-1')
    },
    60_000,
  )

  test('written in the place of the lines it is that house: nothing in it runs any more', async () => {
    const house = await grow({ from: 'timber', seed: 7 })
    expect((await fillProps(house, {})).house as House).toEqual(house)
  }, 60_000)

  test('is a tent with one room, and nothing in it', async () => {
    const house = await grow({ from: 'tents', seed: 7 })
    expect(errorsOf(house)).toEqual([])
    expect(house.floors.map(({ walls, rooms }) => [walls.length, rooms.length])).toEqual([[0, 1]])
    expect(house.objects.filter(({ floor }) => floor !== undefined)).toEqual([])
  })

  test('is another one with another seed, plot or option, and without its inside the same outside', async () => {
    const file: StyledHouse = { from: 'coast', seed: 2, inside: false }
    const outer = await grow(file)
    expect(outer.objects.filter(({ floor }) => floor !== undefined)).toEqual([])
    expect(await grow({ ...file, seed: 3 })).not.toEqual(outer)
    expect(await grow({ ...file, options: { walls: '#aa3322' } })).not.toEqual(outer)
    expect((await grow({ ...file, plot: { wide: 20, deep: 24 } })).scene.plot).toEqual([0, 0, 20, 24])
    const walls = ({ floors }: House) => floors.map((floor) => floor.walls.filter(({ exterior }) => exterior))
    const whole = await grow({ from: 'coast', seed: 2, name: 'Casa' })
    expect([walls(whole), whole.roofs, whole.name]).toEqual([walls(outer), outer.roofs, 'Casa'])
  }, 60_000)

  test('of the style that is built in has a garden as large as its plot', async () => {
    const { scene } = await grow({ from: 'fachwerk', plot: { wide: 24, deep: 30 }, inside: false })
    const [w, s, e, n] = scene.plot
    expect([Math.round(e - w), Math.round(n - s)]).toEqual([24, 30])
  })

  test('has its look, inside and outside, and options are stronger', async () => {
    const folder = resolve(import.meta.dir, '../examples/gnome')
    const read = (name: string) => readFile(resolve(folder, name), 'utf8')
    const plain = await grow({ from: 'fachwerk' })
    const gnome = await grow({ from: 'fachwerk', look: 'gnome.look.json' }, { read })
    expect(thing(gnome, 'bedroom.bed')!.parts).not.toEqual(thing(plain, 'bedroom.bed')!.parts)
    const look = { values: { walls: '#112233' } }
    // The same lines are the same house.
    expect(await grow({ from: 'fachwerk' })).toEqual(plain)
    const surface = async (more: Partial<StyledHouse>) =>
      JSON.stringify((await grow({ from: 'fachwerk', inside: false, look, ...more })).floors)
    expect(await surface({})).toContain('#112233')
    expect(await surface({ options: { walls: '#445566' } })).not.toContain('#112233')
    const { house, problems } = await growHouse({ from: 'fachwerk', look: 'gone.look.json', inside: false })
    expect([!!house, texts(problems), problems[0]!.path]).toEqual([
      true,
      ['look: the file "gone.look.json" is missing'],
      ['look'],
    ])
  }, 60_000)

  test('takes changes by hand, outside and inside, and says at which one something is wrong', async () => {
    const changes = {
      'front-door': { surface: '#b3261e' },
      'living.sofa': 'none',
      'living.coffeetable': { options: { topHeight: 99 } },
      moat: 'none',
      'living.throne': 'none',
    } as const
    const { house, problems } = await growHouse({ from: 'fachwerk', changes })
    const plain = await grow({ from: 'fachwerk' })
    expect(JSON.stringify(house!.floors)).toContain('"id":"front-door","type":"door"')
    expect(JSON.stringify(house!.floors)).toContain('#b3261e')
    expect([!!thing(house!, 'living.sofa'), !!thing(plain, 'living.sofa')]).toEqual([false, true])
    // Each is told by its id, without a plot nobody has named.
    expect(texts(problems)).toEqual([
      expect.stringMatching(/^changes "moat": there is none/),
      expect.stringMatching(/^changes "living\.throne": there is none/),
      expect.stringMatching(/^changes: object "living\.coffeetable": .*99/),
    ])
    expect(problems.map(({ path }) => path)).toEqual([
      ['changes', 'moat'],
      ['changes', 'living.throne'],
      ['changes', 'living.coffeetable'],
    ])
    expect(thing(house!, 'living.coffeetable')).toEqual(thing(plain, 'living.coffeetable')!)
  }, 60_000)
})

describe('a style of somebody', () => {
  const style = (
    body: string,
  ) => `export const options = { high: { type: 'number', minimum: 2, maximum: 4, default: 2.5 } }
export default function hut(plot, dice, set) {
  ${body}
  const [w, s, e, n] = [1, 1, plot.wide - 1, plot.deep - 1]
  const corners = [[w, s], [e, s], [e, n], [w, n]]
  return {
    version: 1, name: 'Hut ' + plot.id, materials: {}, objects: [],
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [0, 0, plot.wide, plot.deep], zones: [] },
    floors: [{ id: 'ground', name: 'Ground', height: set.high, rooms: [{ id: 'room', name: 'Room', outline: corners, floor: 'planks', walls: '#fff' }],
      walls: corners.map((from, i) => ({ id: 'w' + i, from, to: corners[(i + 1) % 4], thickness: 0.3, exterior: true, surface: 'plaster',
        openings: i ? [] : [{ id: 'front-door', type: 'door', at: 1.5, width: 1, height: 2, sill: 0 }] })) }],
    roofs: [{ id: 'roof', type: 'flat', rect: [w - 0.15, s - 0.15, e + 0.15, n + 0.15], eaves: set.high + 0.2, pitch: 0, ridge: 'x', overhang: 0.1, surface: 'concrete', items: [] }],
  }
}`
  const file: StyledHouse = { from: 'hut.style.ts', plot: { wide: 8, deep: 8 } }
  const from = (text: string) => ({ styleOf: (name: string) => (name === file.from ? text : undefined) })

  test('makes a house, and hears of a street and nothing else around it', async () => {
    const told = `if (plot.edges.front !== 'street' || plot.free.left !== 20 || plot.edges.back !== 'open') throw new Error('?')`
    const house = await grow({ ...file, options: { high: 3 } }, from(style(told)))
    expect([house.name, house.floors[0]!.height]).toEqual(['Hut', 3])
  }, 30_000)

  test('that fails gives a plain house and its line, at its name', async () => {
    const { house, plain, problems, style: told } = await growHouse(file, from(style('plot.none.at')))
    expect(told).toMatchObject([{ severity: 'error', line: 3 }])
    expect([plain, problems[0]!.severity, problems[0]!.path]).toEqual([true, 'error', ['from']])
    expect(problems[0]!.message).toMatch(/^the style "hut\.style\.ts", line 3 has no house here, a plain one stands in/)
    expect(errorsOf(house!)).toEqual([])
    const broken = await growHouse(file, from('export default 7 +'))
    expect([broken.house, broken.problems[0]!.path]).toEqual([undefined, ['from']])
    expect(broken.problems[0]!.message).toStartWith(`the style "hut.style.ts"`)
    expect(broken.style).toMatchObject([{ severity: 'error', line: 1, plots: [] }])
  }, 30_000)

  test('is told apart from one nobody has, and its options are checked', async () => {
    const wrong = async (value: object, options = {}) => {
      const { house, problems } = await growHouse(value, options)
      expect([house, problems.every(({ severity }) => severity === 'error')]).toEqual([undefined, true])
      return problems
    }
    expect((await wrong(file))[0]!.message).toContain('from must be "fachwerk"')
    const [option] = await wrong({ ...file, options: { hight: 3 } }, from(style('')))
    expect([option!.message, option!.path]).toEqual([
      'options: the style "hut.style.ts" has no option "hight"; did you mean "high"?',
      ['options', 'hight'],
    ])
  }, 30_000)
})

describe('what is wrong with the lines', () => {
  const told = (value: unknown) => checkStyledHouse(value).map(({ message, path }) => [message, path.join('.')])

  test('is said at once, with its place and what to write instead', () => {
    expect(told({ from: 'timber', seed: 7, wishes: { bedrooms: 4, kitchen: 'back' }, plot: { wide: 14 } })).toEqual([])
    expect(told({ from: 'timbre' })).toEqual([[expect.stringContaining('did you mean "timber"?'), 'from']])
    expect(told({ from: 'timber', sead: 7 })).toEqual([['no field is called "sead"; did you mean "seed"?', 'sead']])
    expect(told({ from: 'timber', plot: { wide: 90 } })).toEqual([
      [expect.stringMatching(/^plot: wide must be/), 'plot.wide'],
    ])
    expect(told({ from: 'timber', options: { pitch: 90 } })).toEqual([
      [expect.stringMatching(/^options: .*pitch/), 'options.pitch'],
    ])
    expect(told({ from: 'timber', wishes: { rooms: ['bath'], kitchen: 'north' } })).toEqual([
      [expect.stringMatching(/^wishes: rooms must be .*baths: 2, got/), 'wishes.rooms'],
      [expect.stringMatching(/^wishes: kitchen must be "front", "back", "left" or "right"/), 'wishes.kitchen'],
    ])
    const idle = checkStyledHouse({ from: 'timber', inside: false, wishes: { baths: 2 } })
    expect([idle[0]!.severity, idle[0]!.path]).toEqual(['warning', ['wishes']])
    expect(told(7)).toHaveLength(1)
  })

  test('a file is one or the other, whoever checks it', async () => {
    const few = { from: 'timber' }
    const both = { from: 'timber', floors: [] }
    expect([isStyledHouse(few), isStyledHouse(both), isStyledHouse({ floors: [] })]).toEqual([true, false, false])
    const said = expect.stringMatching(
      /^a house either names a style in "from" or has "floors" of its own: leave out one/,
    )
    expect(texts(checkStyledHouse(both))).toEqual([said])
    expect(texts((await growHouse(both)).problems)).toEqual([said])
    expect(texts(checkHouse(both))).toEqual([said])
    expect(texts(checkStyledHouse({ ...few, objects: [] }))[0]).toContain('"objects"')
    expect(texts(checkHouse({ ...few, objects: [] }))[0]).toContain('"objects"')
    expect(texts(checkHouse(few))).toEqual([expect.stringContaining('growHouse')])
  })

  test('the schema has the same fields, each with a line', () => {
    interface Field {
      description?: string
      enum?: string[]
      properties: Record<string, Field>
    }
    const { properties, required } = STYLED_HOUSE_SCHEMA as unknown as Field & { required: string[] }
    expect(required).toEqual(['from'])
    expect(Object.keys(properties).toSorted()).toEqual([
      'changes',
      'from',
      'inside',
      'look',
      'name',
      'options',
      'plot',
      'seed',
      'use',
      'version',
      'wishes',
    ])
    for (const one of [properties, properties.wishes!.properties, properties.plot!.properties])
      expect(Object.values(one).every(({ description }) => description)).toBeTrue()
    expect(properties.wishes!.properties.kitchen!.enum).toEqual(['front', 'back', 'left', 'right'])
    // That of a whole house has none of it.
    expect(Object.keys((houseSchema() as { properties: object }).properties)).not.toContain('from')
  })
})

/** Without towers and lofts: each of their storeys has few rooms, all of them large. */
const LIVED_IN = HOMES.filter((one) => one !== 'downtown' && one !== 'warehouse')

describe('wishes for the rooms', () => {
  // One after the other: at once each would wait for the rest, on its own time.
  const grownOuter = async () => {
    const all: House[] = []
    for (const from of LIVED_IN) all.push(await grow({ from, seed: 1, inside: false }))
    return all
  }
  // Only once these tests begin: beside the furniture of the others a style would run out of its time.
  let known: Promise<House[]> | undefined
  const outer = () => (known ??= grownOuter())
  const inside = async (wishes: Wishes) =>
    (await outer()).map((house) => {
      const whole = atOnce(withInside(house, '2', wishes))
      return { whole, told: unmet(whole, wishes, false) }
    })

  test('come true in most houses, and where not it is told', async () => {
    const wishes = { bedrooms: 4, baths: 2, kitchen: 'back', rooms: ['study'] } as const
    const all = await inside({ ...wishes, rooms: [...wishes.rooms] })
    for (const { whole, told } of all) {
      const keys = told.map(({ key }) => key)
      const kitchen = roomsOf(whole).find(({ room }) => room.id === 'kitchen')!
      expect([
        count(whole, 'bedroom', 'children', 'guestroom') === 4,
        count(whole, 'bath') === 2,
        count(whole, 'study') > 0,
        liesAt(kitchen.floor, kitchen.room, SIDES.back),
      ]).toEqual((['bedrooms', 'baths', 'rooms', 'kitchen'] as const).map((key) => !keys.includes(key)))
      // One always lives and cooks there.
      expect([count(whole, 'living'), count(whole, 'kitchen')]).toEqual([1, 1])
      const sizes = roomsOf(whole).filter(({ room }) => /^(bedroom|children|guestroom|study)/.test(room.id))
      for (const { floor, room } of sizes) expect(clearArea(floor, room)).toBeGreaterThanOrEqual(6)
    }
    expect(all.filter(({ told }) => !told.length).length).toBeGreaterThanOrEqual(5)
  }, 60_000)

  test('by name are enough, also where no bedroom is left', async () => {
    for (const { whole, told } of await inside({ bedrooms: 2, rooms: ['children', 'guestroom'] })) {
      // One storey may have four rooms, and one of them is for all.
      if (whole.floors.length < 2) continue
      expect([told, count(whole, 'children', 'guestroom'), count(whole, 'bedroom')]).toEqual([[], 2, 0])
    }
    for (const { whole, told } of await inside({ bedrooms: 0 }))
      expect([told, count(whole, 'bedroom', 'children', 'guestroom')]).toEqual([[], 0])
  }, 30_000)

  test('count in a house of one storey without stairs', async () => {
    const coast = (await outer())[LIVED_IN.indexOf('coast')]
    const [floor] = coast!.floors
    const corners: [number, number][] = [[0, 0], [14, 0], [14, 9], [0, 9]] // prettier-ignore
    const walls = corners.map((from, i) => ({
      ...{ id: `w${i}`, from, to: corners[(i + 1) % 4]!, thickness: 0.3, exterior: true },
      openings: i ? [] : [{ id: 'front-door', type: 'door' as const, at: 4, width: 1, height: 2.1, sill: 0 }],
    }))
    const hut: House = {
      ...{ ...coast!, objects: [], roofs: [] },
      floors: [{ ...floor!, walls, rooms: [{ ...floor!.rooms[0]!, outline: corners }] }],
    }
    const wishes: Wishes = { bedrooms: 2, baths: 1, kitchen: 'back' }
    const whole = atOnce(withInside(hut, 'hut', wishes))
    expect([kinds(whole).toSorted(), unmet(whole, wishes, false)]).toEqual([
      expect.arrayContaining(['bath', 'bedroom', 'kitchen', 'living']),
      [],
    ])
    expect(errorsOf(whole)).toEqual([])
    const doors = whole.floors[0]!.walls.flatMap(({ openings }) => openings)
    expect(doors.length).toBeGreaterThanOrEqual(whole.floors[0]!.rooms.length)
  })

  test('for fewer rooms count as well', async () => {
    for (const { whole, told } of await inside({ bedrooms: 1, baths: 0 }))
      expect([count(whole, 'bedroom', 'children', 'guestroom'), count(whole, 'bath'), told]).toEqual([1, 0, []])
  })

  test('that a house has no place for say what there is, and why', async () => {
    const { problems, house } = await growHouse({ from: 'fachwerk', seed: 2, wishes: { bedrooms: 12, baths: 1 } })
    const there = count(house!, 'bedroom', 'children', 'guestroom')
    expect(problems.map(({ path, severity }) => [path, severity])).toEqual([[['wishes', 'bedrooms'], 'warning']])
    expect(problems[0]!.message).toStartWith(`wishes: 12 bedrooms wished, but the house has ${there}: it has room for`)
  }, 60_000)

  test('work on a plot of a village, stay with a frozen house, and leave an inside that is there', async () => {
    const plot = { wishes: { bedrooms: 2, baths: 1, kitchen: 'left' } } satisfies { wishes: Wishes }
    const scenery: Scenery = { style: 'timber', village: { houses: 3 }, trees: 0, changes: { 'square-3': plot } }
    expect(checkScenery(scenery)).toEqual([])
    const wrong = { ...scenery, changes: { 'square-3': { wishes: { baths: 99 } } } }
    expect(checkScenery(wrong)[0]).toMatchObject({ path: ['changes', 'square-3', 'wishes', 'baths'] })

    const { grown } = await growScenery(scenery)
    const at = ({ houses }: NonNullable<typeof grown>) => houses.find(({ id }) => id === 'square-3')!.house
    const { grown: open, problems } = await growInsides(scenery, grown!, { ids: ['square-3'] })
    expect([texts(problems), count(at(open), 'bedroom', 'children', 'guestroom'), count(at(open), 'bath')]).toEqual([
      [],
      2,
      1,
    ])

    const outside = freezeScenery(scenery, grown!, ['square-3'])
    expect(outside.changes!['square-3']).toMatchObject(plot)
    const again = await growInsides(outside, (await growScenery(outside)).grown!, { ids: ['square-3'] })
    expect(kinds(at(again.grown))).toEqual(kinds(at(open)))
    const whole = freezeScenery(scenery, open, ['square-3'])
    expect(whole.changes!['square-3']).not.toHaveProperty('wishes')

    const other = { ...scenery, changes: { 'square-3': { wishes: { bedrooms: 5 } } } }
    const { grown: same, problems: told } = await growInsides(other, open, { ids: ['square-3'] })
    expect(at(same)).toEqual(at(open))
    expect(texts(told)).toEqual([expect.stringMatching(/^changes "square-3", wishes: 5 bedrooms .* stays as it is$/)])
  }, 60_000)
})

test('who looks into a storey sees nothing that hangs above it outside', async () => {
  const house = await grow({ from: 'timber', seed: 7, inside: false })
  const over = (view: string) => house.objects.filter((one) => isOverhead(house, one, view)).map(({ id }) => id)
  const [ground, upper] = house.floors.map(({ id }) => over(id))
  const dormer = house.objects.find(({ name }) => /dormer/i.test(name ?? ''))!
  expect(ground).toContain(dormer.id)
  // What is over the upper storey is over the one below as well, and that has its beams besides.
  expect(ground).toEqual(expect.arrayContaining(upper!))
  expect(ground!.length).toBeGreaterThan(upper!.length)
  expect(over('outside')).toEqual([])
  const garden = house.objects.filter(({ type }) => type === 'bench' || type === 'tree' || type === 'hedge')
  for (const { id } of garden) expect(ground).not.toContain(id)
}, 30_000)

test('a house with enough rooms has a bath without anybody saying so', async () => {
  for (const style of LIVED_IN) {
    const { grown } = await growScenery({ style, village: { houses: 2 }, trees: 0, ground: { size: 160 } })
    for (const { id, house } of grown!.houses) {
      const whole = atOnce(withInside(house, id))
      const closed = roomsOf(whole).filter(({ room }: { floor: Floor; room: Room }) => room.from !== undefined)
      if (closed.length >= 4) expect([style, id, count(whole, 'bath') > 0]).toEqual([style, id, true])
    }
  }
}, 60_000)
