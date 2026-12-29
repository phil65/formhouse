import { describe, expect, test } from 'bun:test'
import { inGerman } from '../src/de'
import { checkHouse, type House } from '../src/index'
import { roomArea } from '../src/house/place'
import {
  checkStyledHouse,
  growHouse,
  growInsides,
  growScenery,
  type PlotChange,
  type Scenery,
  type StyledHouse,
} from '../src/scenery/index'
import { unmet } from '../src/scenery/insides/wishes'
import { wrongInside } from './homes'

type Lines = Omit<StyledHouse, 'from'>
const SLOW = 60_000
const said = (all: { message: string }[]) => all.map(({ message }) => message)
/** Without furniture, which takes the most time. */
const grow = (lines: Lines) => growHouse({ from: 'suburb', seed: 1, inside: false, ...lines })

async function home(lines: Lines): Promise<House> {
  const { house, problems, style, plain } = await grow(lines)
  expect([lines, said(problems), style, plain]).toEqual([lines, [], [], undefined])
  return house!
}
const errorsOf = (house: House) => said(checkHouse(house).filter(({ severity }) => severity === 'error'))
const outerOf = ({ floors }: House) => floors.flatMap(({ walls }) => walls.filter((wall) => wall.exterior))
/** Square metres to live on: the parts of a garage aren't. */
const sizeOf = (house: House) =>
  house.floors.reduce(
    (all, floor) =>
      all + floor.rooms.reduce((n, one) => n + (one.id === 'garage' ? 0 : roomArea(house, floor, one)), 0),
    0,
  )

