import { expect, test } from 'bun:test'
import type { P2 } from '../src/house/schema.js'
import { area, pointInPolygon } from '../src/house/plan.js'
import { aheadOf, corners, farFrom, meet, onPlan } from '../src/scenery/box.js'
import { nearestOn } from '../src/scenery/ground.js'
import {
  blocksIn,
  checkScenery,
  describeScenery,
  depthAt,
  heightAt,
  freezeLayout,
  growScenery,
  measureLayout,
  SCENERY_SCHEMA,
  standAt,
  type Canal,
  type Way,
} from '../src/scenery/index.js'
import { LAYOUTS } from '../src/scenery/layouts/fields.js'
import { walksFrom } from '../src/scenery/layouts/network.js'
import { drawnLine, WAY } from '../src/scenery/stand.js'
import { along, lengthOf } from '../src/scenery/ways.js'

const square: P2[] = [
  [-10, -8],
  [10, -8],
  [10, 8],
  [-10, 8],
]
const drawing = {
  square,
  ways: [
    {
      name: 'Broad',
      line: [
        [-172, 0],
        [172, 0],
      ],
    },
    {
      name: 'Hill',
      line: [
        [45, 0],
        [50, 41],
        [30, 77],
      ],
    },
    {
      name: 'Mill',
      line: [
        [50, 41],
        [7, 44],
        [0, 8],
      ],
    },
  ],
}
const style = 'fachwerk'
const only = { only: 'layout' } as const

test('a drawing supplies the crossings, the square and the ends of the ways', async () => {
  const { grown, problems } = await growScenery({ style, layout: { ...drawing, houses: 5 } }, only)
  expect(problems).toEqual([])
  const [broad, hill, mill] = grown!.ways as [Way, Way, Way]
  expect(broad.line).toContainEqual([45, 0])
  expect(broad.through).toBe(true)
  expect(hill.until).toBe(hill.id)
  expect(mill.until).toBe('square')
  expect(drawnLine(hill)).toEqual(hill.line)
  expect(standAt(grown!, [30, 84])).toBe(0)
  expect(describeScenery(grown!)).toContain('hill [45, 0]')
  expect(measureLayout(grown!).deadEnds).toBe(1)
  expect(SCENERY_SCHEMA.properties).toHaveProperty('layout')
})

test('separate roads to the same square have no enclosed block', async () => {
  const ways = [
    {
      name: 'West',
      line: [
        [-10, 0],
        [-60, 0],
      ],
    },
    {
      name: 'East',
      line: [
        [10, 0],
        [60, 0],
      ],
    },
  ]
  const { grown } = await growScenery({ style, layout: { square, ways } }, only)
  expect(measureLayout(grown!)).toMatchObject({ apart: 0, loops: 0, deadEnds: 2 })
})

test('faces include neither the outer face nor a blind alley', () => {
  const ways: Way[] = [
    [
      [0, 0],
      [60, 0],
      [60, 30],
      [0, 30],
      [0, 0],
    ],
    [
      [20, 0],
      [20, 30],
    ],
    [
      [20, 10],
      [28, 10],
    ],
  ].map((line, i) => ({ line: line as P2[], id: String(i), name: String(i), wide: 3 }))
  expect(
    blocksIn(ways)
      .map(area)
      .sort((a, b) => a - b),
  ).toEqual([600, 1200])
})

