import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildScenery, MaterialLibrary } from '../src/build/index.js'
import type { P2 } from '../src/index.js'
import { corners, farFrom, meet, onPlan, seenFrom } from '../src/scenery/box.js'
import {
  checkScenery,
  depthAt,
  describeScenery,
  freezeScenery,
  growInsides,
  type Grown,
  growScenery,
  heightAt,
  type Plot,
  type Scenery,
  SCENERY_SCHEMA,
  standAt,
  type StylePlot,
} from '../src/scenery/index.js'
import { nearestOn } from '../src/scenery/ground.js'
import { layoutOf } from '../src/scenery/layout.js'
import type { Room } from '../src/scenery/style.js'

/** Plain boxes as large as their plots, higher in the middle; each has the facts it was told as its name. */
const box = (room: string, more = '') => `
export const room = ${room}
export const options = { storeys: { type: 'integer', minimum: 1, maximum: 5, default: 2 } }
export default function box(plot, dice, { storeys }) {
  const { wide, deep, id, at, edges, free, central } = plot
  const outline = [[0, 0], [wide, 0], [wide, deep], [0, deep]]
  const floors = Array.from({ length: storeys + Math.round(4 * central) }, (_, n) => ({
    id: 'f' + n, name: 'Floor ' + n, height: 3,
    walls: outline.map((from, i) => ({
      id: 'w' + n + i, from, to: outline[(i + 1) % 4], thickness: 0.3, exterior: true, surface: ${more || "'brick:#8c4b3c'"},
      openings: n || i ? [] : [{ id: 'door', type: 'door', at: wide / 2, width: 1.2, height: 2.2, sill: 0 }],
    })),
    rooms: [{ id: 'r' + n, name: 'Hall', outline, floor: 'concrete', walls: 'plaster' }],
  }))
  return {
    version: 1, name: JSON.stringify({ id, at, wide, deep, edges, free, central }), materials: {}, objects: [], floors,
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [0, 0, wide, deep], zones: [] },
    roofs: [{ id: 'roof', type: 'flat', rect: [0, 0, wide, deep], eaves: 3.25 * floors.length, overhang: 0, pitch: 0, surface: 'gravel', items: [] }],
  }
}`
const STYLES: Record<string, string> = {
  'box.style.ts': box('{ wide: [13, 20], deep: 16 }'),
  'deep.style.ts': box('{ wide: [8, 12], deep: 22 }', "plot.look?.values?.walls ?? 'stone:#8f8a80'"),
}
const file = (more: Partial<Scenery> = {}): Scenery => ({
  seed: 7,
  style: 'box.style.ts',
  city: { avenues: ['Park Avenue', '5th Avenue', 'Lexington Avenue', '3rd Avenue'], streets: 4 },
  ...more,
})
const growth = (scenery: Scenery) =>
  growScenery(scenery, { styleOf: (name: string) => STYLES[name], timeout: 60_000 } as never)
const grow = async (more: Partial<Scenery> = {}): Promise<Grown> => {
  const { grown, problems, style } = await growth(file(more))
  expect([...problems, ...style]).toEqual([])
  return grown!
}
const factsIn = ({ houses }: Grown) => houses.map(({ house }) => JSON.parse(house.name) as StylePlot)
const messages = (value: unknown) => checkScenery(value).map(({ message }) => message)
const at = ({ plots }: Grown, id: string): Plot => plots.find((plot) => plot.id === id)!
const blockIn = (grown: Grown, id: string) => grown.city!.blocks.find((one) => one.id === id)!

const city = await grow()
const { blocks, crossings, bounds } = city.city!