describe('a home of the style suburb', () => {
  test.each(['detached', 'semi', 'terraced', 'bungalow'])(
    '%s has no errors, and one gets everywhere in it',
    async (kind) => {
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const house = await home({ seed, options: { kind } })
        expect([seed, errorsOf(house), wrongInside(house)]).toEqual([seed, [], []])
        // Everybody has a window where they live.
        for (const { id, from } of house.floors.flatMap(({ rooms }) => rooms)) {
          const lights = outerOf(house).flatMap(({ openings }) => openings.filter((one) => one.id.startsWith(`${id}-`)))
          if (from) expect([seed, id, lights.length > 0]).toEqual([seed, id, true])
        }
      }
    },
    SLOW,
  )

  test(
    'has what is wished for',
    async () => {
      const wished: Lines[] = [
        { wishes: { bedrooms: 3 } },
        { wishes: { bedrooms: 5, baths: 2, rooms: ['study', 'dining'] } },
        { wishes: { bedrooms: 4, rooms: ['guestroom', 'children', 'storeroom'], kitchen: 'front' } },
        { options: { kind: 'semi' }, wishes: { bedrooms: 3, kitchen: 'left' } },
        { options: { kind: 'semi' }, wishes: { bedrooms: 3, kitchen: 'right' } },
        { options: { kind: 'terraced' }, wishes: { bedrooms: 3, kitchen: 'back' } },
        { options: { kind: 'terraced' }, wishes: { bedrooms: 4, baths: 2 } },
        { options: { kind: 'bungalow' }, wishes: { bedrooms: 4, baths: 2, rooms: ['study'] } },
        { options: { kind: 'bungalow' }, wishes: { bedrooms: 1, kitchen: 'right' } },
        { wishes: { bedrooms: 0, baths: 1 } },
      ]
      for (const lines of wished) {
        const house = await home(lines)
        expect([lines, unmet(house, lines.wishes!, true)]).toEqual([lines, []])
        expect([lines, wrongInside(house)]).toEqual([lines, []])
      }
    },
    SLOW,
  )

  test(
    'has no bedroom more than that, wherever the kitchen is',
    async () => {
      for (const kind of ['bungalow', 'detached'])
        for (const bedrooms of [1, 2, 4]) {
          const house = await home({ options: { kind }, wishes: { bedrooms, kitchen: 'back' } })
          const beds = house.floors
            .flatMap(({ rooms }) => rooms)
            .filter(({ id }) => /^(bedroom|children|guestroom)/.test(id))
          expect([kind, bedrooms, beds.length]).toEqual([kind, bedrooms, bedrooms])
        }
    },
    SLOW,
  )

  test(
    'has no window that looks into its garage',
    async () => {
      for (const seed of [1, 2, 3, 4]) {
        const { floors } = await home({
          seed,
          options: { kind: 'detached', garage: 'garage' },
          wishes: { bedrooms: 3 },
        })
        const [{ walls }] = floors as [House['floors'][number]]
        const garage = walls.filter(({ id }) => id.startsWith('garage-')).flatMap(({ from, to }) => [from, to])
        const [end, x] = [Math.max(...garage.map((p) => p[1])), garage[0]![0]]
        const beside = walls
          .filter(({ id }) => id.endsWith('-left') || id.endsWith('-right'))
          .filter(({ id }) => !id.startsWith('garage-'))
          .toSorted((a, b) => Math.abs(a.from[0] - x) - Math.abs(b.from[0] - x))[0]!
        const low = beside.openings.map(({ at, width }) => beside.from[1] + at - width / 2)
        expect([seed, low.filter((y) => y < end)]).toEqual([seed, []])
      }
    },
    SLOW,
  )

  test(
    'is about as large as it is to be',
    async () => {
      for (const [kind, area] of [
        ['detached', 140],
        ['semi', 110],
        ['terraced', 110],
        ['bungalow', 100],
      ] as const) {
        const size = sizeOf(await home({ options: { kind, area } }))
        expect([kind, Math.abs(size - area) / area < 0.15, Math.round(size)]).toEqual([kind, true, Math.round(size)])
      }
    },
    SLOW,
  )

  test(
    'has no window to its neighbours, and stands at the edge of its plot there',
    async () => {
      const facing = ({ floors, scene }: House) =>
        (['left', 'right'] as const).map((side) => {
          const walls = floors.flatMap((floor) => floor.walls.filter(({ id }) => id === `${floor.id}-${side}`))
          const x = walls[0]!.from[0] + (side === 'left' ? -1 : 1) * (walls[0]!.thickness / 2)
          return {
            isShared: Math.abs(x - (side === 'left' ? scene.plot[0] : scene.plot[2])) < 0.01,
            windows: walls.flatMap(({ openings }) => openings).length,
          }
        })
      for (const seed of [1, 2, 3]) {
        const row = facing(await home({ seed, options: { kind: 'terraced' } }))
        expect(row).toEqual([
          { isShared: true, windows: 0 },
          { isShared: true, windows: 0 },
        ])
        const half = facing(await home({ seed, options: { kind: 'semi' } }))
        expect(half.filter(({ isShared }) => isShared)).toEqual([{ isShared: true, windows: 0 }])
      }
    },
    SLOW,
  )
})

