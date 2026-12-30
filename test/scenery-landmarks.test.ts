import { expect, test } from 'bun:test'
import {
  checkScenery,
  depthAt,
  describeScenery,
  freezeLayout,
  freezeScenery,
  growInsides,
  growScenery,
  type Scenery,
} from '../src/scenery/index.js'
import { LAYOUTS } from '../src/scenery/layouts/fields.js'
import { corners, farFrom, meet } from '../src/scenery/box.js'

const place = { style: 'fachwerk', seed: 3, layout: { kind: 'canals', houses: 8 } } as const satisfies Scenery
const only = { only: 'layout' } as const

for (const [kind, id] of [
  ['old-town', 'axis'],
  ['hill-town', 'hilltop'],
  ['canals', 'quay'],
  ['garden-suburb', 'green'],
  ['medina', 'court'],
] as const)
  test(`${kind}: a landmark stands on its site and moves nothing`, async () => {
    const file: Scenery = { ...place, landmark: 'lighthouse', layout: { kind, houses: 8 } }
    const { landmark: _, ...without } = file
    const { grown, problems, style } = await growScenery(file)
    const { grown: bare } = await growScenery(without)
    expect([...problems, ...style]).toEqual([])
    const { houses, plots, trees, layout } = grown!
    expect(houses.slice(0, -1)).toEqual(bare!.houses)
    expect(houses.at(-1)).toMatchObject({ id, house: { name: 'Lighthouse' } })
    expect(layout).toEqual(bare!.layout!)
    const plot = plots.at(-1)!
    expect(plot).toMatchObject({ id, site: id })
    expect(plots.slice(0, -1)).toEqual(bare!.plots)
    expect(plots.slice(0, -1).some((other) => meet(plot, other))).toBe(false)
    // Those of an avenue stand at its way, as before every house.
    expect(trees.some(({ at, way }) => !way && farFrom(plot, at) < 1)).toBe(false)
    expect((await growScenery({ ...file, layout: freezeLayout(grown!) })).grown).toEqual(grown!)
  }, 30_000)

test('every layout has a site for one', () => {
  for (const kind of Object.keys(LAYOUTS) as (keyof typeof LAYOUTS)[])
    expect(checkScenery({ ...place, landmark: 'castle', layout: { kind, houses: 8 } })).toEqual([])
}, 30_000)

test('changes set the rest of it, or something else, or a park', async () => {
  const grownWith = async (more: Partial<Scenery>) => (await growScenery({ ...place, ...more })).grown!
  const plain = await grownWith({ landmark: 'castle' })
  const round = await grownWith({ landmark: 'castle', changes: { quay: { options: { keep: 'round' } } } })
  const [a, b] = [plain, round].map(({ houses }) => houses.at(-1)!)
  expect(b!.house.name).toBe(a!.house.name)
  expect(b!.house).not.toEqual(a!.house)
  const own = await grownWith({ changes: { quay: { from: 'pagoda' } } })
  expect(own.houses.at(-1)).toMatchObject({ id: 'quay', house: { name: 'Pagoda' } })
  const none = await grownWith({ landmark: 'castle', changes: { quay: 'none' } })
  expect(none).toEqual(await grownWith({}))
}, 30_000)

test('what is said about its way is not for it, and it can be kept', async () => {
  const file: Scenery = { ...place, landmark: 'castle' }
  const { grown } = await growScenery(file)
  const { way } = grown!.plots.at(-1)!
  const other = await growScenery({ ...file, changes: { [way!]: { from: 'timber' } } })
  expect(other.grown!.houses.at(-1)).toEqual(grown!.houses.at(-1)!)
  const kept = await growScenery(freezeScenery(file, grown!, ['quay']))
  expect(kept.problems).toEqual([])
  expect(kept.grown!.houses.at(-1)).toEqual(grown!.houses.at(-1)!)
  const inside = await growInsides(file, grown!, { ids: ['quay'] })
  expect([...inside.problems, ...inside.style]).toEqual([])
}, 30_000)

test('says what is wrong with it', async () => {
  const texts = (more: object) => checkScenery({ ...place, ...more }).map(({ message }) => message)
  expect(texts({ landmark: 'lighthose' })).toEqual(['landmark: there is no style "lighthose"; it is left out'])
  expect(texts({ changes: { quay: { seed: 2 } } })[0]).toContain('nothing stands on this site')
  const { grown, problems } = await growScenery({ ...place, landmark: 'lighthose' }, only)
  expect(problems.map(({ message }) => message)).toEqual(texts({ landmark: 'lighthose' }))
  expect(grown!.plots.some(({ site }) => site)).toBe(false)
}, 30_000)

const village = { style: 'timber', seed: 2, village: { houses: 24 } } as const satisfies Scenery

