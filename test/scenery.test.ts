import { Glob } from 'bun'
import { describe, expect, test } from 'bun:test'
import { checkHouse, type House, type P2 } from '../src/index.js'
import {
  checkScenery,
  describeScenery,
  growScenery,
  type Grown,
  heightAt,
  houseOf,
  plotAt,
  type Scenery,
  STYLES,
} from '../src/scenery/index.js'
import { corners, farFrom, meet } from '../src/scenery/box.js'
import { chance } from '../src/scenery/dice.js'
import { FACHWERK } from '../src/scenery/fachwerk/index.js'
import { nearestOn } from '../src/scenery/ground.js'
import { layoutOf } from '../src/scenery/layout.js'
import { valuesOf } from '../src/sandbox/options.js'
import { grow as growRules, type Rule, type Thing } from '../src/scenery/rules.js'
import type { Box } from '../src/scenery/schema.js'

const VILLAGE: Scenery = {
  seed: 7,
  style: 'fachwerk',
  ground: { hills: 4 },
  village: { houses: 40, ways: ['Mühlgasse', 'Kirchweg'] },
  trees: 120,
}
/** What grows from a scenery that is all right. */
const grow = async (scenery: Scenery): Promise<Grown> => {
  const { grown, problems, style } = await growScenery(scenery)
  if (!grown) throw new Error(problems.map(({ message }) => message).join('\n'))
  expect(style).toEqual([])
  return grown
}
const village = await grow(VILLAGE)
const small = (more: Partial<Scenery> = {}): Scenery => ({
  style: 'fachwerk',
  ground: { size: 160 },
  village: { houses: 12 },
  trees: 20,
  ...more,
})
const WHICH = `style must be ${STYLES.slice(0, -1)
  .map((name) => `"${name}"`)
  .join(', ')} or "${STYLES.at(-1)}"`
const messages = (value: unknown) => checkScenery(value).map(({ message }) => message)
const places = ({ houses }: Grown) => new Map(houses.map((house) => [house.id, JSON.stringify(house)]))

describe('the same file', () => {
  test('is the same place', async () => {
    expect(await grow(structuredClone(VILLAGE))).toEqual(village)
  })

  test('with one more house has the others where they were, and the same ground', async () => {
    const more = await grow({ ...VILLAGE, village: { ...VILLAGE.village, houses: 41 } })
    expect(more.houses.slice(0, 40)).toEqual(village.houses)
    expect(more.houses).toHaveLength(41)
    expect(more.ground).toEqual(village.ground)
    // At most the trees in its garden have gone.
    const stayed = village.trees.filter((tree) =>
      more.trees.some(({ at }) => at[0] === tree.at[0] && at[1] === tree.at[1]),
    )
    expect(stayed.length).toBeGreaterThan(110)
  })

  test('with another seed for one plot has another house there, and nothing else is new', async () => {
    const other = await grow({ ...VILLAGE, changes: { 'muehlgasse-l3': { seed: 2 } } })
    const before = places(village)
    const changed = [...places(other)].filter(([id, text]) => before.get(id) !== text).map(([id]) => id)
    expect(changed).toEqual(['muehlgasse-l3'])
    expect({ ...other, houses: [], outside: undefined }).toEqual({ ...village, houses: [], outside: undefined })
    // Its garden is another one, up to the borders it has in common with its neighbours.
    expect(other.outside!.things).toEqual(village.outside!.things)
    expect(other.outside!.fields).toEqual(village.outside!.fields)
    const gardens = (of: Grown) => new Map(of.outside!.gardens.map((garden) => [garden.id, JSON.stringify(garden)]))
    const old = gardens(village)
    const others = [...gardens(other)].filter(([id, text]) => old.get(id) !== text).map(([id]) => id)
    expect(others.filter((id) => !['muehlgasse-l2', 'muehlgasse-l3', 'muehlgasse-l4'].includes(id))).toEqual([])
  })

  test('with none on a plot has one more house at the end', async () => {
    const other = await grow({ ...VILLAGE, changes: { 'square-2': 'none' } })
    const ids = other.houses.map(({ id }) => id)
    expect(ids).toHaveLength(40)
    expect(ids).toEqual([...village.houses.map(({ id }) => id).filter((id) => id !== 'square-2'), ids.at(-1)!])
  })

  test('with one more way keeps every plot the new one is not on', async () => {
    const ways = ['Mühlgasse', 'Kirchweg', 'Lange Gasse']
    const other = await grow({ ...VILLAGE, village: { houses: 40, ways } })
    expect(other.ways.slice(0, 2)).toEqual(village.ways)
    const old = new Map(village.plots.map((plot) => [plot.id, plot]))
    const kept = other.plots.filter(({ id }) => old.has(id))
    expect(kept.map((plot) => ({ ...plot }))).toEqual(kept.map(({ id }) => old.get(id)!))
    expect(village.plots.length - kept.length).toBeLessThan(6)
  })
})

