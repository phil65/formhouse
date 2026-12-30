import { expect, test } from 'bun:test'
import { partBoxes } from '../src/house/catalog.js'
import { lowerEdge } from '../src/house/place.js'
import { checkHouse, findWay, type HouseObject, objectSize } from '../src/index.js'
import { farFrom, meet } from '../src/scenery/box.js'
import {
  checkScenery,
  describeScenery,
  freezeScenery,
  growHouse,
  growScenery,
  type Scenery,
  SceneryMemory,
} from '../src/scenery/index.js'

const box = (thing: HouseObject) => {
  const [w, d] = objectSize(thing)
  return { at: thing.position, rotation: thing.rotation, half: [w / 2, d / 2] as [number, number] }
}

for (const [wide, deep] of [
  [8, 8],
  [12, 17],
  [20, 20],
] as const) {
  test.each(['playground', 'football', 'basketball', 'carousel'])(
    '%s has room to walk from the gate on ' + wide + ' × ' + deep + ' m',
    async (game) => {
      const memory = new SceneryMemory()
      const court = game === 'football' || game === 'basketball'
      for (let seed = 1; seed <= 12; seed++) {
        const era = ['modern', 'classic', 'rustic'][Math.floor((seed - 1) / 4)]!
        const { house, style, problems, plain } = await growHouse(
          {
            from: 'playground',
            seed,
            plot: { wide, deep },
            options: { kind: game, era },
          },
          { memory },
        )
        expect({ seed, style, problems, plain }).toEqual({ seed, style: [], problems: [], plain: undefined })
        expect(checkHouse(house!)).toEqual([])
        const objects = house!.objects
        const ids = objects.map((o) => o.id)
        if (court) {
          const end = game === 'football' ? 'goal' : 'hoop'
          expect(ids).toEqual([end + '-1', end + '-2', 'markings'])
          expect(objects[0]!.rotation - objects[1]!.rotation).toBe(180)
        } else if (game === 'carousel') {
          const ride = objects.find((o) => o.id === 'carousel')!
          expect(ride.parts!.filter((p) => p.name?.endsWith(' saddle')).length).toBeGreaterThanOrEqual(6)
        } else {
          const toys = objects.filter((o) => o.type === 'custom' && !o.id.startsWith('bench-'))
          expect(toys.length).toBeGreaterThanOrEqual(4)
          expect(toys.length).toBeLessThanOrEqual(7)
          expect(ids).toEqual(expect.arrayContaining(['shade', 'bench-left', 'bench-right', 'leaf-left', 'leaf-right']))
        }
        // The paint is flat on the court and runs under the posts.
        const standing = objects.filter((o) => o.id !== 'markings')
        for (const [i, thing] of standing.entries()) {
          const low = thing.parts ? Math.min(...thing.parts.flatMap(partBoxes).map((b) => b.min[2])) : 0
          expect(lowerEdge(house!, thing) + low).toBeCloseTo(0, 2)
          const others = standing
            .slice(0, i)
            .filter((o) => meet(box(o), box(thing)))
            .map((o) => o.id)
          expect({ id: thing.id, others }).toEqual({ id: thing.id, others: [] })
          const way = findWay(house!, 'gate', thing.id)
          expect(way).toHaveProperty('length')
        }
      }
    },
    60000,
  )
}

test('on a narrow green the longer slide fits across the two places in the last row', async () => {
  const { house, style, problems } = await growHouse({ from: 'playground', plot: { wide: 15, deep: 17 } })
  expect([...style, ...problems]).toEqual([])
  expect(checkHouse(house!)).toEqual([])
  expect(house!.objects.map((o) => o.id)).toEqual(expect.arrayContaining(['slide', 'tabletennis', 'climbingframe']))
})

test.each(['playground', 'carousel'])(
  'the %s example grows without a substitute',
  async (name) => {
    const file = Bun.YAML.parse(await Bun.file(`${import.meta.dir}/../examples/${name}.scenery.yaml`).text())
    const { grown, style, problems } = await growScenery(file as Scenery)
    expect([...problems, ...style]).toEqual([])
    const plot = name === 'playground' ? 'green' : 'square-2'
    expect(grown!.houses.find((h) => h.id === plot)!.house.name.toLowerCase()).toBe(name)
  },
  30000,
)

test('a city keeps its park path, ground and houses when a landmark moves into the park', async () => {
  const base: Scenery = {
    style: 'brownstone',
    seed: 3,
    city: { avenues: 4, streets: 4, houses: 4, outskirts: 0 },
    changes: { 'block-1-1': 'none' },
  }
  const file = { ...base, landmark: 'playground' }
  const { grown, problems, style } = await growScenery(file)
  const { grown: before } = await growScenery(base)
  expect([...problems, ...style]).toEqual([])
  expect(grown!.houses.slice(0, -1)).toEqual(before!.houses)
  expect(grown!.ground).toEqual(before!.ground)
  expect(grown!.ways).toEqual(before!.ways)
  expect(grown!.houses.at(-1)).toMatchObject({ id: 'green', house: { name: 'Playground' } })
  expect(describeScenery(grown!)).toContain('Park landmark green')
  expect(checkScenery({ ...file, changes: { ...base.changes, green: 'none' } })).toEqual([])
  const plot = grown!.plots.find((p) => p.site)!
  const park = grown!.city!.blocks.find((b) => b.is === 'park')!
  expect(farFrom(park, plot.at)).toBe(0)
  expect(grown!.trees.every((t) => farFrom(plot, t.at) > 0)).toBe(true)
  const path = grown!.outside!.gardens.find((g) => g.id === park.id)!.path!
  expect(path).toEqual(before!.outside!.gardens.find((g) => g.id === park.id)!.path!)
  expect(path.line.every((p) => farFrom(plot, p) > path.wide / 2)).toBe(true)
  const kept = await growScenery(freezeScenery(file, grown!, ['green']))
  expect(kept.grown).toEqual(grown!)
}, 30000)
