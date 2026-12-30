import { expect, test } from 'bun:test'
import type { P2 } from '../src/house/schema.js'
import { area, pointInPolygon } from '../src/house/plan.js'
import { aheadOf, corners, meet, onPlan } from '../src/scenery/box.js'
import { nearestOn } from '../src/scenery/ground.js'
import {
  blocksIn,
  checkScenery,
  describeScenery,
  depthAt,
  freezeLayout,
  growScenery,
  LAYOUTS,
  measureLayout,
  SCENERY_SCHEMA,
  standAt,
  type Canal,
  type Way,
} from '../src/scenery/index.js'
import { walksFrom } from '../src/scenery/layouts/network.js'
import { drawnLine, WAY } from '../src/scenery/stand.js'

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
  for (const [layout, path] of [
    [{ kind: 'unknown' }, ['kind']],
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
        expect(measures.loops).toBeGreaterThan(4)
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
        const segments = ways.flatMap(({ line, wide }) => line.slice(1).map((b, i) => ({ a: line[i]!, b, wide })))
        for (const [i, plot] of plots.entries()) {
          expect(plots.slice(0, i).some((other) => meet(plot, other))).toBe(false)
          expect((layout!.sites ?? []).some((site) => meet(plot, site))).toBe(false)
          const front = onPlan(plot, [0, -plot.half[1]])
          const road = ways.find(({ id }) => id === plot.way)!
          expect(road.is).not.toBe('footpath')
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
