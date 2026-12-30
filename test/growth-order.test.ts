/** The order in which a place would have grown. */
import { describe, expect, test } from 'bun:test'
import { type Grown, growScenery, growthOrder, type GrowthStep, type Scenery } from '../src/scenery/index.js'
import { nearestOn } from '../src/scenery/ground.js'

const PLACES: Record<string, Scenery> = {
  village: { seed: 3, style: 'fachwerk', ground: { size: 200 }, village: { houses: 16 }, trees: 20 },
  city: { seed: 7, style: 'fachwerk', city: { avenues: 3, streets: 3, houses: 20 }, trees: 12 },
  'old town with a river and a castle': {
    seed: 2,
    style: 'fachwerk',
    layout: { kind: 'old-town', houses: 40 },
    water: 'river',
    landmark: 'castle',
    trees: 12,
  },
  'hill town': { seed: 1, style: 'coast', layout: { kind: 'hill-town', houses: 30 }, trees: 8 },
}

const grow = async (scenery: Scenery): Promise<Grown> => (await growScenery(scenery, { timeout: 60_000 })).grown!
const out = ([x, y]: readonly [number, number]) => Math.sqrt(x * x + y * y)
const mean = (list: number[]) => list.reduce((sum, one) => sum + one, 0) / list.length
const turnOf = (order: GrowthStep[], kind: string, id: string) =>
  order.findIndex((step) => step.kind === kind && step.id === id)

describe.each(Object.entries(PLACES))('%s', (name, scenery) => {
  const place = grow(scenery)

  test('every way, house, thing outside and tree is in it once', async () => {
    const grown = await place
    const order = growthOrder(grown)
    const all = [
      ...grown.ways.map(({ id }) => `way ${id}`),
      ...[...grown.houses, ...(grown.city?.outskirts?.houses ?? [])].map(({ id }) => `house ${id}`),
      ...(grown.outside?.things ?? []).map(({ id }) => `thing ${id}`),
      ...grown.trees.map((_, i) => `tree ${i}`),
    ]
    expect(grown.houses.length).toBeGreaterThan(10)
    expect(order.map(({ kind, id }) => `${kind} ${id}`).sort()).toEqual(all.sort())
    expect(order[0]!.at).toBeGreaterThan(0)
    expect(order.at(-1)!.at).toBe(1)
    expect(order.every((step, i) => !i || step.at > order[i - 1]!.at)).toBe(true)
  })

  test('the houses come as their layout gave out the plots, the middle before the edge', async () => {
    const grown = await place
    const order = growthOrder(grown)
    const rows = order.filter(({ step }) => step === 'houses').map(({ id }) => id)
    const turns = grown.plots.filter(({ site }) => site === undefined).map(({ id }) => id)
    expect(rows.filter((id) => turns.includes(id))).toEqual(turns.filter((id) => rows.includes(id)))
    const far = order
      .filter(({ kind }) => kind === 'house')
      .map(({ id }) =>
        out([...grown.houses, ...(grown.city?.outskirts?.houses ?? [])].find((one) => one.id === id)!.at),
      )
    const quarter = Math.ceil(far.length / 4)
    // A hill town begins at the gate as well: that is the story of its layout, and the order keeps it.
    if (name !== 'hill town') expect(mean(far.slice(0, quarter))).toBeLessThan(mean(far.slice(-quarter)) * 0.75)
  })

  test('a way is there before the first house at it, and a bridge right after its way', async () => {
    const grown = await place
    const order = growthOrder(grown)
    for (const plot of grown.plots) {
      const house = turnOf(order, 'house', plot.id)
      if (house >= 0 && plot.way !== undefined) expect(turnOf(order, 'way', plot.way)).toBeLessThan(house)
    }
    // The ways that touch the square are the first of all.
    const first = order.findIndex(({ kind }) => kind === 'house')
    const begun = order.slice(0, first).map(({ id }) => grown.ways.find((way) => way.id === id))
    expect(begun.some((way) => way && nearestOn(way.line, [0, 0]).far < 40)).toBe(true)
    for (const deck of grown.water?.bridges ?? []) {
      const [way, bridge] = [turnOf(order, 'way', deck.way), turnOf(order, 'thing', deck.id)]
      if (bridge < 0) continue
      expect(bridge).toBeGreaterThan(way)
      expect(order.slice(way + 1, bridge).every(({ step, kind }) => step === 'ways' && kind === 'thing')).toBe(true)
    }
    const houses = order.findLastIndex(({ kind }) => kind === 'house')
    expect(order.findIndex(({ step }) => step === 'outside' || step === 'trees')).toBeGreaterThan(houses)
  })

  test('the same place gives the same order', async () => {
    const grown = await place
    expect(growthOrder(grown)).toEqual(growthOrder(structuredClone(grown)))
    expect(growthOrder(await grow(scenery))).toEqual(growthOrder(grown))
  })

  test('only the plots, whose order is that of the layout, and the trees, which have no id, are taken as they come', async () => {
    const grown = await place
    const { water, outside, city } = grown
    const turned: Grown = {
      ...grown,
      ways: grown.ways.toReversed(),
      houses: grown.houses.toReversed(),
      ...(water && { water: { ...water, bridges: water.bridges.toReversed(), jetties: water.jetties.toReversed() } }),
      ...(outside && { outside: { ...outside, things: outside.things.toReversed() } }),
      ...(city?.outskirts && {
        city: { ...city, outskirts: { ...city.outskirts, houses: city.outskirts.houses.toReversed() } },
      }),
    }
    expect(growthOrder(turned)).toEqual(growthOrder(grown))
  })
})