test('bad recipes and drawings point at the field', () => {
  const climb = {
    name: 'Climb',
    line: [
      [10, 0],
      [24, 0],
    ],
  }
  for (const [layout, path] of [
    [{ kind: 'unknown' }, ['kind']],
    [{ kind: 'hill-town', names: ['Gate'] }, ['names', 0]],
    [{ square, ways: [{ ...climb, is: 'stairs', levels: [4] }] }, ['ways', 0, 'levels']],
    [{ square, ways: [{ ...climb, is: 'stairs', levels: [6, 0] }] }, ['ways', 0, 'levels']],
    [{ square, ways: [{ ...climb, levels: [4, 0] }] }, ['ways', 0, 'levels']],
    [
      { square, ways: drawing.ways.map((way, i) => ({ ...way, levels: way.line.map(() => i) })) },
      ['ways', 1, 'levels'],
    ],
    [{ kind: 'old-town', houses: 201 }, ['houses']],
    [{ kind: 'old-town', names: ['Mill', 'mill'] }, ['names', 1]],
    [{ ...drawing, ways: [{ name: 'Hill', line: [[1, 1]] }] }, ['ways', 0, 'line']],
    [
      {
        ...drawing,
        ways: [
          {
            name: 'Hill',
            line: [
              [21, 21],
              [100, 100],
            ],
          },
        ],
      },
      ['ways', 0, 'line'],
    ],
    [
      {
        ...drawing,
        ways: [
          {
            name: 'Hill',
            line: [
              [1, 1],
              [1, 1],
            ],
          },
        ],
      },
      ['ways', 0, 'line'],
    ],
    [
      { ...drawing, plots: [{ id: 'house', at: [25, 0], rotation: 0, half: [4, 6], height: 0, way: 'broad' }] },
      ['plots', 0, 'at'],
    ],
  ] as const) {
    const faults = checkScenery({ style, layout })
    expect(
      faults.some((p) => p.severity === 'error' && JSON.stringify(p.path) === JSON.stringify(['layout', ...path])),
    ).toBe(true)
  }
  expect(checkScenery({ style, city: {}, layout: 'old-town' })[0]?.severity).toBe('error')
})

test('the short walk wins even when the other house is closer as the crow flies', async () => {
  const ways = [
    {
      name: 'Bend',
      line: [
        [10, 0],
        [90, 0],
        [90, 50],
        [0, 50],
      ],
    },
  ]
  const near = { id: 'bend-l1', at: [40, 9], rotation: 0, way: 'bend', half: [4, 6], height: 0 }
  const far = { ...near, id: 'bend-l2', at: [5, 41], rotation: 180 }
  const { used, problems } = await growScenery({ style, layout: { square, ways, houses: 1, plots: [far, near] } }, only)
  expect(problems).toEqual([])
  expect(used).toEqual(['bend-l1'])
})

