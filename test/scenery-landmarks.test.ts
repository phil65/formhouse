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
  expect(texts({ landmark: 'lighthose' })).toEqual(['landmark: there is no style "lighthose"; its site stays a park'])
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