test('a landmark comes once the houses have got as far out as it stands', async () => {
  const grown = await grow(PLACES['old town with a river and a castle']!)
  const order = growthOrder(grown)
  const at = (id: string) => out(grown.houses.find((one) => one.id === id)!.at)
  const houses = order.filter(({ kind }) => kind === 'house')
  const turn = houses.findIndex(({ step }) => step === 'landmark')
  const mark = houses[turn]!
  expect(grown.plots.find(({ id }) => id === mark.id)!.site).toBeDefined()
  // Not the first and not the last: all before it stand nearer to the square, the next one further out.
  expect(turn).toBeGreaterThan(0)
  expect(turn).toBeLessThan(houses.length - 1)
  expect(houses.slice(0, turn).every(({ id }) => at(id) < at(mark.id))).toBe(true)
  expect(at(houses[turn + 1]!.id)).toBeGreaterThanOrEqual(at(mark.id))
})

test('two bridges of one way come the nearer one first, whichever is the first in the list', async () => {
  const grown = await grow(PLACES['old town with a river and a castle']!)
  const { water, outside } = grown
  const deck = water!.bridges.find(({ id }) => outside!.things.some((thing) => thing.id === id))!
  const thing = outside!.things.find(({ id }) => id === deck.id)!
  const at: [number, number] = [deck.at[0] * 2 + 1, deck.at[1] * 2 + 1]
  const twice = (bridges: Grown['water'] & {}): Grown => ({
    ...grown,
    water: bridges,
    outside: { ...outside!, things: [...outside!.things, { ...thing, id: 'a-second', at }] },
  })
  const second = { ...deck, id: 'a-second', at }
  const one = growthOrder(twice({ ...water!, bridges: [...water!.bridges, second] }))
  const turn = turnOf(one, 'thing', deck.id)
  expect(one.slice(turn, turn + 2).map(({ id }) => id)).toEqual([deck.id, 'a-second'])
  expect(growthOrder(twice({ ...water!, bridges: [second, ...water!.bridges] }))).toEqual(one)
})

test('a hill town grows from its square and from its gate at once, as its layout fills it', async () => {
  const grown = await grow(PLACES['hill town']!)
  const gate = grown.layout!.sites!.find(({ is }) => is === 'gate')!.at
  const from = (id: string, [x, y]: readonly [number, number]) => {
    const { at } = grown.houses.find((one) => one.id === id)!
    return out([at[0] - x, at[1] - y])
  }
  const first = growthOrder(grown)
    .filter(({ step }) => step === 'houses')
    .slice(0, 8)
  expect(from(first[0]!.id, [0, 0])).toBeLessThan(45)
  expect(first.some(({ id }) => from(id, gate) < 45)).toBe(true)
})

test('a city has the houses beyond its last ways after those within', async () => {
  const grown = await grow(PLACES.city!)
  const order = growthOrder(grown)
  const beyond = grown.city!.outskirts!.houses.map(({ id }) => turnOf(order, 'house', id))
  const within = grown.houses.map(({ id }) => turnOf(order, 'house', id))
  expect(beyond.length).toBeGreaterThan(0)
  expect(Math.min(...beyond)).toBeGreaterThan(mean(within))
})