for (const kind of Object.keys(LAYOUTS))
  for (const style of ['fachwerk', 'timber'])
    for (let seed = 1; seed <= 10; seed++)
      test(`${kind}, ${style}, seed ${seed}`, async () => {
        const water = seed % 2 === 0 ? 'river' : 'none'
        const given = { style, seed, layout: { kind, houses: 200 }, water, ground: { hills: seed % 3 === 0 ? 8 : 0 } }
        const first = await growScenery(given, only)
        const { grown, used, problems } = first
        expect(grown).toBeDefined()
        expect(first).toEqual(await growScenery(given, only))
        expect(
          used!.length === 200 || problems.some((p) => p.severity === 'warning' && p.message.includes('houses')),
        ).toBe(true)
        const { plots, ways, layout } = grown!
        const measures = measureLayout(grown!)
        expect(measures.apart).toBe(0)
        // On one bank of a river a medina is small, and it has blind alleys where the others go around.
        if (kind === 'medina') expect(measures.deadEnds).toBeGreaterThan(4)
        else expect(measures.loops).toBeGreaterThan(4)
        expect(blocksIn(ways).length).toBe(measures.loops)
        if (kind === 'old-town') expect(layout!.sites!.some((site) => site.is === 'church')).toBe(true)
        if (kind === 'garden-suburb') {
          expect(layout!.open.some((place) => place.is === 'green')).toBe(true)
          expect(ways.some((way) => way.is === 'footpath')).toBe(true)
        }
        if (water === 'river') expect(grown!.water!.bridges[0]!.way).toBe(ways[0]!.id)
        if (kind === 'canals') {
          const { bridges } = grown!.water!
          expect(bridges.length).toBeGreaterThan(3)
          expect(new Set(bridges.map((deck) => deck.id)).size).toBe(bridges.length)
          for (const [i, deck] of bridges.entries()) {
            expect(depthAt(grown!, deck.at)).toBeGreaterThan(0)
            expect(standAt(grown!, deck.at)).toBeCloseTo(deck.height + deck.rise)
            expect(bridges.slice(0, i).some((other) => meet(deck, other))).toBe(false)
          }
          for (const plot of plots) expect(corners(plot).some((p) => depthAt(grown!, p) > 0)).toBe(false)
        }
        if (kind === 'hill-town') {
          const summit = heightAt(grown!, [0, 0])
          expect(summit).toBeGreaterThan(25)
          expect(summit).toBeLessThanOrEqual(50)
          expect(heightAt(grown!, layout!.sites!.find((s) => s.is === 'church')!.at)).toBeCloseTo(summit)
          expect(ways.some((w) => w.is === 'stairs')).toBe(true)
          const heights = new Map<string, number>()
          for (const { line, levels, is } of ways) {
            expect(levels).toHaveLength(line.length)
            for (const [j, p] of line.entries()) {
              const h = levels![j]!
              expect(Number.isFinite(h)).toBe(true)
              expect(heights.get(p.join()) ?? h).toBe(h)
              heights.set(p.join(), h)
              if (!j) continue
              const length = lengthOf([line[j - 1]!, p])
              const run = is === 'stairs' ? length - 2 * Math.min(2.8, length / 5) : length
              expect(Math.abs(h - levels![j - 1]!) / run).toBeLessThan(is === 'stairs' ? 0.65 : 0.12)
            }
          }
          if (water === 'river') expect(depthAt(grown!, grown!.water!.bridges[0]!.at)).toBeGreaterThan(0)
        }
        const segments = ways.flatMap(({ line, wide }) => line.slice(1).map((b, i) => ({ a: line[i]!, b, wide })))
        for (const [i, plot] of plots.entries()) {
          expect(plots.slice(0, i).some((other) => meet(plot, other))).toBe(false)
          expect((layout!.sites ?? []).some((site) => meet(plot, site))).toBe(false)
          const front = onPlan(plot, [0, -plot.half[1]])
          const road = ways.find(({ id }) => id === plot.way)!
          expect(road.is).not.toBe('footpath')
          if (kind === 'hill-town') {
            expect(road.is).not.toBe('stairs')
            for (const p of corners(plot)) expect(heightAt(grown!, p)).toBe(plot.height)
          }
          expect(nearestOn(road.line, front).far - road.wide / 2).toBeLessThan(3)
          expect(
            segments.some(({ a, b, wide }) => {
              const half = plot.half.map((d) => d + wide / 2) as P2
              const hit = aheadOf({ ...plot, half }, a, [b[0] - a[0], b[1] - a[1]])
              return hit !== undefined && hit <= 1
            }),
          ).toBe(false)
        }
      })

for (const kind of Object.keys(LAYOUTS))
  test(kind + ' keeps streets when renamed, resized and frozen', async () => {
    const given = { style, seed: 3, ground: { hills: 6 }, water: 'river', layout: { kind, houses: 30 } }
    const first = await growScenery(given, only)
    const more = await growScenery({ ...given, layout: { ...given.layout, houses: 90 } }, only)
    expect(more.used!.slice(0, 30)).toEqual(first.used!)
    expect(more.grown!.ways).toEqual(first.grown!.ways)
    const named = await growScenery({ ...given, layout: { ...given.layout, names: ['Bridge Road', 'Ash Lane'] } }, only)
    expect(named.grown!.ways.map((w) => w.line)).toEqual(first.grown!.ways.map((w) => w.line))
    const kept = freezeLayout(first.grown!)
    expect(await growScenery({ ...given, layout: kept }, only)).toEqual(first)
  })

