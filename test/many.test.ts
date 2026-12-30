import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  bench,
  bestOfMany,
  type Candidate,
  checkHouse,
  emptySpot,
  fillProps,
  freeFloor,
  type House,
  type Many,
  objectSize,
  type Opening,
  type P2,
} from '../src/index'
import { bestOfMany as forPrograms } from '../src/program'

/** Something that is no house: a seed and options make a few numbers. */
interface Thing {
  size: number
  light: number
}
type Options = { wide?: boolean }
const thing = (seed: number | string, { wide }: Options = {}): Thing => ({
  size: (Number(seed) * 7) % 10,
  light: (Number(seed) * 3) % 5,
  ...(wide && { size: 20 + Number(seed) }),
})
const measure = { size: ({ size }: Thing) => size, light: ({ light }: Thing) => light }
/** Seeds 1 to 8 have the sizes 7, 4, 1, 8, 5, 2, 9, 6 and the lights 3, 1, 4, 2, 0, 3, 1, 4. */
const eight = { make: thing, seeds: 8, measure } satisfies Partial<Many<Thing, Options>>
const seedsOf = ({ chosen }: { chosen: { choice: { seed: number | string } }[] }) =>
  chosen.map(({ choice }) => choice.seed)

describe('make, drop, measure', () => {
  test('each seed with each of the options, seed by seed', async () => {
    const made: [number | string, Options][] = []
    const { tried, chosen } = await bestOfMany({
      make: (seed, options: Options) => (made.push([seed, options]), thing(seed, options)),
      seeds: [5, 2],
      options: [{}, { wide: true }],
      measure,
      choose: { best: 1, by: 'size' },
    })
    expect(made).toEqual([[5, {}], [5, { wide: true }], [2, {}], [2, { wide: true }]]) // prettier-ignore
    expect(tried).toBe(4)
    expect(chosen[0]!.choice).toMatchObject({ seed: 5, options: { wide: true }, measures: { size: 25 } })
  })

  test('what fails to make, what a check drops and what has no number is told with its reason, and the rest goes on', async () => {
    const { chosen, dropped, tried } = await bestOfMany({
      ...eight,
      make: (seed) => {
        if (seed === 2) throw new Error('the roof fell in')
        return thing(seed)
      },
      drop: {
        'too small': ({ size }) => size < 2,
        dark: ({ light }) => (light ? undefined : 'no light at all'),
        broken: (_, { seed }) => {
          if (seed === 4) throw new Error('the check broke')
        },
      },
      measure: {
        ...measure,
        odd: (_, { seed }) => (seed === 7 ? Number.NaN : 1),
        rare: (_, { seed }) => {
          if (seed === 8) throw new Error('nothing to count')
          return 1
        },
      },
      choose: { best: 8, by: 'size' },
    })
    expect(tried).toBe(8)
    expect(dropped).toEqual([
      { seed: 2, options: {}, at: 'make', reason: 'the roof fell in' },
      { seed: 3, options: {}, at: 'drop', by: 'too small', reason: 'too small' },
      { seed: 4, options: {}, at: 'drop', by: 'broken', reason: 'the check broke' },
      { seed: 5, options: {}, at: 'drop', by: 'dark', reason: 'no light at all' },
      { seed: 7, options: {}, at: 'measure', by: 'odd', reason: 'measure "odd" gave NaN: a number is needed' },
      { seed: 8, options: {}, at: 'measure', by: 'rare', reason: 'nothing to count' },
    ])
    expect(seedsOf({ chosen })).toEqual([1, 6])
  })

  test('nothing left is no error: nothing is chosen', async () => {
    const { chosen, dropped } = await bestOfMany({ ...eight, drop: { all: () => true }, choose: { differ: 3 } })
    expect(chosen).toEqual([])
    expect(dropped).toHaveLength(8)
  })
})