describe('the grid', () => {
  test('has the ways that are asked for, straight and from edge to edge', () => {
    expect(city.ways.map(({ id }) => id)).toEqual([
      ...['park-avenue', '5th-avenue', 'lexington-avenue', '3rd-avenue'],
      ...['1st-street', '2nd-street', '3rd-street', '4th-street'],
    ])
    for (const [i, { line, wide }] of city.ways.entries()) {
      const along = i < 4 ? 1 : 0
      expect(new Set(line.map((p) => p[1 - along])).size).toBe(1)
      expect(line[0]![along]).toBeLessThan(-city.ground.size / 2)
      expect(line.at(-1)![along]).toBeGreaterThan(city.ground.size / 2)
      expect(wide).toBe(i < 4 ? 12 : 8)
    }
    expect(crossings).toHaveLength(4 * 4 * 4)
  })

  test('has nine blocks between them, and the one in the middle is the square', () => {
    const own = blocks.filter(({ id }) => id)
    expect(own.map(({ id }) => id)).toEqual([1, 2, 3].flatMap((c) => [1, 2, 3].map((r) => `block-${c}-${r}`)))
    expect(own.filter(({ is }) => is).map(({ id, is, at }) => [id, is, at])).toEqual([['block-2-2', 'square', [0, 0]]])
    const [first] = own
    // Two rows of houses back to back, with the pavement around them.
    expect(first!.half[1]).toBeGreaterThanOrEqual(16 + first!.walk)
    expect(first!.at[0] - first!.half[0]).toBeGreaterThan(bounds[0])
    expect(city.square.every(([x, y]) => farFrom(own[4]!, [x, y]) === 0)).toBe(true)
  })

  test('has as many avenues and streets by itself, and room for houses on all of its plots', async () => {
    const usual = await grow({ city: {} })
    expect(usual.ways.map(({ name }) => name)).toContain('2nd Avenue')
    expect(usual.ways).toHaveLength(8)
    expect(usual.houses).toHaveLength(usual.plots.length)
    expect(usual.houses.length).toBeGreaterThan(60)
    expect(usual.houses.length).toBeLessThanOrEqual(100)
    expect(usual.next).toBeUndefined()
  })

  test('is told with what is wrong with it', () => {
    const own = (given: unknown, more = {}) => messages({ style: 'fachwerk', city: given, ...more })
    expect(own({})).toEqual([])
    expect(own({}, { village: { houses: 3 } })).toEqual([
      'a place is a village or a city, and this has both: leave one of them out',
    ])
    expect(messages({ style: 'fachwerk' })).toEqual([
      'village or city is needed, one of them: village: { houses: 40 }, or city: { avenues: 4, streets: 4 }',
    ])
    expect(own({ avenues: 7 })).toEqual([
      expect.stringMatching(/^city: avenues must be how many, 2 to 6, or a list of as many names/),
    ])
    expect(own({ avenues: 2, streets: 2 })).toEqual([
      'city: between 2 avenues and 2 streets there is only the square: one more of them',
    ])
    expect(own({ avenues: ['Broadway', 'broadway'] })).toEqual([
      'city: the ways "Broadway" and "broadway" get the same id "broadway": give one of them another name',
    ])
    expect(own({ streets: ['Block 1 2', 'Canal Street', 'Wall Street'] })).toEqual([
      'city: the way "Block 1 2" gets the id "block-1-2", which is that of a block: another name',
    ])
    // One that nobody has named is told at the one somebody has.
    const [twice] = checkScenery({ style: 'fachwerk', city: { avenues: ['1st Street', 'Broadway'], streets: 4 } })
    expect(twice!.path).toEqual(['city', 'avenues'])
    expect(own({}, { ground: { size: 120 } })).toEqual([
      expect.stringMatching(/^city: 4 avenues and 4 streets .* need a ground.size of \d+: a larger one than 120/),
    ])
    expect(own({ avenues: 6, streets: 8 })).toEqual([
      expect.stringMatching(/^city: it has \d+ plots, and a place 100 houses at most: those furthest out stay empty/),
    ])
    expect(own({ avenues: 6, streets: 8, houses: 60 })).toEqual([])
    const kinds = (SCENERY_SCHEMA as { oneOf?: { required: string[] }[] }).oneOf
    expect(kinds?.map(({ required }) => required)).toEqual([['village'], ['city']])
  })
})