for (const [what, given] of [
  ['large houses', { style: 'castle', seed: 1, water: 'none', ground: { size: 200 } }],
  [
    'a river, a sea and steep hills',
    { style: 'island', seed: 3, water: { river: true, sea: true }, ground: { hills: 20 } },
  ],
] as const)
  test('a medina with ' + what + ' can be kept', async () => {
    const first = await growScenery({ ...given, layout: { kind: 'medina', houses: 200 } }, only)
    expect(first.grown!.plots.length).toBeGreaterThan(20)
    expect(await growScenery({ ...given, layout: freezeLayout(first.grown!) }, only)).toEqual(first)
  })

test('some lanes of a medina go through to another one', async () => {
  let loops = 0
  for (const seed of [1, 2, 3, 4]) {
    const { grown } = await growScenery({ style: 'island', seed, water: 'none', layout: 'medina' }, only)
    loops += measureLayout(grown!).loops
  }
  // Without links it is a tree.
  expect(loops).toBeGreaterThan(4)
})

test('church, market and lighting survive keeping a whole town', async () => {
  const given = { style, layout: { kind: 'old-town', houses: 30 }, seed: 2 }
  const { grown, problems } = await growScenery(given)
  expect(problems).toEqual([])
  const ids = grown!.outside!.things.map((one) => one.id)
  expect(ids).toContain('church')
  expect(ids.some((id) => id.endsWith('-signpost'))).toBe(true)
  expect(ids.some((id) => id.includes('-lamp-'))).toBe(true)
  const kept = await growScenery({ ...given, layout: freezeLayout(grown!) })
  expect(kept.grown).toEqual(grown)
})

test('garden streets keep their shape and fill from the green, including the shortcuts', async () => {
  const given = { style: 'suburb', seed: 1, layout: 'garden-suburb' }
  const { grown, used, problems } = await growScenery(given, only)
  expect(problems).toEqual([])
  expect(used).toHaveLength(90)
  const { ways, plots, square } = grown!
  const roads = ways.filter((way) => way.is !== 'footpath')
  const walks = walksFrom(square, ways)
  const drives = walksFrom(square, roads)
  expect(plots.some((plot) => walks.far(plot) + 20 < drives.far(plot))).toBe(true)
  expect(plots.every(({ half: [w, d] }) => w >= 8 && d >= 12)).toBe(true)
  expect(plots.some(({ half }) => half[1] > 12)).toBe(true)
  for (const way of ways) {
    if (way.until) expect(drawnLine(way).at(-1)).toEqual(way.line.at(-1))
    if (way.is === 'footpath' || way.until === way.id) expect(standAt(grown!, way.line.at(-1)!)).toBeCloseTo(WAY)
  }
  const layout = { kind: given.layout, houses: 30 }
  const small = await growScenery({ ...given, layout }, only)
  expect(small.used).toEqual(used!.slice(0, 30))
  expect(small.grown!.ways).toEqual(ways)
  const named = await growScenery(
    { ...given, layout: { ...layout, names: ['Common', 'Oak Walk', 'Orchard Close'] } },
    only,
  )
  expect(named.grown!.ways.map((way) => way.line)).toEqual(ways.map((way) => way.line))
  expect(new Set(named.grown!.ways.map((way) => way.id)).size).toBe(ways.length)
  expect(await growScenery({ ...given, layout: freezeLayout(named.grown!) }, only)).toEqual(named)
})

test('garden-suburb keeps unique way ids when a seed has 21 roads', async () => {
  const plain = await growScenery({ style: 'suburb', layout: 'garden-suburb', seed: 4426 }, only)
  expect(plain.problems).toEqual([])
  expect(new Set(plain.grown!.ways.map((w) => w.id)).size).toBe(plain.grown!.ways.length)
  const named = await growScenery(
    { style: 'suburb', layout: { kind: 'garden-suburb', names: ['Alpha Road'] }, seed: 4426 },
    only,
  )
  expect(named.problems).toEqual([])
  expect(new Set(named.grown!.ways.map((w) => w.id)).size).toBe(named.grown!.ways.length)
})