describe('choose', () => {
  test('the best so many, by the most or the least of something; equal ones go to the earlier seed', async () => {
    const most = await bestOfMany({ ...eight, choose: { best: 3, by: 'light' } })
    expect(seedsOf(most)).toEqual([3, 8, 1])
    expect(most.chosen.map(({ choice }) => choice.why)).toEqual([
      [{ by: 'light', place: 1, of: 8 }],
      [{ by: 'light', place: 2, of: 8 }],
      [{ by: 'light', place: 3, of: 8 }],
    ])
    const least = await bestOfMany({ ...eight, choose: { best: 2, by: { least: 'size' } } })
    expect(seedsOf(least)).toEqual([3, 6])
    expect(least.chosen[0]!.choice.why).toEqual([{ by: 'size', least: true, place: 1, of: 8 }])
    expect(seedsOf(await bestOfMany({ ...eight, choose: { best: 99, by: { most: 'size' } } }))).toHaveLength(8)
  })

  test('each best at something: one that is best at two things is there once and says both', async () => {
    const { chosen } = await bestOfMany({ ...eight, choose: { each: ['size', 'light', { least: 'size' }] } })
    expect(seedsOf({ chosen })).toEqual([7, 3])
    expect(chosen[1]!.choice.why).toEqual([
      { by: 'light', place: 1, of: 8 },
      { by: 'size', least: true, place: 1, of: 8 },
    ])
  })

  test('so many that differ most, by the measures from the least to the most of each', async () => {
    const { chosen } = await bestOfMany({ ...eight, choose: { differ: 3 } })
    // Size 1 with light 4 against size 9 with light 1, then the one farthest from both: seed 5 is as far, and later.
    expect(seedsOf({ chosen })).toEqual([3, 7, 1])
    expect(chosen.map(({ choice }) => choice.why)).toEqual([
      [{ differs: 0.5, of: 8 }],
      [{ differs: 0.375, of: 8 }],
      [{ differs: 0.375, of: 8 }],
    ])
    // A measure that is the same for all tells nothing apart, and nothing is divided by it.
    const flat = await bestOfMany({ ...eight, measure: { one: () => 1 }, choose: { differ: 2 } })
    expect(seedsOf(flat)).toEqual([1, 2])
    expect(seedsOf(await bestOfMany({ ...eight, choose: { differ: 1 } }))).toEqual([1])
  })

  test('or by a distance of the caller', async () => {
    const distance = (a: Candidate<Thing, Options>, b: Candidate<Thing, Options>) => Math.abs(a.made.size - b.made.size)
    const { chosen } = await bestOfMany({ ...eight, measure: {}, choose: { differ: 3, distance } })
    // Sizes 1 and 9, then 5 between them.
    expect(seedsOf({ chosen })).toEqual([3, 7, 5])
    expect(chosen.map(({ choice }) => choice.why)).toEqual(Array(3).fill([{ differs: 4, of: 8 }]))
    await expect(bestOfMany({ ...eight, choose: { differ: 2, distance: () => Number.NaN } })).rejects.toThrow(
      'distance gave NaN for seeds 1 and 2: a number from 0 is needed',
    )
  })

  test('the choice is plain data to write down: made from it again, it is the same, and nobody is asked', async () => {
    const { chosen } = await bestOfMany({
      ...eight,
      options: [{}, { wide: true }],
      shortlist: 4,
      judge: { nice: { rate: ({ made }) => made.light } },
      choose: { best: 1, by: 'nice' },
    })
    const [{ choice, made }] = chosen as [(typeof chosen)[0]]
    expect(JSON.parse(JSON.stringify(choice))).toEqual(choice)
    expect(choice).toEqual({
      seed: 1,
      options: {},
      measures: { size: 7, light: 3 },
      judged: { nice: 3 },
      why: [{ by: 'nice', place: 1, of: 4 }],
    })
    expect(thing(choice.seed, choice.options)).toEqual(made)
  })

  test('the same candidates, measures and answers give the same choice', async () => {
    const wish = {
      ...eight,
      shortlist: { differ: 5 },
      judge: { nice: { prefer: (a, b) => (a.made.light + a.made.size >= b.made.light + b.made.size ? 'a' : 'b') } },
      choose: { each: ['nice', 'light', { least: 'size' }] },
    } satisfies Many<Thing, Options>
    expect(await bestOfMany(wish)).toEqual(await bestOfMany(wish))
  })
})