test('houses of one width, and such as are wider than others are deep, have their plots', async () => {
  const roomy = (wide: [number, number], deep: number) => ({ wide, deep, setback: [0, 0] as const })
  const plotsWith = (room: Room, more: Partial<Scenery> = {}, other?: Room) =>
    layoutOf(file(more), room, undefined, () => other)
  for (const [wide, deep] of [
    [8, 12.3],
    [8.33, 12],
    [24, 30],
    [6, 6],
  ] as const) {
    const { plots, short, city: made } = plotsWith(roomy([wide, wide], deep), { ground: { size: 400 }, city: {} })
    expect(short).toBeUndefined()
    expect(new Set(plots.map(({ half }) => half[0])).size).toBe(1)
    // Two rows, and what is left over at the ends of a block is less than a house.
    const { half, walk } = made!.blocks[0]!
    expect(half[1] - walk).toBeLessThan(deep + wide)
  }
  const { plots } = plotsWith(roomy([8, 12], 8), { changes: { 'park-avenue': { from: 'timber' } } }, roomy([18, 24], 8))
  expect(plots.filter(({ way }) => way === 'park-avenue')).toHaveLength(3)
})

describe('its plots', () => {
  test('stand wall to wall around their blocks, with their fronts at the pavement', () => {
    for (const plot of city.plots) {
      const block = blockIn(city, plot.block!)
      const inner = { ...block, half: [block.half[0] - block.walk, block.half[1] - block.walk] as P2 }
      for (const corner of corners(plot)) expect(farFrom(inner, corner)).toBeLessThan(0.01)
      const way = city.ways.find(({ id }) => id === plot.way)!
      // The middle of its front looks at its way.
      const [, off] = seenFrom(plot, nearestOn(way.line, plot.at).at)
      expect(off).toBeCloseTo(-(plot.half[1] + 3.5 + way.wide * 0.48), 1)
    }
    for (const [i, one] of city.plots.entries())
      expect(city.plots.slice(i + 1).some((other) => meet(one, other, -0.01))).toBe(false)
  })

  test('are told to the style as they are', () => {
    const facts = factsIn(city)
    for (const { at, wide, deep, free, edges } of facts) {
      expect(at).toBe('way')
      expect(wide).toBeGreaterThanOrEqual(12.99)
      expect(wide).toBeLessThanOrEqual(20.01)
      expect(deep).toBe(16)
      if (edges.left === 'neighbour') expect(free.left).toBeLessThan(0.1)
      if (edges.right === 'neighbour') expect(free.right).toBeLessThan(0.1)
    }
    // Two houses at each end of a block have a way on two sides, on eight blocks.
    const isCorner = ({ edges }: StylePlot) => [edges.left, edges.right].some((edge) => edge === 'street' || edge === 'square') // prettier-ignore
    expect(facts.filter(isCorner)).toHaveLength(8 * 4)
    expect(facts.every(({ edges }) => edges.front === 'street')).toBe(true)
  })

  test('are filled from the middle outwards, and hear how near they are to it', async () => {
    const few = await grow({ city: { ...file().city, houses: 12 } })
    expect(few.plots).toEqual(city.plots)
    expect(few.houses.map(({ id }) => id)).toEqual(city.houses.slice(0, 12).map(({ id }) => id))
    expect(few.next).toBe(city.houses[12]!.id)
    const central = factsIn(city).map((plot) => plot.central)
    expect(Math.max(...central)).toBeGreaterThan(0.95)
    expect(Math.min(...central)).toBeLessThan(0.1)
    expect(central[0]).toBeGreaterThan(0.9)
    expect(central.at(-1)).toBeLessThan(0.15)
  })

  test('of a village hear it as well', async () => {
    const village = await growth({ ...file(), city: undefined, village: { houses: 40 } })
    const facts = factsIn(village.grown!)
    for (const { at, central } of facts) at === 'square' ? expect(central).toBe(1) : expect(central).toBeLessThan(1)
    expect(facts.at(-1)!.central).toBeLessThan(0.6)
  })

  test('nearly all stay with hills, and houses stand as high as their pavement', async () => {
    const { plots, houses, ground } = await grow({ ground: { hills: 12 } })
    expect(Math.max(...ground.heights)).toBeGreaterThan(8)
    expect(plots.length).toBeGreaterThan(0.9 * city.plots.length)
    expect(houses.some(({ height }) => height > 1)).toBe(true)
  })
})