test('canals keeps the straight square reach when only the east arm bends', async () => {
  const { grown, problems } = await growScenery({ style: 'harbour', layout: 'canals', seed: 1455 }, only)
  expect(problems).toEqual([])
  expect(checkScenery({ style: 'harbour', seed: 1455, layout: freezeLayout(grown!) })).toEqual([])
})

test('the shops, swings and street furniture of a suburb survive keeping its streets', async () => {
  const given = {
    style: 'suburb',
    seed: 3,
    layout: { kind: 'garden-suburb', houses: 30 },
    outside: { signposts: true },
  }
  const { grown, problems, style } = await growScenery(given)
  expect([problems, style]).toEqual([[], []])
  const { things, gardens } = grown!.outside!
  const ids = things.map((thing) => thing.id)
  expect(ids).toContain('shops-1')
  expect(ids).toContain('swing-1')
  expect(ids.some((id) => id.startsWith('shed-'))).toBe(true)
  expect(ids.some((id) => id.includes('-car-'))).toBe(true)
  expect(grown!.fronts!.length).toBeGreaterThan(0)
  expect(gardens.some((g) => g.gate)).toBe(true)
  expect(grown!.trees.some((tree) => tree.way === grown!.ways[0]!.id)).toBe(true)
  const path = grown!.ways.find((way) => way.is === 'footpath')!
  expect(ids).toContain(path.id + '-signpost')
  expect(ids.some((id) => id.startsWith(path.id + '-lamp-'))).toBe(true)
  expect(ids.some((id) => id.startsWith(path.id + '-car-'))).toBe(false)
  expect(describeScenery(grown!)).toContain('footpath')
  const kept = await growScenery({ ...given, layout: freezeLayout(grown!) })
  expect(kept.grown).toEqual(grown)
})

test('a footpath may join a road but takes no fronts, even in a drawing', async () => {
  const ways = [drawing.ways[0], { ...drawing.ways[1], is: 'footpath' }]
  const { grown } = await growScenery({ style, layout: { square, ways } }, only)
  expect(grown!.plots.every((plot) => plot.way === 'broad')).toBe(true)
  const plots = [{ id: 'hill-l1', way: 'hill', at: [38, 22], rotation: 83, half: [4, 6], height: 0 }]
  expect(
    checkScenery({ style, layout: { square, ways, plots } }).some((problem) => problem.path.at(-1) === 'way'),
  ).toBe(true)
})

test('stairs take no drawn plots and fachwerk fits small drawn plots', async () => {
  const stairs = {
    square,
    ways: [
      {
        id: 'road',
        name: 'Road',
        line: [
          [-170, 0],
          [30, 0],
          [170, 0],
        ],
        wide: 5,
        is: 'street',
        through: true,
        levels: [0, 0, 0],
      },
      {
        id: 'steps',
        name: 'Steps',
        is: 'stairs',
        line: [
          [30, 0],
          [30, 20],
        ],
        wide: 3,
        until: 'top',
        levels: [0, 4],
      },
      {
        id: 'top',
        name: 'Top',
        is: 'street',
        line: [
          [-170, 20],
          [30, 20],
          [170, 20],
        ],
        wide: 5,
        through: true,
        levels: [4, 4, 4],
      },
    ],
    plots: [{ id: 'p1', way: 'steps', at: [37.5, 10], rotation: 270, half: [5, 5], height: 2 }],
  }
  expect(checkScenery({ style: 'fachwerk', layout: stairs }).some((p) => p.path.at(-1) === 'way')).toBe(true)

  const narrow = {
    square,
    ways: [
      {
        id: 'main',
        name: 'Main',
        line: [
          [-170, 0],
          [170, 0],
        ],
        wide: 5,
        is: 'street',
        through: true,
      },
    ],
    plots: [{ id: 'p1', way: 'main', at: [30, 7.5], rotation: 0, half: [3, 4], height: 0 }],
  }
  const { grown } = await growScenery({ style: 'fachwerk', seed: 1, layout: narrow })
  const [w, s, e, n] = grown!.houses[0]!.walls
  expect(e - w).toBeLessThanOrEqual(6)
  expect(n - s).toBeLessThanOrEqual(8)
})

