import { expect, test } from 'bun:test'
import {
  checkScenery,
  describeScenery,
  freezeLayout,
  freezeScenery,
  growInsides,
  growScenery,
  LAYOUTS,
  type Scenery,
} from '../src/scenery/index.js'
import { farFrom, meet } from '../src/scenery/box.js'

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
  expect(texts({ landmark: 'castle', layout: undefined, village: { houses: 5 } })[0]).toContain(
    'only a layout keeps a site',
  )
  const { grown, problems } = await growScenery({ ...place, landmark: 'lighthose' }, only)
  expect(problems.map(({ message }) => message)).toEqual(texts({ landmark: 'lighthose' }))
  expect(grown!.plots.some(({ site }) => site)).toBe(false)
}, 30_000)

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