describe('what can not be', () => {
  test.each<[Lines, (string | number)[], string]>([
    [
      { options: { kind: 'bungalow', storeys: 2 } },
      ['options', 'storeys'],
      'a bungalow has one storey: leave out storeys',
    ],
    [{ options: { kind: 'terraced', garage: 'garage' } }, ['options', 'garage'], 'neighbours on both sides'],
    [
      { options: { kind: 'bungalow', area: 90 }, wishes: { bedrooms: 5 } },
      ['options', 'area'],
      'm2, area is 90: leave out area',
    ],
    [{ options: { area: 400 }, wishes: { bedrooms: 1 } }, ['options', 'area'], '400 m2 do not go with these rooms'],
    [
      { options: { kind: 'terraced' }, wishes: { kitchen: 'left' } },
      ['wishes', 'kitchen'],
      'kitchen: front or back, not left',
    ],
    [
      { wishes: { bedrooms: 1, rooms: ['children', 'guestroom'] } },
      ['wishes', 'bedrooms'],
      'make 2 bedrooms, and bedrooms is 1',
    ],
    [{ options: { kind: 'bungalow' }, plot: { wide: 10 } }, ['plot', 'wide'], 'm wide, this one has 10'],
    [
      { options: { storeys: 1, garage: 'none' }, wishes: { bedrooms: 1 }, plot: { wide: 10.5 } },
      ['plot', 'wide'],
      'a bungalow with these rooms needs a plot',
    ],
    [{ options: { kind: 'detached' }, plot: { deep: 11.2 } }, ['plot', 'deep'], 'some 11.5 m deep, this one has 11.2'],
  ])(
    'is told at its field: %j',
    async (lines, path, text) => {
      const { house, problems, style, plain } = await grow(lines)
      expect([house, plain, style]).toEqual([undefined, undefined, []])
      expect(problems).toHaveLength(1)
      expect([problems[0]!.severity, problems[0]!.path]).toEqual(['error', path])
      expect(problems[0]!.message).toStartWith(`${path[0]}: `)
      expect(problems[0]!.message).toContain(text)
      expect(problems[0]!.message).not.toContain('line ')
    },
    SLOW,
  )

  test(
    'says in a place where a plain house stands for it, once for all plots',
    async () => {
      const place: Scenery = { seed: 1, style: 'suburb', village: { houses: 5 }, ground: { size: 200 }, trees: 0 }
      const { grown, problems, style } = await growScenery({
        ...place,
        options: { kind: 'bungalow' },
        changes: { 'square-1': { options: { storeys: 3 } } },
      })
      expect(style).toEqual([])
      expect(problems.map(({ path, severity }) => [path, severity])).toEqual([
        [['changes', 'square-1', 'options', 'storeys'], 'warning'],
      ])
      expect(problems[0]!.message).toContain('a bungalow has one storey')
      expect(grown!.houses.filter(({ plain }) => plain).map(({ id }) => id)).toEqual(['square-1'])
      const all = await growScenery({ ...place, options: { kind: 'terraced', garage: 'carport' } })
      expect(all.problems).toHaveLength(1)
      expect(all.problems[0]!.path).toEqual(['options', 'garage'])
      expect(all.problems[0]!.message).toContain('and 2 more')
      const small = await growScenery({ ...place, options: { kind: 'detached', storeys: 3, area: 70 } })
      expect(small.problems).toHaveLength(1)
      expect(small.problems[0]!.message).toContain('area is 70:')
    },
    SLOW,
  )

  test(
    'is told once for a whole way, whose wishes all of its homes hear',
    async () => {
      const place = { seed: 2, style: 'timber', village: { houses: 14, ways: ['Mill Lane'] }, trees: 0 }
      const lane = async (change: PlotChange) => {
        const { grown, problems, style } = await growScenery({ ...place, changes: { 'mill-lane': change } })
        expect(style).toEqual([])
        const houses = grown!.houses.filter(({ id }) => id.startsWith('mill-lane'))
        expect(houses.length).toBeGreaterThan(1)
        return { houses, problems }
      }
      const good = await lane({ from: 'suburb', options: { kind: 'detached' }, wishes: { bedrooms: 4, baths: 2 } })
      expect(good.problems).toEqual([])
      for (const { house } of good.houses) expect(unmet(house, { bedrooms: 4, baths: 2 }, true)).toEqual([])
      const bad = await lane({ from: 'suburb', options: { kind: 'bungalow', area: 90 }, wishes: { bedrooms: 5 } })
      expect(bad.problems.map(({ path, severity }) => [path, severity])).toEqual([
        [['changes', 'mill-lane', 'options', 'area'], 'warning'],
      ])
      expect(bad.problems[0]!.message).toStartWith('changes "mill-lane", options: a bungalow with these rooms needs')
      expect(bad.houses.every(({ plain }) => plain)).toBe(true)
    },
    SLOW,
  )
})