test('a village finds a site beside a way for one, and is what it was without', async () => {
  const waters = [
    ['lighthouse', 'sea'],
    ['castle', 'river'],
    ['windmill', 'none'],
    ['chapel', 'lake'],
  ] as const
  for (const [landmark, water] of waters)
    for (const seed of [1, 2, 3]) {
      const file: Scenery = { ...village, seed, water }
      const { grown: bare, used } = await growScenery(file, only)
      const marked = await growScenery({ ...file, landmark }, only)
      expect(marked.problems).toEqual([])
      const { plots, ways, layout } = marked.grown!
      const plot = plots.at(-1)!
      expect(plot).toMatchObject({ id: 'green', site: 'green', way: expect.any(String) })
      const others = plots.slice(0, -1)
      expect(others.filter((one) => meet(one, plot, 1.7))).toEqual([])
      // No plot moves: those it lies on go, and none at the square.
      expect(
        others.every((one) =>
          Bun.deepEquals(
            one,
            bare!.plots.find(({ id }) => id === one.id),
          ),
        ),
      ).toBe(true)
      expect(marked.used).toHaveLength(25)
      expect(used!.filter((id) => id.startsWith('square-') && !marked.used!.includes(id))).toEqual([])
      for (const { line, wide } of ways) for (const p of line) expect(farFrom(plot, p)).toBeGreaterThan(wide / 2)
      expect(corners(plot).some((p) => depthAt(marked.grown!, p) > 0)).toBe(false)
      expect(layout).toBeUndefined()
      const off = { ...file, landmark, changes: { green: 'none' } } as const
      expect(checkScenery(off)).toEqual([])
      const { problems: _, ...none } = await growScenery(off, only)
      expect(none.grown).toEqual(bare!)
    }
}, 60_000)

test('in a village a lighthouse is at the shore, a castle has room for its walls, a mill is outside', async () => {
  const at = async (landmark: string, water: Scenery['water']) => {
    const { grown } = await growScenery({ ...village, landmark, water }, only)
    return { plot: grown!.plots.at(-1)!, sea: grown!.water?.waters[0]!.outline }
  }
  const { plot, sea } = await at('lighthouse', 'sea')
  expect(Math.min(...sea!.map((p) => farFrom(plot, p)))).toBeLessThan(30)
  expect((await at('castle', 'none')).plot.half).toEqual([10, 10])
  expect(Math.hypot(...(await at('windmill', 'none')).plot.at)).toBeGreaterThan(100)
  expect(Math.hypot(...(await at('chapel', 'none')).plot.at)).toBeLessThan(60)
}, 30_000)

test('kept, it stays where it is, also where another building than the landmark had its say', async () => {
  const places = [
    { ...village, water: 'none' },
    { style: 'machiya', seed: 2, city: { houses: 3 }, outside: 'none' },
  ] as const
  for (const place of places)
    for (const [landmark, from] of [
      ['chapel', 'windmill'],
      ['castle', 'chapel'],
    ] as const) {
      const changes = { green: { from }, ...('city' in place && { 'block-2-1': 'none' as const }) }
      const file: Scenery = { ...place, landmark, changes }
      const { grown } = await growScenery(file)
      const kept = freezeScenery(file, grown!, ['green'])
      expect(kept).toMatchObject({ landmark: from })
      const again = await growScenery(kept)
      expect(again.problems).toEqual([])
      expect(again.grown!.plots).toEqual(grown!.plots)
      expect(again.grown!.houses).toEqual(grown!.houses)
    }
}, 60_000)

test('a city park has room for each of them, whatever the style of the houses', async () => {
  for (const style of ['machiya', 'island', 'warehouse'])
    for (const landmark of ['pagoda', 'windmill', 'domechurch', 'lighthouse']) {
      const place = { style, city: { houses: 0 }, outside: 'none', changes: { 'block-2-1': 'none' } } as const
      const { grown, problems } = await growScenery({ ...place, landmark })
      expect([style, landmark, problems.filter(({ path }) => path[0] === 'landmark')]).toEqual([style, landmark, []])
      const [mark] = grown!.houses
      expect(mark!.id).toBe('green')
      const plot = grown!.plots.find(({ site }) => site)!
      expect(grown!.plots.filter((other) => other !== plot && meet(plot, other, -0.02))).toEqual([])
      const park = grown!.city!.blocks.find(({ is }) => is === 'park')!
      expect(corners(plot).every((p) => farFrom({ ...park, rotation: 0 }, p) === 0)).toBe(true)
    }
}, 60_000)

test('a city park handles fachwerk as landmark without creating an empty plot', async () => {
  const { grown, problems } = await growScenery({
    style: 'warehouse',
    seed: 1,
    city: { avenues: 3, streets: 2 },
    landmark: 'fachwerk',
    changes: { 'block-2-1': 'none' },
  })
  expect(problems.filter(({ severity }) => severity === 'error')).toEqual([])
  const plot = grown!.plots.find(({ site }) => site)
  expect(plot).toBeDefined()
  expect(plot!.half[0]).toBeGreaterThan(0)
  expect(plot!.half[1]).toBeGreaterThan(0)
  expect(grown!.houses.some(({ id }) => id === plot!.id)).toBe(true)
})