test('two canals crossed by the same road, with an open connection between the canals', async () => {
  const canals: Canal[] = [
    {
      id: 'silk',
      wide: 8,
      line: [
        [42, -50],
        [42, 50],
      ],
    },
    {
      id: 'spice',
      wide: 13,
      line: [
        [86, -50],
        [86, 50],
      ],
    },
    {
      id: 'ferry',
      wide: 6,
      line: [
        [42, 36],
        [86, 36],
      ],
    },
  ]
  const layout = { square, ways: [drawing.ways[0]], canals, houses: 10 }
  const { grown, problems } = await growScenery({ style, layout }, only)
  expect(problems).toEqual([])
  expect(grown!.water!.bridges.map((b) => b.id)).toEqual(['broad-bridge', 'broad-bridge-2'])
  expect(depthAt(grown!, [42, 36])).toBe(2)
  expect(depthAt(grown!, [46.01, 12])).toBe(0)
  expect(depthAt(grown!, [45.99, 12])).toBe(2)
  expect(standAt(grown!, [46.1, 12])).toBeGreaterThan(0)
  expect(freezeLayout(grown!).canals).toEqual(canals)
  expect(describeScenery(grown!)).toContain('broad-bridge-2')
  for (const [bad, key] of [
    [{ ...canals[0], wide: 0 }, 'wide'],
    [
      {
        ...canals[0],
        line: [
          [20, 10],
          [20, 10],
        ],
      },
      'line',
    ],
    [
      {
        ...canals[0],
        line: [
          [0, 0],
          [0, 30],
        ],
      },
      'line',
    ],
    [{ ...canals[0], id: 'broad' }, 'name'],
  ] as const) {
    const faults = checkScenery({ style, layout: { ...layout, canals: [bad] } })
    expect(faults.some((p) => p.path.at(-1) === key)).toBe(true)
  }
  expect(
    checkScenery({
      style,
      layout: {
        ...layout,
        ways: [
          {
            name: 'Short',
            line: [
              [10, 0],
              [42, 0],
            ],
          },
        ],
      },
    })[0]?.path,
  ).toEqual(['layout', 'ways', 0, 'line'])
})

test('the sea gate, houses and quay furniture in a harbour', async () => {
  const given = { style: 'harbour', seed: 1, layout: { kind: 'canals', houses: 30 } }
  const { grown, problems } = await growScenery(given)
  expect(problems).toEqual([])
  const things = grown!.outside!.things
  const decks = grown!.water!.bridges
  expect(grown!.water!.waters.some((w) => w.id === 'sea-gate')).toBe(true)
  expect(decks.every((deck) => things.some((t) => t.id === deck.id))).toBe(true)
  expect(grown!.trees.some((t) => t.way === 'market-quay')).toBe(true)
  expect(things.some((t) => t.id.includes('-lamp-'))).toBe(true)
  expect(things.some((t) => t.id.startsWith('barge-'))).toBe(true)
  for (const tree of grown!.trees) expect(depthAt(grown!, tree.at)).toBe(0)
  for (const thing of things) {
    if (/bridge|jetty/.test(thing.id)) continue
    if (/^(barge|rowboat)-/.test(thing.id)) {
      expect(decks.some((deck) => meet(deck, thing))).toBe(false)
      continue
    }
    expect(depthAt(grown!, thing.at)).toBe(0)
  }
  const preview = await growScenery(given, only)
  expect(preview.grown!.plots).toEqual(grown!.plots)
  expect(preview.grown!.ways).toEqual(grown!.ways)
  expect((await growScenery({ ...given, layout: freezeLayout(grown!) }, only)).grown).toEqual(preview.grown)
}, 20000)