describe('judge', () => {
  test('only the short list is asked, and what is chosen is of it', async () => {
    const asked: (number | string)[] = []
    const {
      chosen,
      questions,
      asked: count,
    } = await bestOfMany({
      ...eight,
      shortlist: { best: 3, by: 'size' },
      judge: { calm: { rate: ({ seed, made }) => (asked.push(seed), 10 - made.size) } },
      choose: { best: 2, by: 'calm' },
    })
    expect(asked).toEqual([1, 4, 7])
    expect([count, questions]).toEqual([3, 3])
    expect(seedsOf({ chosen })).toEqual([1, 4])
    expect(chosen[0]!.choice).toMatchObject({ judged: { calm: 3 }, why: [{ by: 'calm', place: 1, of: 3 }] })
  })

  test('A or B is asked both ways round, and a win is the share of comparisons won', async () => {
    const pairs: string[] = []
    const { chosen, disagreed, questions } = await bestOfMany({
      ...eight,
      shortlist: 3,
      judge: {
        larger: { prefer: (a, b) => (pairs.push(`${a.seed}${b.seed}`), a.made.size > b.made.size ? 'a' : 'b') },
      },
      choose: { best: 3, by: 'larger' },
    })
    expect(pairs).toEqual(['12', '21', '13', '31', '23', '32'])
    expect(questions).toBe(6)
    expect(disagreed).toEqual([])
    expect(chosen.map(({ choice }) => [choice.seed, choice.judged!.larger])).toEqual([[1, 1], [2, 0.5], [3, 0]]) // prettier-ignore
  })

  test('a judge that prefers what it sees first decides nothing, and the result says where', async () => {
    const { chosen, disagreed } = await bestOfMany({
      ...eight,
      shortlist: 3,
      // Sure of seed 3, whichever side it is on; the first one otherwise.
      judge: { first: { prefer: (a, b) => (a.seed === 3 ? 'a' : b.seed === 3 ? 'b' : 'a') } },
      choose: { best: 3, by: 'first' },
    })
    expect(disagreed).toEqual([{ judge: 'first', a: { seed: 1, options: {} }, b: { seed: 2, options: {} } }])
    expect(chosen.map(({ choice }) => [choice.seed, choice.judged!.first])).toEqual([[3, 1], [1, 0.25], [2, 0.25]]) // prettier-ignore
  })

  test('an answer may say how sure it is of a', async () => {
    const { chosen, disagreed } = await bestOfMany({
      ...eight,
      shortlist: 2,
      // 0.9 for seed 1 when it is shown first, 0.6 for it when it is second: 0.75 of the comparison.
      judge: { sure: { prefer: (a) => (a.seed === 1 ? 0.9 : 0.4) } },
      choose: { best: 1, by: 'sure' },
    })
    expect(disagreed).toEqual([])
    expect(chosen[0]!.choice).toMatchObject({ seed: 1, judged: { sure: 0.75 } })
    // 0.6 for the first both times: no more for one than for the other.
    const biased = await bestOfMany({
      ...eight,
      shortlist: 2,
      judge: { sure: { prefer: () => 0.6 } },
      choose: { best: 2, by: 'sure' },
    })
    expect(biased.disagreed).toHaveLength(1)
    expect(biased.chosen.map(({ choice }) => choice.judged!.sure)).toEqual([0.5, 0.5])
  })

  test('judges may take their time, and what one rejects with comes out', async () => {
    const slow = await bestOfMany({
      ...eight,
      make: async (seed) => thing(seed),
      measure: { size: async ({ size }) => size },
      drop: { small: async ({ size }) => size < 5 },
      shortlist: 3,
      judge: { calm: { rate: async ({ made }) => -made.size }, larger: { prefer: async () => 'b' as const } },
      choose: { best: 1, by: 'calm' },
    })
    expect(seedsOf(slow)).toEqual([5])
    const failing = { rate: () => Promise.reject(new Error('no network')) }
    await expect(
      bestOfMany({ ...eight, shortlist: 2, judge: { x: failing }, choose: { best: 1, by: 'x' } }),
    ).rejects.toThrow('no network')
    for (const [judge, message] of [
      [{ rate: () => Number.NaN }, 'judge "x" gave NaN for seed 1: a number is needed'],
      [{ prefer: () => 'left' }, 'judge "x": "left" is no answer: give "a", "b" or how sure it is of a, from 0 to 1'],
      [{ prefer: () => 1.5 }, 'judge "x": 1.5 is no answer'],
    ] as const)
      await expect(
        bestOfMany({ ...eight, shortlist: 2, judge: { x: judge as never }, choose: { best: 1, by: 'x' } }),
      ).rejects.toThrow(message)
  })
})