test('nothing is reckoned with powers and lengths in which engines differ', async () => {
  // In a style `Math` is steady (`src/sandbox/generator.ts`), only `**` is as the engine has it.
  const broken = /\*\*(?!\s*\d+(?![\d.]))/
  for (const [folder, wrong] of [
    ['src/scenery', new RegExp(`Math\\.(hypot|pow|cbrt)\\b|${broken.source}`)],
    ['styles', broken],
  ] as const)
    for (const name of new Glob('**/*.ts').scanSync(folder)) {
      // Those are written from styles/.
      if (name.startsWith('styles/')) continue
      const code = (await Bun.file(`${folder}/${name}`).text()).replaceAll(/\/\*[^]*?\*\/|\/\/.*/g, '')
      expect([name, wrong.exec(code)?.[0]]).toEqual([name, undefined])
    }
})

test('another seed is another place', async () => {
  const other = await grow({ ...VILLAGE, seed: 8 })
  expect(other.ways[0]!.line).not.toEqual(village.ways[0]!.line)
  expect(other.houses[3]!.house).not.toEqual(village.houses[3]!.house)
})

describe('a house', () => {
  // All of a village, and single ones with other room around them.
  const level = { front: 0, right: 0, back: 0, left: 0 }
  const edges = { front: 'street', right: 'open', back: 'open', left: 'open' } as const
  const room = (i: number): P2 => [8.5 + 4.2 * chance('test', i), 12.8]
  test.each([0, 1, 2, 3])('has nothing wrong with it, whatever its seed (%d)', (part) => {
    for (let i = part * 10; i < part * 10 + 10; i++) {
      const free = { left: 20 * chance('left', i), right: 3, back: 20 }
      const at = i % 5 ? 'way' : 'square'
      const house = FACHWERK.house(
        {
          id: `x-${i}`,
          at,
          number: 1 + (i % 7),
          wide: room(i)[0],
          deep: room(i)[1],
          edges,
          slope: level,
          free,
          central: 1,
        },
        `seed ${i}`,
        valuesOf(FACHWERK.options),
      )
      expect({ i, problems: checkHouse(house) }).toEqual({ i, problems: [] })
    }
  })

  test('has a door to the street, windows, and the timber in front of its walls', () => {
    for (const { house } of village.houses) {
      const openings = house.floors.flatMap(({ walls }) => walls.flatMap((wall) => wall.openings))
      const front = house.floors[0]!.walls.find(({ id }) => id === 'ground-street')!
      expect(front.openings.some(({ type }) => type === 'door' || type === 'garage')).toBe(true)
      expect(openings.some(({ type }) => type === 'window')).toBe(true)
      if (house.name !== 'Barn') expect(house.objects.length).toBeGreaterThan(3)
    }
  })

  test('is not like the others', () => {
    expect(new Set(village.houses.map(({ house }) => house.name)).size).toBe(4)
    const looks = ({ floors, roofs }: House) => [floors[0]!.walls[0]!.surface, roofs[0]!.surface, floors.length].join()
    expect(new Set(village.houses.map(({ house }) => looks(house))).size).toBeGreaterThan(9)
  })

  test('comes out as a copy', () => {
    const house = houseOf(village, 'square-1')!
    expect(house.name).toBe('Inn')
    house.name = 'Mine'
    expect(houseOf(village, 'square-1')!.name).toBe('Inn')
    expect(houseOf(village, 'nowhere')).toBeUndefined()
  })
})