describe('districts', () => {
  const changes: Scenery['changes'] = {
    '3rd-avenue': { from: 'deep.style.ts', options: { storeys: 4 } },
    'block-1-2': { seed: 9 },
    'block-1-1': { from: 'deep.style.ts' },
    'block-1-1-s1': { from: 'box.style.ts' },
    'block-3-3': 'none',
  }

  test('are whole ways and blocks, laid over each other, with plots of their own style', async () => {
    const grown = await grow({ changes })
    const styles = new Map(grown.houses.map(({ id, house }) => [id, (JSON.parse(house.name) as StylePlot).deep]))
    for (const { id, way, block, half } of grown.plots) {
      if (block === 'block-3-3') expect(styles.has(id)).toBe(false)
      else if (id === 'block-1-1-s1') expect(half[1]).toBe(11)
      else expect(styles.get(id)).toBe(way === '3rd-avenue' || block === 'block-1-1' ? 22 : 16)
    }
    const high = ({ house }: Grown['houses'][number]) => house.floors.length
    expect(grown.houses.filter(({ id }) => at(grown, id).way === '3rd-avenue').every((one) => high(one) >= 4)).toBe(
      true,
    )
    // What isn't in them stays as it is made.
    const other = await grow({ changes: { 'block-1-2': { seed: 9 } } })
    const texts = new Map(city.houses.map((one) => [one.id, JSON.stringify(one)]))
    expect(
      other.houses.every((one) => one.id.startsWith('block-1-2-') || JSON.stringify(one) === texts.get(one.id)),
    ).toBe(true)
  })

  test('with none are parks, with trees, a path and benches', async () => {
    const { outside, trees, houses, ...grown } = await grow({ changes: { 'block-3-3': 'none' } })
    const park = blockIn({ outside, trees, houses, ...grown }, 'block-3-3')
    expect(park.is).toBe('park')
    expect(houses.some(({ id }) => id.startsWith('block-3-3'))).toBe(false)
    expect(trees.filter((tree) => farFrom(park, tree.at) === 0).length).toBeGreaterThan(20)
    expect(outside!.gardens.find(({ id }) => id === 'block-3-3')?.path?.line.length).toBeGreaterThan(4)
    expect(outside!.things.filter(({ id }) => id.startsWith('block-3-3-bench-')).length).toBeGreaterThan(1)
    // Nobody planted one on the path, and a bench of another kind is still one in a park.
    const { path } = outside!.gardens.find(({ id }) => id === 'block-3-3')!
    expect(trees.every((tree) => nearestOn(path!.line, tree.at).far > path!.wide / 2)).toBe(true)
    const seat = await grow({ changes: { 'block-3-3': 'none', 'block-3-3-bench-1': { options: { width: 2 } } } })
    expect(blockIn(seat, 'block-3-3').is).toBe('park')
    // One plot in it that says something has a house again.
    const some = await grow({ changes: { 'block-3-3': 'none', 'block-3-3-s2': { seed: 2 } } })
    expect(some.houses.filter(({ id }) => id.startsWith('block-3-3')).map(({ id }) => id)).toEqual(['block-3-3-s2'])
    expect(blockIn(some, 'block-3-3').is).toBeUndefined()
  })

  test('are there in a village as well', async () => {
    const village: Scenery = { seed: 7, style: 'fachwerk', village: { houses: 24, ways: ['Mill Lane', 'High Street'] } }
    const { grown } = await growth({ ...village, changes: { 'mill-lane': { from: 'box.style.ts' } } })
    const isBox = ({ house }: Grown['houses'][number]) => house.name.startsWith('{')
    expect(grown!.houses.length).toBe(24)
    for (const one of grown!.houses) expect(isBox(one)).toBe(one.id.startsWith('mill-lane-'))
    const { grown: without } = await growth({ ...village, changes: { 'mill-lane': 'none' } })
    expect(without!.houses.some(({ id }) => id.startsWith('mill-lane-'))).toBe(false)
  })

  test('are told with what is wrong with them, where it is', () => {
    const own = (id: string, change: unknown) =>
      checkScenery({ style: 'fachwerk', city: {}, changes: { [id]: change } }).map(({ message, path }) => [
        message,
        path,
      ])
    expect(own('block-1-1', { from: 'timber', options: {} })).toEqual([])
    expect(own('block-1-1', { name: 'Home' })).toEqual([
      [
        'changes "block-1-1": name is for one house: write it at a plot; for all of them there are from, options, look, seed, garden, wishes',
        ['changes', 'block-1-1', 'name'],
      ],
    ])
    expect(own('block-9-1', { seed: 2 })).toEqual([
      ['changes "block-9-1": there is no such block; there are block-1-1 to block-3-3', ['changes', 'block-9-1']],
    ])
    expect(own('block-2-2', 'none')).toEqual([
      [expect.stringMatching(/this block is the square/), ['changes', 'block-2-2']],
    ])
    // Once, not for every house.
    expect(own('1st-avenue', { from: 'nothing' })).toEqual([
      [expect.stringMatching(/there is no style "nothing"; its houses stay of "fachwerk"/), expect.anything()],
    ])
  })

  test('stay in frozen houses, and in their insides', async () => {
    const scenery = file({
      style: 'fachwerk',
      city: { avenues: 2, streets: 3, houses: 3 },
      ground: { size: 240 },
      changes: { 'block-1-2': { seed: 5, wishes: { bedrooms: 3 } } },
    })
    const { grown } = await growth(scenery)
    expect(grown!.houses.every(({ id }) => id.startsWith('block-1-'))).toBe(true)
    const frozen = freezeScenery(scenery, grown!)
    const again = await growth(frozen)
    expect(again.grown!.houses.map(({ house }) => house)).toEqual(grown!.houses.map(({ house }) => house))
    const [first] = grown!.houses
    const { grown: inside } = await growInsides(scenery, grown!, { ids: [first!.id] } as never)
    const beds = (inside as Grown).houses[0]!.house.objects.filter(({ id }) => /bed$/.test(id))
    expect(beds.length).toBeGreaterThan(1)
  })
})