describe('a signal stops it', () => {
  test('between two candidates', async () => {
    const stop = new AbortController()
    const made: (number | string)[] = []
    const work = bestOfMany({
      ...eight,
      make: (seed, _, { signal }) => {
        made.push(seed)
        expect(signal).toBe(stop.signal)
        if (seed === 3) stop.abort(new Error('enough'))
        return thing(seed)
      },
      choose: { best: 1, by: 'size' },
      signal: stop.signal,
    })
    await expect(work).rejects.toThrow('enough')
    expect(made).toEqual([1, 2, 3])
  })

  test('while one is made: that is not its fault', async () => {
    const stop = new AbortController()
    const work = bestOfMany({
      ...eight,
      make: (_, __, { signal }) => {
        stop.abort(new Error('enough'))
        signal!.throwIfAborted()
        return thing(1)
      },
      choose: { best: 1, by: 'size' },
      signal: stop.signal,
    })
    await expect(work).rejects.toThrow('enough')
  })

  test('between two questions', async () => {
    const stop = new AbortController()
    let questions = 0
    const prefer = () => (++questions === 3 && stop.abort(new Error('enough')), 'a' as const)
    const work = bestOfMany({
      ...eight,
      shortlist: 4,
      judge: { any: { prefer } },
      choose: { best: 1, by: 'any' },
      signal: stop.signal,
    })
    await expect(work).rejects.toThrow('enough')
    expect(questions).toBe(3)
  })
})

test('what is wrong with the wish is said before anything is made, with what to write', async () => {
  let made = 0
  const base = { make: () => ++made, seeds: 3, measure: { size: (n: number) => n } }
  const rate = { rate: () => 1 }
  for (const [wish, message] of [
    [{ seeds: 0 }, 'seeds: write how many, a whole number from 1, or a list of them such as [1, 2, 3]'],
    [{ seeds: [] }, 'seeds: write how many'],
    [{ options: [] }, 'options: the list is empty: leave it out, or write what to vary'],
    [{ choose: { best: 3, by: 'sise' } }, 'choose: there is no measure or judge "sise": write one of "size"'],
    [{ choose: { best: 0, by: 'size' } }, 'choose: write how many as a whole number from 1'],
    [{ choose: { each: [] } }, 'choose: each is empty: name what each is best at'],
    [{ choose: { first: 3 } }, 'choose: write { best: 3, by: "…" }, { each: ["…", "…"] } or { differ: 3 }'],
    [{ choose: undefined }, 'choose: write { best: 3, by: "…" }'],
    [{ measure: {}, choose: { differ: 2 } }, 'choose: differ goes by the measures, and there are none'],
    [{ measure: {}, choose: { best: 1, by: 'size' } }, 'choose: "size" needs a measure or a judge of that name'],
    [{ judge: { nice: rate } }, 'judge: say how many it is asked about, as shortlist: 10'],
    [{ judge: { size: rate }, shortlist: 2 }, '"size" is a measure and a judge: one of them needs another name'],
    [{ judge: { nice: {} }, shortlist: 2 }, 'judge "nice": write { rate: (one) => number } or { prefer: (a, b) =>'],
    [{ judge: { nice: rate }, shortlist: 1.5 }, 'shortlist: write how many as a whole number from 1'],
    [
      { judge: { nice: rate }, shortlist: { best: 2, by: 'nice' } },
      'shortlist: "nice" is a judge, and judges are only asked about the short list: name a measure, one of "size"',
    ],
  ] as const) {
    const all = { ...base, choose: { best: 1, by: 'size' }, ...wish } as unknown as Many<number>
    const error = await bestOfMany(all).catch((thrown: unknown) => thrown)
    expect(error).toBeInstanceOf(RangeError)
    expect((error as Error).message).toStartWith(message)
  }
  expect(made).toBe(0)
})

test('a host with kinds of its own has it without anything of houses', () => {
  expect(forPrograms).toBe(bestOfMany)
})

/** A house of one room, 2.6 m by 2.6 m inside the middles of its walls, with a door in the south and a window in the north. */
function bedroomHouse(seed: number | string): House {
  const outline: P2[] = [[0, 0], [2.6, 0], [2.6, 2.6], [0, 2.6]] // prettier-ignore
  const door: Opening = { id: 'door', type: 'door', at: 0.6, width: 0.9, sill: 0, height: 2.05 }
  const window: Opening = { id: 'window', type: 'window', at: 1.3, width: 1.2, sill: 0.9, height: 1.3 }
  const walls = outline.map((from, i) => ({
    id: `w${i}`,
    from,
    to: outline[(i + 1) % 4]!,
    thickness: 0.2,
    exterior: true,
    surface: 'plaster',
    openings: [[door], [], [window], []][i]!,
  }))
  const rooms = [{ id: 'bed', name: 'Bedroom', outline, floor: 'planks', walls: '#ffffff', from: 'bedroom', seed }]
  return { ...bench(), floors: [{ id: 'ground', name: 'Ground', height: 2.6, walls, rooms }] }
}