describe('a style that hears the wishes', () => {
  const STYLE = `export const room = { wide: [9, 9], deep: 12 }
export const hears = ['wishes']
export default (plot, dice, set, wishes) => {
  if (wishes.bedrooms === 7) return { refuse: 'no room for 7', at: 'wishes.bedrooms' }
  if (wishes.bedrooms === 8) return { refuse: 'no', at: 'nowhere' }
  const outline = [[1, 1], [8, 1], [8, 8], [1, 8]]
  return {
    version: 1, name: JSON.stringify([wishes, plot.alone ?? false]),
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [0, 0, 9, 12], zones: [] },
    materials: {}, roofs: [], objects: [],
    floors: [{ id: 'ground', name: 'Ground', height: 2.6, rooms: [{ id: 'room', name: 'Room', outline, floor: 'wood', walls: '#fff' }],
      walls: outline.map((from, i) => ({ id: 'wall-' + i, from, to: outline[(i + 1) % 4], thickness: 0.3, exterior: true, openings: [] })) }],
  }
}`
  const own = (text: string) => ({ styleOf: () => text })

  test('gets them, also none, and is told that it stands by itself', async () => {
    const names = [undefined, { bedrooms: 2 }].map(async (wishes) => {
      const { house, problems } = await growHouse({ from: 'mine', wishes, inside: false }, own(STYLE))
      expect(problems).toEqual([])
      return house!.name
    })
    expect(await Promise.all(names)).toEqual(['[{},true]', '[{"bedrooms":2},true]'])
    const scenery: Scenery = {
      style: 'mine',
      village: { houses: 2 },
      changes: { 'square-1': { wishes: { baths: 1 } } },
    }
    const { grown } = await growScenery(scenery, own(STYLE))
    const [first, second] = grown!.houses
    expect([first!.house.name, second!.house.name, first!.heard]).toEqual(['[{"baths":1},false]', '[{},false]', true])
    // What it has made of them is its own thing: nobody counts the rooms again.
    expect((await growInsides(scenery, grown!)).problems).toEqual([])
  })

  test('one that does not hear them gets what it always got', async () => {
    const deaf = STYLE.replace("export const hears = ['wishes']\n", '').replace('wishes) =>', 'wishes = {}) =>')
    const { house, problems } = await growHouse({ from: 'mine', wishes: { baths: 1 }, inside: false }, own(deaf))
    expect(house!.name).toBe('[{},true]')
    expect(said(problems)[0]).toContain('inside is false')
  })

  test('says right what it hears and refuses', async () => {
    const wrong = await growHouse({ from: 'mine' }, own(STYLE.replace("['wishes']", "['dreams']")))
    expect(said(wrong.style)[0]).toContain('hears must be a list of "wishes"')
    const { problems, style } = await growHouse({ from: 'mine', wishes: { bedrooms: 7 } }, own(STYLE))
    expect([said(problems), problems[0]!.path, style]).toEqual([['wishes: no room for 7'], ['wishes', 'bedrooms'], []])
    const odd = await growHouse({ from: 'mine', wishes: { bedrooms: 8 } }, own(STYLE))
    expect(said(odd.style)[0]).toContain('a refusal must be like { refuse:')
  })
})

test('the lines of a home are checked without its style', () => {
  expect(checkStyledHouse({ from: 'suburb', wishes: { bedrooms: 2 }, inside: false })).toEqual([])
})

test(
  'a home has German names, down to the furniture',
  async () => {
    const lines = {
      from: 'suburb',
      seed: 3,
      wishes: { bedrooms: 4, rooms: ['study' as const] },
      options: { garage: 'carport' },
    }
    const { house } = await growHouse(lines)
    const german = inGerman(house!)
    const names = (of: House) =>
      [of, ...of.scene.zones, ...of.floors, ...of.floors.flatMap(({ rooms }) => rooms), ...of.objects].flatMap(
        ({ name }) => name ?? [],
      )
    expect(names(german)).toEqual(
      expect.arrayContaining([
        'Einfamilienhaus',
        'Erdgeschoss',
        'Wohnzimmer',
        'Kinderzimmer 2',
        'Carport',
        'Treppe',
        'Weg',
      ]),
    )
    // Only what is the same word in both languages stays.
    const same = ['Carport', 'Garage', 'Sofa', 'Vase', 'Bungalow']
    expect(names(house!).filter((name, i) => names(german)[i] === name && !same.includes(name))).toEqual([])
    expect(JSON.stringify(german).replace(/"name":"[^"]*"/g, '')).toBe(
      JSON.stringify(house).replace(/"name":"[^"]*"/g, ''),
    )
  },
  SLOW,
)