test('a skew crossing lands both edges of the road on dry ground', async () => {
  const way = {
    name: 'Diagonal',
    wide: 6,
    line: [
      [0, 0],
      [172, 172],
    ],
  }
  const canal = {
    id: 'silk',
    wide: 10,
    line: [
      [50, -20],
      [50, 100],
    ],
  }
  const { grown, problems } = await growScenery(
    { style, layout: { square, ways: [way], canals: [canal], houses: 0 } },
    only,
  )
  expect(problems).toEqual([])
  const deck = grown!.water!.bridges[0]!
  expect(deck.half[0]).toBeGreaterThan(10)
  for (const p of corners(deck)) expect(depthAt(grown!, p)).toBe(0)
})

for (const [size, seed] of [
  [260, 13],
  [400, 28],
] as const)
  test('bridges land clear of the next canal on a ground of ' + size + ' m', async () => {
    const given = { style: 'harbour', seed, ground: { size }, layout: { kind: 'canals', houses: 30 } }
    const { grown, problems } = await growScenery(given, only)
    expect(problems).toEqual([])
    const { bridges } = grown!.water!
    for (const [i, deck] of bridges.entries()) {
      expect(bridges.slice(0, i).some((other) => meet(deck, other))).toBe(false)
    }
    const canals = grown!.water!.waters.filter((w) => w.kind === 'canal')
    for (const way of grown!.ways)
      expect(way.line.some((p) => canals.some((c) => pointInPolygon(p, c.outline)))).toBe(false)
    const kept = await growScenery({ ...given, layout: freezeLayout(grown!) }, only)
    expect(kept.grown).toEqual(grown)
  })

test('the hill, its gate and its stairs survive naming, adding houses and keeping the layout', async () => {
  const given = { style, seed: 3, water: 'river', layout: { kind: 'hill-town', houses: 30 } }
  const first = await growScenery(given, only)
  const more = await growScenery(
    { ...given, layout: { ...given.layout, houses: 90, names: ['Ford Road', 'Abbey Road'] } },
    only,
  )
  const { grown } = first
  expect(first.problems).toEqual([])
  expect(more.grown!.ground).toEqual(grown!.ground)
  expect(more.grown!.ways.map(({ line, levels }) => [line, levels])).toEqual(
    grown!.ways.map(({ line, levels }) => [line, levels]),
  )
  expect(await growScenery({ ...given, layout: freezeLayout(grown!) }, only)).toEqual(first)
  const town = await growScenery(given)
  const things = town.grown!.outside!.things
  expect(things.some((t) => t.id === 'gate')).toBe(true)
  expect(things.some((t) => t.id === 'tower')).toBe(true)
  expect(things.some((t) => t.piece === 'car')).toBe(false)
  expect(things.find((t) => t.id === 'church')!.height).toBe(heightAt(grown!, [0, 0]))
  expect(describeScenery(town.grown!)).toContain('above the plain')
  expect(describeScenery(town.grown!)).toContain('stairs')
})

test('nothing stands in the corners of a reserved site', async () => {
  const { grown } = await growScenery({ style, seed: 3, layout: 'hill-town' })
  const hilltop = grown!.layout!.sites!.find(({ is }) => is === 'hilltop')!
  const near = grown!.outside!.things.filter(({ at }) => farFrom(hilltop, at) < 0.1)
  expect(near.map(({ id }) => id)).toEqual([])
})