describe('rooms that furnish themselves', () => {
  const rooms = new Map<number | string, Promise<{ full: House; problems: { message: string }[] }>>()
  const furnish = async (seed: number | string) => {
    const house = bedroomHouse(seed)
    const { house: full, of } = await fillProps(house, {})
    return { full, problems: checkHouse(house, { files: {}, props: of }) }
  }
  /** Each seed is furnished once for all tests. */
  const furnished = (seed: number | string) => rooms.get(seed) ?? rooms.set(seed, furnish(seed)).get(seed)!
  const measure = {
    free: ({ full }: { full: House }) => freeFloor(full, 'bed'),
    spot: ({ full }: { full: House }) => emptySpot(full, 'bed'),
    things: ({ full }: { full: House }) => full.objects.length,
  }

  test('what code can say of one: how much of the floor is free, and how wide the emptiest spot is', async () => {
    const empty = { ...bedroomHouse(1), objects: [] }
    delete empty.floors[0]!.rooms[0]!.from
    expect(freeFloor(empty, 'bed')).toBe(1)
    // 2.4 m from wall to wall, looked for at points 10 cm apart: none is in the very middle.
    expect(emptySpot(empty, 'bed')).toBe(2.3)
    const bed = { id: 'b', type: 'bed', floor: 'ground', position: [1.3, 1.3] as P2, rotation: 0 }
    const rug = { id: 'r', type: 'rug', floor: 'ground', position: [1.3, 1.3] as P2, rotation: 0 }
    const withBed = { ...empty, objects: [bed, rug] }
    const [width, depth] = objectSize(bed)
    expect(freeFloor(withBed, 'bed')).toBeCloseTo(1 - (width * depth) / (2.4 * 2.4), 2)
    expect(emptySpot(withBed, 'bed')).toBeLessThan(1)
    expect(freeFloor({ ...empty, objects: [rug] }, 'bed')).toBe(1)
    // Two in one spot take the floor once.
    expect(freeFloor({ ...empty, objects: [bed, { ...bed, id: 'b2' }] }, 'bed')).toBe(freeFloor(withBed, 'bed'))
    expect(() => freeFloor(empty, 'bath')).toThrow('the house has no room "bath": there are "bed"')
  })

  test('of eight seeds of a small bedroom, those without a bed are dropped, and the widest free spot is shown', async () => {
    const { chosen, dropped, tried } = await bestOfMany({
      make: furnished,
      seeds: 8,
      drop: { problems: ({ problems }) => problems[0]?.message },
      measure,
      choose: { best: 1, by: 'spot' },
    })
    expect(tried).toBe(8)
    expect(dropped.length).toBeGreaterThan(0)
    for (const { at, by, reason } of dropped) {
      expect([at, by]).toEqual(['drop', 'problems'])
      expect(reason).toContain('there was no room for bed')
    }
    expect(chosen).toHaveLength(1)
    const [{ choice, made }] = chosen as [(typeof chosen)[0]]
    expect(made.full.objects.some(({ id }) => id === 'bed.bed')).toBe(true)
    expect(choice.why).toEqual([{ by: 'spot', place: 1, of: 8 - dropped.length }])
    // Written down, it is that room again whenever it is made.
    const again = await furnish(choice.seed)
    expect(again.problems).toEqual([])
    expect(emptySpot(again.full, 'bed')).toBe(choice.measures.spot!)
    expect(freeFloor(again.full, 'bed')).toBe(choice.measures.free!)
  }, 60_000)

  test('without the checks the most free floor is a bedroom without a bed', async () => {
    const { chosen } = await bestOfMany({ make: furnished, seeds: 8, measure, choose: { best: 1, by: 'free' } })
    const [{ made }] = chosen as [(typeof chosen)[0]]
    expect(made.problems.map(({ message }) => message)).toEqual(['room "bed": there was no room for bed, nightstand'])
    expect(made.full.objects.some(({ id }) => id === 'bed.bed')).toBe(false)
  }, 60_000)
})

test('nothing of it is about houses: all it loads is the steps', async () => {
  const transpiler = new Bun.Transpiler({ loader: 'ts' })
  const folder = resolve(import.meta.dir, '../src/many')
  const loaded = new Set<string>()
  for (const file of readdirSync(folder))
    for (const { path } of transpiler.scanImports(readFileSync(resolve(folder, file), 'utf8')))
      if (!path.startsWith('./')) loaded.add(path)
  expect([...loaded].sort()).toEqual(['../steps.js'])
})