describe('what is around it', () => {
  const isOnRoad = ({ ways }: Grown, p: P2) => ways.some(({ line, wide }) => nearestOn(line, p).far < wide * 0.45)

  test('keeps to the pavements, the parks and the land around', () => {
    const { outside, trees } = city
    const lamps = outside!.things.filter(({ piece }) => piece === 'streetlamp')
    expect(lamps.length).toBeGreaterThan(20)
    for (const { at } of [...lamps, ...trees]) {
      expect(isOnRoad(city, at)).toBe(false)
      expect(crossings.some((one) => farFrom(one, at) === 0)).toBe(false)
      expect(city.houses.some((house) => farFrom(house, at) === 0)).toBe(false)
    }
    expect(outside!.things.some(({ id }) => id === 'fountain')).toBe(true)
    expect(outside!.fields).toEqual([])
  })

  test('is a river with a bridge for every way over it, and no house in the water', async () => {
    const grown = await grow({ water: { river: 'Hudson' } })
    const { bridges, waters } = grown.water!
    expect(waters[0]!.name).toBe('Hudson')
    expect(bridges.length).toBeGreaterThanOrEqual(3)
    for (const { way, half } of bridges) {
      const { wide } = grown.ways.find(({ id }) => id === way)!
      expect(2 * half[1]).toBeGreaterThan(wide)
      expect(grown.outside!.things.some(({ id }) => id === `${way}-bridge`)).toBe(true)
    }
    for (const plot of grown.plots) for (const corner of corners(plot)) expect(depthAt(grown, corner)).toBe(0)
  })

  test('is a sea at whose shore its ways end', async () => {
    const grown = await grow({ water: { sea: 'east' } })
    expect(grown.water!.jetties).toHaveLength(4)
    expect(grown.houses.length).toBeGreaterThan(50)
    const ended = grown.ways.filter(({ until }) => until)
    expect(ended.map(({ id }) => id)).toEqual(['1st-street', '2nd-street', '3rd-street', '4th-street'])
    for (const { line } of ended) expect(line.at(-1)![0]).toBeGreaterThan(grown.city!.bounds[2])
  })
})