test('in a village it can be changed, kept and walked into, and is told', async () => {
  const file: Scenery = { ...village, landmark: 'chapel' }
  const { grown, problems } = await growScenery(file)
  expect(problems).toEqual([])
  const { house } = grown!.houses.at(-1)!
  expect(house.name).toBe('Mountain chapel')
  expect(describeScenery(grown!)).toContain('Landmark green at')
  const other = await growScenery({ ...file, changes: { green: { from: 'castle' } } })
  expect(other.grown!.houses.at(-1)).toMatchObject({ id: 'green', house: { name: expect.stringContaining('Castle') } })
  const kept = await growScenery(freezeScenery(file, grown!, ['green']))
  expect(kept.problems).toEqual([])
  expect(kept.grown!.houses.at(-1)).toEqual(grown!.houses.at(-1)!)
  const inside = await growInsides(file, grown!, { ids: ['green'] })
  expect([...inside.problems, ...inside.style]).toEqual([])
}, 30_000)

test('it may have a garden, though its plot has no number', async () => {
  const file = { style: 'fachwerk', seed: 1, village: { houses: 5 }, landmark: 'fachwerk' } as const
  const { grown, problems } = await growScenery({ ...file, changes: { green: { garden: 'hedge' } } })
  expect(problems).toEqual([])
  expect(grown!.outside!.gardens.find(({ id }) => id === 'green')!.border!.kind).toBe('hedge')
})

test('a village that is full has no room for one', () => {
  const file = { style: 'chalet', seed: 1, water: 'river', village: { houses: 45 } } as const
  expect(checkScenery(file)).toEqual([])
  const [full, ...rest] = checkScenery({ ...file, landmark: 'chapel' })
  expect([full!.severity, full!.path, rest]).toEqual(['warning', ['landmark'], []])
  // Taken back, it needs none.
  expect(checkScenery({ ...file, landmark: 'chapel', changes: { green: 'none' } })).toEqual([])
  expect(full!.message).toContain('no room for its site')
})

test('is told', async () => {
  const { grown } = await growScenery({ ...place, landmark: 'castle' })
  const text = describeScenery(grown!)
  expect(text).toContain('with a landmark, quay')
  expect(text).not.toContain('The house furthest out is quay')
}, 30_000)

test('a layout without a word about houses has as many as fit', () => {
  expect(checkScenery({ style: 'suburb', layout: 'old-town' })).toEqual([])
  const [wrong] = checkScenery({ style: 'suburb', layout: { kind: 'old-town', houses: 100 } })
  expect(wrong!.message).toContain('room for')
})

const drawing = (sites: object[], more: object = {}) => ({
  style: 'fachwerk',
  layout: {
    square: [[-8, -8], [8, -8], [8, 8], [-8, 8]],
    ways: [{ name: 'Main', line: [[8, 0], [170, 0]], wide: 6 }],
    sites,
    houses: 4,
  },
  ...more,
}) // prettier-ignore
const site = (id: string, at: number[], half = [9, 9]) => ({ id, is: 'axis', at, rotation: 180, half })
const said = (file: object) => checkScenery(file).map(({ message }) => message)

test('a drawing has to put the site of a landmark on free land, and with an id of its own', () => {
  expect(said(drawing([site('here', [60, -13])], { landmark: 'castle' }))).toEqual([])
  expect(said(drawing([site('here', [0, 0])], { landmark: 'castle' }))[0]).toContain('put "here" on free land')
  expect(said(drawing([site('main-l1', [60, -13])], { landmark: 'castle' }))[0]).toContain('choose another one')
  expect(said(drawing([site('here', [60, -9], [2, 2])], { landmark: 'castle' }))[0]).toContain('too small')
})

test('with several sites landmark is for the first, and changes count for each', async () => {
  const sites = [site('landmark', [60, -13]), site('second', [100, -13])]
  const changes = { landmark: { name: 'Fort' }, second: { from: 'typo' } }
  const file = drawing(sites, { landmark: 'castle', changes })
  const { grown, problems } = await growScenery(file)
  expect(grown!.houses.slice(-2).map(({ id, house }) => [id, house.name.startsWith('Castle')])).toEqual([
    ['landmark', false],
    ['second', false],
  ])
  expect(grown!.houses.at(-2)!.house.name).toBe('Fort')
  expect(problems.map(({ message }) => message)).toEqual([expect.stringContaining('no style "typo"')])
}, 30_000)

test('a way called Landmark is told about itself', async () => {
  const file = drawing([], { changes: { landmark: { from: 'pagoda', options: { tiers: 'five' } } } })
  file.layout.ways[0]!.name = 'Landmark'
  const { problems } = await growScenery({
    ...file,
    layout: {
      ...file.layout,
      plots: [{ id: 'one', way: 'landmark', at: [60, 8], rotation: 0, half: [4, 4], height: 0 }],
      houses: 1,
    },
  })
  expect(problems[0]!.path?.join('.') ?? '').toContain('changes')
}, 30_000)