describe('no house is in the way', () => {
  test.each([1, 2, 3, 4, 5, 6])('of another one or of a way (seed %d)', async (seed) => {
    const ways = ['A', 'B', 'C', 'D', 'E'].slice(0, 1 + (seed % 5))
    const {
      plots,
      ways: lines,
      houses,
    } = await grow({ ...small({ seed }), ground: { hills: seed }, village: { houses: 20, ways } })
    for (const [i, a] of plots.entries()) {
      for (const b of plots.slice(i + 1)) expect([a.id, b.id, meet(a, b)]).toEqual([a.id, b.id, false])
      for (const { id, line, wide } of lines) {
        // Every half metre of the way, from the square on.
        for (let k = 1; k < line.length; k++) {
          const [p, q] = [line[k - 1]!, line[k]!]
          for (let t = 0; t < 1; t += 0.125) {
            const far = farFrom(a, [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
            if (far <= wide / 2) expect([a.id, id, far]).toEqual([a.id, id, Infinity])
          }
        }
      }
    }
    // And each stays on its own plot.
    for (const house of houses) {
      const plot = plots.find(({ id }) => id === house.id)!
      for (const corner of corners(house)) expect(farFrom(plot, corner)).toBeLessThan(0.02)
    }
  })

  test('and at the square no two roofs touch', () => {
    // Their overhang is 0.45 m. Of these seeds 16 once had two in each other.
    const wider = ({ at, rotation, half }: Box): Box => ({ at, rotation, half: [half[0] + 0.45, half[1] + 0.45] })
    for (let seed = 0; seed < 40; seed++) {
      const { plots } = layoutOf({ ...small({ seed }), village: { houses: 0, ways: ['A'] } }, FACHWERK.room)
      const square = plots.filter(({ way }) => !way)
      for (const [i, a] of square.entries())
        for (const b of square.slice(i + 1))
          expect([seed, a.id, b.id, meet(wider(a), wider(b))]).toEqual([seed, a.id, b.id, false])
    }
  })

  test('and trees stand beside all of it', () => {
    for (const { at, kind, way } of village.trees) {
      // Those of an avenue: test/scenery-outside.test.ts.
      if (kind === 'linden' || way) continue
      expect(Math.min(...village.houses.map((house) => farFrom(house, at)))).toBeGreaterThan(1.5)
      expect(Math.min(...village.ways.map(({ line, wide }) => nearestOn(line, at).far - wide / 2))).toBeGreaterThan(2)
    }
    // Some of the 120 made room for what is around the houses.
    const count = village.trees.filter(({ way }) => !way).length
    expect(count).toBeGreaterThan(110)
    expect(count).toBeLessThanOrEqual(120)
  })
})

describe('the ground', () => {
  test('is level under every plot and the square, and as high as it is said to be', async () => {
    const steep = await grow({ ...VILLAGE, ground: { hills: 14 }, village: { ...VILLAGE.village, houses: 20 } })
    const off = (place: Grown) =>
      Math.max(...place.plots.flatMap((plot) => corners(plot).map((p) => Math.abs(heightAt(place, p) - plot.height))))
    expect(off(village)).toBeLessThan(0.3)
    // Walls reach 0.7 m into the ground.
    expect(off(steep)).toBeLessThan(0.6)
    expect(heightAt(steep, [0, 0])).toBe(0)
    expect(heightAt(steep, [12, -9])).toBe(0)
    expect(Math.max(...steep.ground.heights)).toBeCloseTo(14, 0)
  })

  test('is flat without hills', async () => {
    expect(new Set((await grow(small())).ground.heights)).toEqual(new Set([0]))
  })
})

test('a click finds the plot', () => {
  const { id, at } = village.houses[20]!
  expect(plotAt(village, at)?.id).toBe(id)
  expect(plotAt(village, [0, 0])).toBeUndefined()
})

describe('what is wrong', () => {
  test('nothing, with little said', () => {
    expect(messages({ style: 'fachwerk', village: { houses: 3 } })).toEqual([])
    expect(messages({ ...VILLAGE, version: 0 })).toEqual([])
  })

  test('says the field and what to write', () => {
    expect(messages('village')).toEqual(['a scenery has fields: style, village, city or layout, and more'])
    expect(messages({ style: 'bricks', seed: 1.5, village: { houses: '40' }, trees: 900, version: 1 })).toEqual([
      'version must be 0, or leave it out: sceneries are still a trial, got 1',
      'seed must be a whole number like 7; another one is another place, got 1.5',
      WHICH + ', got "bricks"',
      'trees must be a whole number from 0 to 400, got 900',
      'village: houses must be a whole number from 0 to 100, got "40"',
    ])
    expect(messages({})).toEqual([
      WHICH + ', got nothing',
      'choose one of village, city and layout, for example layout: old-town',
    ])
    expect(messages(small({ ground: { hills: 50, size: 20 } }))).toEqual([
      'ground: size must be a number from 100 to 400 (metres a side), got 20',
      'ground: hills must be a number from 0 to 30 (metres), got 50',
    ])
  })

  test('names a field that is written wrong, and one that is not there yet', () => {
    expect(messages({ ...small(), tree: 4 })).toEqual(['no field is called "tree"; did you mean "trees"?'])
    expect(messages({ ...small(), ground: { river: { wide: 7 } }, keep: [] })).toEqual([
      'no field is called "keep": a house made by hand is in changes, by the id of its plot: changes: { square-1: { house: … } }',
      'ground: no field is called "river": beside style and village write water: { river: true }',
    ])
  })

  test('ways need ids of their own', async () => {
    const ways = (...names: string[]) => messages(small({ village: { houses: 5, ways: names } }))
    expect(ways('Mühlgasse', 'Muehlgasse')).toEqual([
      'village: the ways "Mühlgasse" and "Muehlgasse" get the same id "muehlgasse": give one of them another name',
    ])
    expect(ways('Square')).toEqual([
      'village: the way "Square" gets the id "square", which is the square\'s: another name',
    ])
    expect(ways('…')).toEqual(['village: the way "…" gets no id: give it a name with letters'])
    expect(
      (await grow(small({ village: { houses: 0, ways: ['Große Straße', 'Øvre vei'] } }))).ways.map(({ id }) => id),
    ).toEqual(['grosse-strasse', 'oevre-vei'])
    const [first] = checkScenery(small({ village: { houses: 5, ways: ['A', 'a'] } }))
    expect(first!.path).toEqual(['village', 'ways', 1])
  })

  test('changes are what is different on a plot, or none; one that is not there is a warning', () => {
    const changes = (value: unknown) => checkScenery({ ...VILLAGE, changes: value })
    const said = (value: unknown) => changes(value).map(({ message }) => message)
    expect(said({ 'square-1': null })).toEqual([
      'changes "square-1": must be none, or what is different such as { seed: 2 }, got null',
    ])
    expect(said({ 'square-1': { sed: 2 }, 'square-2': { seed: 'a' } })).toEqual([
      'changes "square-1": no field is called "sed"; did you mean "seed"?',
      'changes "square-2": seed must be a whole number like 7; another one is another place, got "a"',
    ])
    expect(said({ 'square-1': { options: { pitch: [] } } })).toEqual([
      'changes "square-1", options: pitch must be a number, a text, true or false, got []',
    ])
    expect(messages({ ...VILLAGE, plots: {} })).toEqual([
      '"plots" is called "changes" now, and "empty" is "none": changes: { square-2: none, mill-lane-l3: { seed: 2 } }',
    ])
    const [warning] = changes({ 'muehlgase-l3': { seed: 2 } })
    expect(warning!.severity).toBe('warning')
    expect(warning!.path).toEqual(['changes', 'muehlgase-l3'])
    expect(warning!.message).toContain('there is no such plot in this place; there is muehlgasse-l3')
    const last = village.plots.at(-1)!.id
    expect(said({ [last]: { seed: 2 } })).toEqual([
      `changes "${last}": no house gets there, the 40 houses end before it`,
    ])
  })

  test('what no file can hold', () => {
    const needsNames =
      'village: ways must be a list of 1 to 5 names with up to 60 letters, like [Mill Lane, Church Way], got [null,null]'
    expect(messages({ style: 'fachwerk', village: { houses: 0, ways: Array(2) } })).toEqual([needsNames])
    const round: Record<string, unknown> = { village: { houses: 5n } }
    round.style = round
    expect(messages(round)).toEqual([
      WHICH + ', got something no file can hold',
      'village: houses must be a whole number from 0 to 100, got something no file can hold',
    ])
  })

  test('more changes than there can be plots', () => {
    const changes = Object.fromEntries(Array.from({ length: 3800 }, (_, i) => [`p${i}`, 'none']))
    const [error, ...more] = checkScenery({ ...VILLAGE, changes })
    expect(more).toEqual([])
    expect(error!).toEqual({
      message: 'changes can say something about 300 plots at most; got 3800',
      severity: 'error',
      path: ['changes'],
      field: 'changes',
    })
  })

  test('and only the first wrong ids are compared with all there are, which takes a while', () => {
    const changes = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`mulgasse-l${i}`, 'none']))
    const all = messages({ ...VILLAGE, changes })
    expect(all).toHaveLength(30)
    expect(all.filter((message) => message.includes('; there is muehlgasse-'))).toHaveLength(10)
    const long = { style: 'fachwerk', village: { houses: 1, ways: ['x'.repeat(61)] } }
    expect(messages(long)[0]).toContain('names with up to 60 letters')
  })

  test('more houses than there is room for', async () => {
    const crowded = { ...small(), village: { houses: 90 } }
    const [error] = checkScenery(crowded)
    expect(error!.severity).toBe('error')
    expect(error!.path).toEqual(['village', 'houses'])
    expect(error!.message).toMatch(
      /^village: houses is 90, but 3 ways have room for \d+: fewer houses, another way or a larger ground.size than 160$/,
    )
    expect(await growScenery(crowded)).toEqual({ problems: [error!], style: [] })
  })
})