describe('its streets', () => {
  const thingsOf = (grown: Grown, kind: string) =>
    grown.outside!.things.filter(({ id }) => new RegExp(`-${kind}-\\d+$`).test(id) && !id.startsWith('outskirts-'))
  const cars = thingsOf(city, 'car')

  test('have traffic lights at the corners, where nobody walks', () => {
    const lights = thingsOf(city, 'trafficlight')
    expect(lights).toHaveLength(4 * 4 * 4)
    const pole = ({ at, rotation, half }: (typeof lights)[number]) => onPlan({ at, rotation }, [half[0] - 0.2, 0])
    for (const light of lights) {
      expect(crossings.every((box) => farFrom(box, pole(light)) > 0.1)).toBe(true)
      expect(blocks.some(({ at, half }) => farFrom({ at, half, rotation: 0 }, pole(light)) === 0)).toBe(true)
      // It is seen by those who come, and is no lamp.
      expect(light.light).toBeUndefined()
    }
  })

  test('have small things on the pavements, clear of each other and of the houses', () => {
    for (const kind of ['hydrant', 'mailbox', 'busstop', 'newsstand']) {
      const all = thingsOf(city, kind)
      expect([kind, all.length > 0]).toEqual([kind, true])
      for (const thing of all) {
        for (const p of corners(thing))
          expect([thing.id, blocks.some(({ at, half }) => farFrom({ at, half, rotation: 0 }, p) === 0)]).toEqual([
            thing.id,
            true,
          ])
        expect(city.plots.every((plot) => !meet(plot, thing))).toBe(true)
        expect(crossings.every((box) => !meet(box, thing))).toBe(true)
      }
    }
  })

  test('have cars on the ways, not on a crossing or before a door', () => {
    expect(cars.length).toBeGreaterThan(50)
    for (const car of cars) {
      expect(crossings.every((box) => !meet(box, car))).toBe(true)
      expect(cars.every((other) => other === car || !meet(other, car))).toBe(true)
      const way = city.ways.find(({ id }) => car.id.startsWith(`${id}-car-`))!
      expect(corners(car).every((p) => nearestOn(way.line, p).far <= way.wide / 2)).toBe(true)
      expect(car.height).toBeCloseTo(standAt(city, car.at), 3)
    }
  })

  test('have as many of them as somebody wants', async () => {
    const few = await grow({ outside: { cars: 20 } })
    expect(few.outside!.things.filter(({ id }) => /-car-\d+$/.test(id))).toHaveLength(20)
    expect(thingsOf(few, 'car').length).toBeGreaterThan(12)
    // The same ones with the same ids, for `changes` to go on.
    const known = new Map(cars.map(({ id, at, rotation }) => [id, { at, rotation }]))
    for (const { id, at, rotation } of thingsOf(few, 'car')) expect({ at, rotation }).toEqual(known.get(id)!)
    const none = await grow({ outside: { cars: 0, signals: false, pavements: false } })
    expect(
      none.outside!.things.some(({ id }) => /-(car|trafficlight|hydrant|mailbox|busstop|newsstand)-/.test(id)),
    ).toBe(false)
    expect(thingsOf(none, 'lamp')).toEqual(thingsOf(city, 'lamp'))
    const { id } = cars[3]!
    const changed = await grow({ changes: { [id]: 'none', [cars[4]!.id]: { options: { kind: 'van' } } } })
    expect(thingsOf(changed, 'car').map((car) => car.id)).toEqual(cars.map((car) => car.id).filter((one) => one !== id))
    expect(messages({ style: 'fachwerk', city: {}, outside: { cars: 999 } })[0]).toContain(
      'cars must be a whole number',
    )
  })

  test('are only those of a city', async () => {
    const { grown } = await growth({
      ...file(),
      city: undefined,
      village: { houses: 6 },
      outside: { cars: 20, signals: true, pavements: true },
    })
    expect(
      grown!.outside!.things.some(({ id }) => /-(car|trafficlight|hydrant|mailbox|busstop|newsstand)-/.test(id)),
    ).toBe(false)
  })
})