test('a way with heights comes down to the water, or the check says where', async () => {
  const canals = [{ id: 'silk', wide: 8, line: [[60, -50], [60, 50]] }] // prettier-ignore
  const over = (levels: number[]) => {
    const line = [[-172, 0], [30, 0], [50, 0], [70, 0], [172, 0]] // prettier-ignore
    return { square, ways: [{ name: 'Broad', line, levels }], houses: 0 }
  }
  for (const [water, more, name] of [
    ['river', {}, 'river'],
    ['none', { canals }, 'silk'],
    [{ sea: 'east' }, {}, 'sea'],
  ] as const) {
    const [high] = checkScenery({ style, seed: 1, water, layout: { ...over([6, 6, 6, 6, 6]), ...more } })
    expect(high).toMatchObject({ severity: 'error', path: ['layout', 'ways', 0, 'levels'] })
    expect(high!.message).toContain(`where it goes over "${name}"`)
    const given = { style, seed: 1, water, layout: { ...over([2, 2, 0, 0, 0]), ...more } }
    const { grown, problems } = await growScenery(given, only)
    expect(problems).toEqual([])
    const [deck] = [...grown!.water!.bridges, ...grown!.water!.jetties]
    // One walks on without a step at each end that is on land.
    for (const side of name === 'sea' ? [-1] : [-1, 1]) {
      const [out, on] = [0.1, -0.1].map((by) => standAt(grown!, onPlan(deck!, [side * (deck!.half[0] + by), 0])))
      expect(Math.abs(out! - on!)).toBeLessThan(0.15)
    }
  }
})

test('only a jetty that is built needs its way at the water', () => {
  const high = { name: 'Broad', line: [[-172, 0], [172, 0]], levels: [6, 6] } // prettier-ignore
  const given = { style, seed: 1, water: { sea: 'east' }, layout: { square, ways: [high], houses: 0 } }
  expect(checkScenery(given)).toHaveLength(1)
  expect(checkScenery({ ...given, outside: 'none' })).toEqual([])
  expect(checkScenery({ ...given, changes: { 'broad-jetty': 'none' } })).toEqual([])
})

test('stairs come to a bridge on their landing, and no hump of a way goes through one', () => {
  const canals = [{ id: 'silk', wide: 2, line: [[60, -50], [60, 50]] }] // prettier-ignore
  const said = (line: number[][], levels: number[]) => {
    const ways = [
      { name: 'Broad', line: [[0, 0], line[0]], levels: [levels[0], levels[0]] },
      { name: 'Steps', is: 'stairs', line, levels },
    ]
    return checkScenery({ style, layout: { square, houses: 0, canals, ways } }).map(({ path }) => path)
  }
  // Down at 0 for the last 2.8 m, though half a flight of 10 m would be 30 cm high where the bridge begins.
  expect(said([[14, 0], [58.35, 0], [172, 0]], [10, 0, 0])).toEqual([]) // prettier-ignore
  const hump = [[14, 0], [57, 0], [58.3, 0], [61.7, 0], [63, 0], [172, 0]] // prettier-ignore
  expect(said(hump, [0.5, 0, 0.5, 0.5, 0, 0])).toEqual([['layout', 'ways', 1, 'levels']])
})

test('plots of a drawing have any names, also with borders around them', async () => {
  const plots = ['villa', 'corner-house', 'mill-2'].map((id, i) => ({
    ...{ id, way: 'broad', at: [30 + i * 14, 12.5], rotation: 0, half: [5, 7], height: 0 },
  }))
  const layout = { square, ways: [drawing.ways[0]], plots }
  const { grown, problems } = await growScenery({ style, layout, outside: { gardens: 'hedge' } })
  expect(problems).toEqual([])
  expect(grown!.outside!.gardens.filter(({ border }) => border).map(({ id }) => id)).toEqual(plots.map(({ id }) => id))
})

test('there are level treads, a step at a time, between landings', async () => {
  const { grown } = await growScenery({ style, layout: 'hill-town' }, only)
  const { line, levels } = grown!.ways.find((w) => w.is === 'stairs')!
  const at = (m: number) => standAt(grown!, along(line, m)!)
  const long = lengthOf(line)
  expect(at(1)).toBeCloseTo(levels![0]! + WAY)
  expect(at(long - 1)).toBeCloseTo(levels!.at(-1)! + WAY)
  let steps = 0
  for (let m = 3; m < long - 2.8; m += 0.05) {
    const rise = at(m) - at(m - 0.05)
    if (rise === 0) continue
    expect(rise).toBeGreaterThan(0.1)
    expect(rise).toBeLessThanOrEqual(0.171)
    steps++
  }
  expect(steps).toBeGreaterThan(15)
})