test('a description names ways and plots in a few lines', async () => {
  const text = describeScenery(village)
  expect(text.split('\n').length).toBeLessThan(26)
  expect(text).toContain('Mühlgasse (muehlgasse) leads ')
  expect(text).toContain('muehlgasse-l1 to muehlgasse-l')
  expect(text).toContain('The only inn is square-1 at [')
  const next = /One more house would stand on (.+)\./.exec(text)![1]
  const more = await grow({ ...VILLAGE, village: { ...VILLAGE.village, houses: 41 } })
  expect(more.houses.at(-1)!.id).toBe(next!)
  // One that is to have none doesn't get it.
  const changes = { [next!]: 'none' } as const
  const other = await grow({ ...VILLAGE, changes })
  const [, after] = /One more house would stand on (.+)\./.exec(describeScenery(other))!
  const grownOn = await grow({ ...VILLAGE, changes, village: { ...VILLAGE.village, houses: 41 } })
  expect(grownOn.houses.at(-1)!.id).toBe(after!)
  expect(describeScenery(await grow(small({ village: { houses: 0 }, trees: 0 })))).toContain('no houses')
})

describe('the rule core', () => {
  const bay = (id: string, facts: Thing['facts'] = {}): Thing & { has?: string } => ({
    id,
    kind: 'bay',
    facts,
    takes(this: { has?: string }) {
      return !this.has
    },
    apply(deed) {
      if ('put' in deed) this.has = deed.put
      else Object.assign(facts, deed.set)
    },
  })

  test('begins at the top after every change, and has each thing once', () => {
    const things = [bay('a', { end: true }), bay('b'), bay('c')]
    const log: string[] = []
    for (const thing of things) {
      const { apply } = thing
      thing.apply = (deed) => (log.push(`${thing.id} ${JSON.stringify(deed)}`), apply.call(thing, deed))
    }
    const rules: Rule[] = [
      { id: 'late', find: 'bay', where: { lit: true, end: true }, do: { put: 'door' } },
      { id: 'light', find: 'bay', do: { set: { lit: true } } },
      { id: 'rest', find: 'bay', do: { put: 'window' } },
    ]
    growRules(rules, things, 'x')
    expect(things.map(({ has }) => has)).toEqual(['door', 'window', 'window'])
    expect(log).toHaveLength(6)
    expect(log.indexOf('a {"put":"door"}')).toBe(log.indexOf('a {"set":{"lit":true}}') + 1)
  })

  test('one more rule elsewhere changes nothing for the others', () => {
    const run = (rules: Rule[]) => {
      const things = Array.from({ length: 30 }, (_, i) => bay(`b${i}`, { odd: i % 2 === 1 }))
      growRules(rules, things, 'seed')
      return things.map(({ has }) => has)
    }
    const windows: Rule = { id: 'windows', find: 'bay', where: { odd: true }, chance: 0.5, do: { put: 'window' } }
    const alone = run([windows])
    const both = run([{ id: 'doors', find: 'bay', where: { odd: false }, chance: 0.5, do: { put: 'door' } }, windows])
    expect(both.filter((_, i) => i % 2)).toEqual(alone.filter((_, i) => i % 2))
    expect(alone.filter(Boolean).length).toBeGreaterThan(2)
    expect(alone.filter(Boolean).length).toBeLessThan(13)
  })
})