test.each(['downtown', 'brownstone', 'warehouse'])(
  '%s fills a whole city, and nothing of it needs a mesh of its own',
  async (style) => {
    const { grown, problems, style: wrong } = await growScenery({ seed: 2, style, city: {} }, { timeout: 60_000 })
    expect([problems, wrong]).toEqual([[], []])
    expect(grown!.houses).toHaveLength(grown!.plots.length)
    const { group } = buildScenery(grown!, new MaterialLibrary())
    let meshes = 0
    let triangles = 0
    group.traverse((one) => {
      if (!(one instanceof THREE.Mesh)) return
      meshes++
      triangles += (one.geometry.index ?? one.geometry.getAttribute('position')).count / 3
    })
    expect(meshes).toBeLessThan(140)
    expect(triangles).toBeLessThan(1_000_000)
  },
)

describe('on the ground', () => {
  test('one stands on ways below their pavements, and on the square', () => {
    const [x, y] = at(city, 'block-2-1-s1').at
    const [avenue, street] = [city.ways[1]!, city.ways[4]!]
    expect(standAt(city, [0, 0])).toBeCloseTo(0.1, 5)
    expect(standAt(city, [avenue.line[0]![0], y])).toBeCloseTo(-0.08, 5)
    const kerb = street.line[0]![1] + 0.48 * street.wide
    expect(standAt(city, [x, kerb + 1])).toBeCloseTo(0.06, 5)
    // Far out it lies on the ground.
    expect(standAt(city, [avenue.line[0]![0], city.ground.size / 2 - 1])).toBeCloseTo(0.06, 5)
    expect(heightAt(city, [0, 0])).toBe(0)
  })

  test('is drawn as one stands on it', () => {
    const { group, dispose } = buildScenery({ ...city, houses: [], trees: [], outside: undefined } as Grown, new MaterialLibrary()) // prettier-ignore
    group.updateMatrixWorld(true)
    const under = ([x, y]: P2) =>
      new THREE.Raycaster(new THREE.Vector3(x, 50, -y), new THREE.Vector3(0, -1, 0)).intersectObject(group)[0]!.point.y
    const lane = city.ways[1]!.line[0]![0] + 1.5
    const spots: P2[] = [
      [1.3, 2.1],
      [lane, -3.3],
      [lane, city.ways[5]!.line[0]![1] + 0.7],
      ...crossings.slice(0, 6).map(({ at }): P2 => [at[0] + 0.4, at[1] + 0.3]),
      ...city.plots.slice(0, 6).map(({ at }) => at),
    ]
    // Lines lie a little higher.
    for (const spot of spots) expect(Math.abs(under(spot) - standAt(city, spot))).toBeLessThan(0.04)
    dispose()
  })
})

test('it is told in few lines', async () => {
  const text = describeScenery(await grow({ changes: { 'block-3-3': 'none' } }))
  expect(text).toContain('Square, block-2-2,')
  expect(text).toContain('Avenues from south to north, from the west: Park Avenue (park-avenue) at -')
  expect(text).toContain('Parks: block-3-3,')
  expect(text).toMatch(/Houses in blocks: block-1-1-s1 to s\d, e1 to e2, n1 to n\d, w1 to w2 around \[-/)
  expect(text.split('\n').length).toBeLessThan(16)
})
