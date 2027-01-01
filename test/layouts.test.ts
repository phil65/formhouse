import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { overview } from '../demo/overview.js'
import { Walk } from '../demo/walk.js'
import { MaterialLibrary, SceneryBuilder } from '../src/build/index.js'
import { shellSteps } from '../src/build/scenery/shell.js'
import { landSteps } from '../src/build/scenery/land.js'
import { gardensAndFields } from '../src/build/scenery/outside.js'
import { atOnce } from '../src/steps.js'
import { regionAt } from '../src/scenery/grades.js'
import type { House, P2 } from '../src/house/schema.js'
import { area, pointInPolygon } from '../src/house/plan.js'
import { aheadOf, corners, farFrom, meet, onPlan, seenFrom } from '../src/scenery/box.js'
import { isOpen, toldOf } from '../src/scenery/districts.js'
import { landAt, nearestOn } from '../src/scenery/ground.js'
import { layoutOf } from '../src/scenery/layout.js'
import {
  LAYOUTS,
  blocksIn,
  checkScenery,
  describeScenery,
  depthAt,
  heightAt,
  freezeLayout,
  freezeScenery,
  type Plot,
  type Scenery,
  growScenery,
  measureLayout,
  plotAt,
  growthOrder,
  SCENERY_SCHEMA,
  sceneryTopology,
  standAt,
  type Canal,
  type Way,
} from '../src/scenery/index.js'
import { walksFrom } from '../src/scenery/layouts/network.js'
import { factsOf } from '../src/scenery/plots.js'
import { drawnLine, WAY } from '../src/scenery/stand.js'
import { ROOM } from '../src/scenery/style.js'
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
    expect(high).toMatchObject({ code: 'crossing-height', id: 'broad', other: name })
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

test('a drawn way across land stops at both shores and meets each jetty at water level', async () => {
  const line = [[172, -40], [0, 0], [172, 40]] // prettier-ignore
  const broad = (levels?: number[]) => ({
    style: 'timber',
    seed: 1,
    water: { sea: 'east' },
    layout: { square, houses: 0, ways: [{ name: 'Broad', line, through: true, levels }] },
  })
  const { grown, problems } = await growScenery(broad())
  expect(problems).toEqual([])
  const way = grown!.ways[0]!
  expect(way.until).toBe('sea')
  expect(drawnLine(way)).toEqual(way.line)
  expect(way.line).toContainEqual([0, 0])
  const decks = grown!.water!.jetties
  expect(decks).toHaveLength(2)
  for (const end of [way.line[0]!, way.line.at(-1)!]) {
    expect(depthAt(grown!, end)).toBe(0)
    expect(decks.some((deck) => farFrom(deck, end) === 0)).toBe(true)
  }
  for (const levels of [
    [6, 0, 0],
    [0, 0, 6],
  ]) {
    const [high] = checkScenery(broad(levels))
    expect(high).toMatchObject({ severity: 'error', path: ['layout', 'ways', 0, 'levels'] })
    expect(high!.message).toContain('where it goes over "sea"')
    const id = levels[0] ? 'broad-jetty-2' : 'broad-jetty'
    expect(checkScenery({ ...broad(levels), changes: { [id]: 'none' } })).toEqual([])
  }
})

const coast = {
  style: 'timber',
  seed: 1,
  water: { sea: 'east' },
  layout: {
    houses: 0,
    square: [[-14, -14], [14, -14], [14, 14], [-14, 14]], // prettier-ignore
    ways: [{ name: 'Broad', through: true, line: [[172, -40], [0, 0], [172, 40]] }], // prettier-ignore
  },
}

test('a through way apart from the square stays connected when both ends are cut', () => {
  const square = [[-60, -20], [-40, -20], [-40, 20], [-60, 20]] // prettier-ignore
  const ways = [
    { name: 'Main', through: true, line: [[-172, 0], [-40, 0]] }, // prettier-ignore
    { name: 'Coast', through: true, line: [[172, -40], [30, 0], [172, 40]] }, // prettier-ignore
  ]
  const open = [{ id: 'square', is: 'square', outline: square }]
  expect(checkScenery({ ...coast, ground: { size: 340 }, layout: { open, ways, houses: 0 } })).toEqual([])
})

test('a garden street cut at both shores keeps its sign near the square', async () => {
  const { grown } = await growScenery({ ...coast, layout: { ...coast.layout, frontage: 'garden' } })
  const sign = grown!.outside!.things.find((thing) => thing.id === 'broad-signpost')!
  expect(pointInPolygon(sign.at, grown!.square)).toBe(true)
})

test('both shores are named in the network and the description even without jetties', async () => {
  const { grown } = await growScenery({ ...coast, outside: 'none' })
  const { ways, places } = sceneryTopology(grown!)
  expect(ways[0]!.connects).toEqual(['sea', 'square', 'sea'])
  expect(places.filter((p) => p.kind === 'exit').map((p) => p.name)).toEqual(['Broad (sea)', 'Broad (sea)'])
  expect(describeScenery(grown!)).toMatch(/Broad .*meets in order sea \[.* → sea \[/)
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

test('drawn layout accepts off-origin open[0], plaza-fronted plots, and through-anchored multi-component roads', async () => {
  const layout = {
    open: [
      {
        id: 'north-plaza',
        is: 'square' as const,
        outline: [
          [40, 50],
          [60, 50],
          [60, 70],
          [40, 70],
        ] as P2[],
      },
      {
        id: 'south-plaza',
        is: 'square' as const,
        outline: [
          [-60, -70],
          [-40, -70],
          [-40, -50],
          [-60, -50],
        ] as P2[],
      },
    ],
    ways: [
      {
        name: 'North Avenue',
        through: true as const,
        wide: 6,
        is: 'street' as const,
        line: [
          [-172, 40],
          [172, 40],
        ] as P2[],
      },
      {
        name: 'South Avenue',
        through: true as const,
        wide: 6,
        is: 'street' as const,
        line: [
          [-172, -40],
          [172, -40],
        ] as P2[],
      },
      {
        name: 'South Branch',
        wide: 4,
        is: 'lane' as const,
        line: [
          [20, -40],
          [20, -90],
        ] as P2[],
      },
    ],
    rails: [
      {
        id: 'main-rail',
        kind: 'rail' as const,
        line: [
          [-168, 0],
          [168, 0],
        ] as P2[],
      },
    ],
    plots: [
      { id: 'plaza-house', way: 'south-plaza', at: [-50, -78], rotation: 180, half: [6, 6] as P2, height: 0 },
      { id: 'north-house', way: 'north-avenue', at: [-40, 50], rotation: 0, half: [5, 5] as P2, height: 0 },
      { id: 'south-house', way: 'south-branch', at: [30, -65], rotation: 270, half: [5, 5] as P2, height: 0 },
    ],
  }

  expect(checkScenery({ style, layout })).toEqual([])
  const { grown, problems } = await growScenery({ style, layout })
  expect(problems).toEqual([])
  expect(grown?.houses).toHaveLength(3)

  // A floating interior stub without `through` to the ground edge must still fail checkScenery.
  const withStub = {
    ...layout,
    ways: [
      ...layout.ways,
      {
        name: 'Floating Stub',
        line: [
          [21, 21],
          [100, 100],
        ] as P2[],
      },
    ],
  }
  expect(
    checkScenery({ style, layout: withStub }).some(
      (p) => p.severity === 'error' && JSON.stringify(p.path) === JSON.stringify(['layout', 'ways', 3, 'line']),
    ),
  ).toBe(true)

  // Out-of-bounds open[0] must fail checkScenery.
  const outOpen = {
    ...layout,
    open: [
      {
        id: 'far-plaza',
        is: 'square' as const,
        outline: [
          [180, 180],
          [200, 180],
          [200, 200],
          [180, 200],
        ] as P2[],
      },
    ],
    plots: [],
  }
  expect(
    checkScenery({ style, layout: outOpen }).some(
      (p) => p.severity === 'error' && JSON.stringify(p.path) === JSON.stringify(['layout', 'open', 0, 'outline']),
    ),
  ).toBe(true)
})

/** Build a valid minimal box house in plot coordinates [x0, y0]..[x1, y1] for footprint clearance tests. */
function makeBoxHouse(x0: number, y0: number, x1: number, y1: number, overhang = 0.2): House {
  const ring: P2[] = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]
  return {
    version: 1,
    name: 'Box',
    scene: {
      time: 'day',
      season: 'summer',
      snowfall: false,
      ground: 'grass',
      plot: [x0 - 1, y0 - 1, x1 + 1, y1 + 1],
      zones: [],
    },
    materials: {},
    floors: [
      {
        id: 'ground',
        name: 'Ground',
        height: 3,
        walls: ring.map((from, i) => ({
          id: `w${i + 1}`,
          from,
          to: ring[(i + 1) % 4]!,
          thickness: 0.3,
          exterior: true,
          surface: 'plaster',
          openings: [],
        })),
        rooms: [
          {
            id: 'r1',
            name: 'Room',
            outline: ring,
            floor: 'wood',
            walls: 'plaster',
          },
        ],
      },
    ],
    roofs: [
      {
        id: 'roof-1',
        type: 'flat',
        rect: [x0, y0, x1, y1],
        eaves: 3.2,
        pitch: 0,
        overhang,
        surface: 'slate',
        items: [],
      },
    ],
    objects: [],
  }
}

test('H1: 6 m street overlapping a flat inPlot building by 2 m is rejected by checkScenery', () => {
  // Street runs along y = 0 with wide = 6 (spans y in [-3, 3]).
  // Plot sits at at = [30, 8], half = [5, 7] (world y in [1, 15]).
  // Building covers plot y in [0, 10] -> world y in [1, 11], overlapping street (y <= 3) by 2 m!
  const house = makeBoxHouse(0, 0, 10, 10, 0.1)
  const scenery = {
    style,
    ground: { size: 120 },
    layout: {
      square,
      ways: [
        {
          name: 'High Street',
          is: 'street' as const,
          wide: 6,
          line: [
            [-62, 0],
            [62, 0],
          ] as P2[],
        },
      ],
      plots: [{ id: 'b1', way: 'high-street', at: [30, 8] as P2, rotation: 0, half: [5, 7] as P2, height: 0 }],
    },
    changes: { b1: { house, inPlot: true } },
  }
  const errors = checkScenery(scenery).filter((p) => p.severity === 'error')
  expect(errors.some((p) => p.message.includes('free land beside its way'))).toBe(true)
})

test('H2: oversized inPlot house extending beyond its plot into a reserved site is rejected', () => {
  // Plot spans world x in [20, 30], y in [4, 14]. Reserved site sits at x in [33, 41], y in [4, 14] (3 m east of plot).
  // House extends to plot x = 18 -> world x = 38, intruding 5 m into the site!
  const oversized = makeBoxHouse(0, 0, 18, 10, 0.1)
  const scenery = {
    style,
    ground: { size: 120 },
    layout: {
      square,
      ways: [
        {
          name: 'High Street',
          is: 'street' as const,
          wide: 4,
          line: [
            [-62, 0],
            [62, 0],
          ] as P2[],
        },
      ],
      sites: [{ id: 'civic', is: 'green', at: [37, 9] as P2, rotation: 0, half: [4, 5] as P2 }],
      plots: [{ id: 'b1', way: 'high-street', at: [25, 9] as P2, rotation: 0, half: [5, 5] as P2, height: 0 }],
    },
    changes: { b1: { house: oversized, inPlot: true } },
  }
  const errors = checkScenery(scenery).filter((p) => p.severity === 'error')
  expect(errors.some((p) => p.message.includes('free land beside its way'))).toBe(true)
})

test('H3: plaza crossing a room without containing its centroid or vertices is rejected', () => {
  // Plot world box: x in [20, 30], y in [4, 14]; house room fills [20, 4]..[30, 14].
  // Plaza strip [21, 3]..[23, 15] crosses the room (20 m² overlap) while missing centroid [25, 9] and all room vertices!
  const house = makeBoxHouse(0, 0, 10, 10, 0)
  const scenery = {
    style,
    ground: { size: 120 },
    layout: {
      open: [
        { id: 'square', is: 'square' as const, outline: square },
        {
          id: 'cross-plaza',
          is: 'yard' as const,
          outline: [
            [21, 3],
            [23, 3],
            [23, 15],
            [21, 15],
          ] as P2[],
        },
      ],
      ways: [
        {
          name: 'High Street',
          is: 'street' as const,
          wide: 4,
          line: [
            [-62, 0],
            [62, 0],
          ] as P2[],
        },
      ],
      plots: [{ id: 'b1', way: 'high-street', at: [25, 9] as P2, rotation: 0, half: [5, 5] as P2, height: 0 }],
    },
    changes: { b1: { house, inPlot: true } },
  }
  const errors = checkScenery(scenery).filter((p) => p.severity === 'error')
  expect(errors.some((p) => p.message.includes('free land beside its way'))).toBe(true)
})

test('H4: a house at 5 m with a 0 m road across its front yard leaves the road open', async () => {
  // Building sits in rear half of plot (plot y in [10, 20], world y in [14, 24]), front yard spans world y in [4, 14].
  // Side Road at z = 0 crosses right through the front yard at world y = 8!
  // Its terrace lies under the house only, so it cannot bury Side Road.
  const house = makeBoxHouse(0, 10, 10, 20, 0.1)
  const scenery = {
    style,
    ground: { size: 160 },
    layout: {
      square,
      ways: [
        {
          name: 'High Street',
          is: 'street' as const,
          wide: 4,
          line: [
            [-82, 0],
            [15, 0],
            [82, 0],
          ] as P2[],
          levels: [0, 0, 0],
        },
        {
          name: 'Side Road',
          is: 'lane' as const,
          wide: 4,
          line: [
            [15, 0],
            [15, 8],
            [45, 8],
          ] as P2[],
          levels: [0, 0, 0],
        },
      ],
      plots: [{ id: 'b1', way: 'high-street', at: [30, 14] as P2, rotation: 0, half: [5, 10] as P2, height: 5 }],
    },
    changes: { b1: { house, inPlot: true } },
  }
  expect(checkScenery(scenery).filter((p) => p.severity === 'error')).toEqual([])
  const { grown } = await growScenery(scenery)
  for (const x of [22, 30, 38]) {
    expect(standAt(grown!, [x, 8])).toBeCloseTo(WAY, 2)
    expect(heightAt(grown!, [x, 8])).toBeLessThan(0.01)
  }
  expect(heightAt(grown!, [30, 19])).toBeCloseTo(5, 2)
})

test('flat hand-drawn layout keeps paved fronts and omits footprints; ungraded plot with height keeps rectangle rule', async () => {
  const house = makeBoxHouse(0, 10, 10, 20, 0.1)
  const baseWays = [
    {
      name: 'High Street',
      is: 'street' as const,
      wide: 4,
      line: [
        [-82, 0],
        [15, 0],
        [82, 0],
      ] as P2[],
    },
    {
      name: 'Side Road',
      is: 'lane' as const,
      wide: 4,
      line: [
        [15, 0],
        [15, 8],
        [45, 8],
      ] as P2[],
    },
  ]

  // 1. Flat ungraded plot at height 0: accepted by footprint, no `footprints`, keeps its 3 paved fronts.
  const flatScenery = {
    style,
    ground: { size: 160 },
    layout: {
      square,
      ways: baseWays,
      plots: [{ id: 'b1', way: 'high-street', at: [30, 14] as P2, rotation: 0, half: [5, 10] as P2, height: 0 }],
    },
    changes: { b1: { house, inPlot: true } },
  }
  expect(checkScenery(flatScenery).filter((p) => p.severity === 'error')).toEqual([])
  const { grown: flatGrown } = await growScenery(flatScenery)
  expect(flatGrown?.footprints).toBeUndefined()
  expect(flatGrown?.fronts).toHaveLength(3)

  // 2. Ungraded plot with non-zero height: rectangle must be clear (no terrace is drawn on ungraded ways).
  const raisedUngraded = {
    ...flatScenery,
    layout: {
      ...flatScenery.layout,
      plots: [{ id: 'b1', way: 'high-street', at: [30, 14] as P2, rotation: 0, half: [5, 10] as P2, height: 5 }],
    },
  }
  const errors = checkScenery(raisedUngraded).filter((p) => p.severity === 'error')
  expect(errors.some((p) => p.message.includes('free land beside its way'))).toBe(true)
})

test('graded footprint uses groundFloor (skipping cellars) and rejects houses with no usable ground outline', async () => {
  const baseWays = [
    {
      name: 'High Street',
      is: 'street' as const,
      wide: 4,
      line: [
        [-82, 0],
        [15, 0],
        [82, 0],
      ] as P2[],
      levels: [0, 0, 0],
    },
    {
      name: 'Side Road',
      is: 'lane' as const,
      wide: 4,
      line: [
        [15, 0],
        [15, 8],
        [45, 8],
      ] as P2[],
      levels: [0, 0, 0],
    },
  ]

  // House with a smaller cellar at elevation -3.1 before its ground floor: footprint follows groundFloor, not cellar.
  const withCellar = makeBoxHouse(0, 10, 10, 20, 0.1)
  const cellarFloor = makeBoxHouse(3, 14, 7, 18, 0.1).floors[0]!
  cellarFloor.id = 'cellar'
  cellarFloor.elevation = -3.1
  cellarFloor.rooms[0]!.id = 'rc'
  cellarFloor.walls.forEach((w) => (w.id += 'c'))
  withCellar.floors.unshift(cellarFloor)

  const cellarScenery = {
    style,
    ground: { size: 160 },
    layout: {
      square,
      ways: baseWays,
      plots: [{ id: 'b1', way: 'high-street', at: [30, 14] as P2, rotation: 0, half: [5, 10] as P2, height: 5 }],
    },
    changes: { b1: { house: withCellar, inPlot: true } },
  }
  expect(checkScenery(cellarScenery).filter((p) => p.severity === 'error')).toEqual([])
  const { grown } = await growScenery(cellarScenery)
  // Outside the small cellar [28..32, 18..22] but inside the ground floor [25..35, 14..24] (and at outer wall face 13.85):
  expect(heightAt(grown!, [26, 15])).toBeCloseTo(5, 2)
  expect(heightAt(grown!, [30, 13.85])).toBeCloseTo(5, 2)
  expect(heightAt(grown!, [30, 8])).toBeCloseTo(0, 2)

  // House whose groundFloor has no rooms and no exterior walls (only an upper floor): no usable ground outline -> rejected.
  const emptyGround = makeBoxHouse(0, 10, 10, 20, 0.1)
  const upper = structuredClone(emptyGround.floors[0]!)
  upper.id = 'upper'
  upper.rooms[0]!.id = 'ru'
  upper.walls.forEach((w) => (w.id += 'u'))
  emptyGround.floors[0]!.rooms = []
  emptyGround.floors[0]!.walls = []
  emptyGround.floors.push(upper)

  const emptyScenery = {
    ...cellarScenery,
    changes: { b1: { house: emptyGround, inPlot: true } },
  }
  const errors = checkScenery(emptyScenery).filter((p) => p.severity === 'error')
  expect(errors.some((p) => p.message.includes('free land beside its way'))).toBe(true)
})

test('H5: off-origin 0 m square with an unrelated 20 m edge road stays at 0 m elevation', async () => {
  const offSquare: P2[] = [
    [-35, -35],
    [-15, -35],
    [-15, -15],
    [-35, -15],
  ]
  const scenery = {
    style,
    ground: { size: 160 },
    outside: 'none' as const,
    trees: 0,
    layout: {
      open: [{ id: 'market', is: 'square' as const, outline: offSquare }],
      ways: [
        {
          name: 'Low Street',
          is: 'street' as const,
          wide: 4,
          line: [
            [-82, -25],
            [-25, -25],
          ] as P2[],
          levels: [0, 0],
        },
        {
          name: 'High Ridge',
          is: 'street' as const,
          wide: 4,
          through: true as const,
          line: [
            [82, 40],
            [20, 40],
          ] as P2[],
          levels: [20, 20],
        },
      ],
      plots: [],
    },
  }
  expect(checkScenery(scenery)).toEqual([])
  const { grown, problems } = await growScenery(scenery)
  expect(problems).toEqual([])
  // On the 0 m square at [-25, -25], standAt must be ~0.1 m (SQUARE), NOT 20 m!
  expect(standAt(grown!, [-25, -25])).toBeLessThan(0.5)
  expect(heightAt(grown!, [-25, -25])).toBeCloseTo(0, 2)
})

test('M4: non-tram rail ending 10 cm from a flat inPlot building edge is rejected', () => {
  // Plot & house cover world x in [20, 30], y in [4, 14].
  // Rail runs from [45, 9] to [30.1, 9] — endpoint stops 10 cm from building east wall (< gauge/2 + 1.2 = 1.92 m)!
  const house = makeBoxHouse(0, 0, 10, 10, 0)
  const scenery = {
    style,
    ground: { size: 120 },
    layout: {
      square,
      ways: [
        {
          name: 'High Street',
          is: 'street' as const,
          wide: 4,
          line: [
            [-62, 0],
            [62, 0],
          ] as P2[],
        },
      ],
      rails: [
        {
          id: 'spur',
          kind: 'rail' as const,
          line: [
            [50, 9],
            [30.1, 9],
          ] as P2[],
        },
      ],
      plots: [{ id: 'b1', way: 'high-street', at: [25, 9] as P2, rotation: 0, half: [5, 5] as P2, height: 0 }],
    },
    changes: { b1: { house, inPlot: true } },
  }
  const errors = checkScenery(scenery).filter((p) => p.severity === 'error')
  expect(errors.some((p) => p.message.includes('free land beside its way'))).toBe(true)
})

test('M5: wholly outside road [55, 20]..[55, 42] on 100 m ground is rejected', () => {
  const scenery = {
    style,
    ground: { size: 100 },
    layout: {
      square,
      ways: [
        {
          name: 'Main Road',
          is: 'street' as const,
          wide: 4,
          line: [
            [-52, 0],
            [52, 0],
          ] as P2[],
        },
        {
          name: 'Outside Way',
          is: 'street' as const,
          wide: 4,
          through: true as const,
          line: [
            [55, 20],
            [55, 42],
          ] as P2[],
        },
      ],
    },
  }
  const errors = checkScenery(scenery).filter((p) => p.severity === 'error')
  expect(errors.some((p) => JSON.stringify(p.path) === JSON.stringify(['layout', 'ways', 1, 'line']))).toBe(true)
})

test('M8 & M9: plaza walking distances, factsOf at:"square", and open-place district-change consistency', () => {
  const open = [
    { id: 'market', is: 'square' as const, outline: square },
    {
      id: 'east-yard',
      is: 'yard' as const,
      outline: [
        [30, -6],
        [44, -6],
        [44, 6],
        [30, 6],
      ] as P2[],
    },
  ]
  const ways: Way[] = [
    {
      id: 'broad',
      name: 'Broad',
      is: 'street',
      wide: 6,
      line: [
        [-62, 0],
        [-10, 0],
        [10, 0],
        [62, 0],
      ],
    },
  ]
  const walks = walksFrom(square, ways, open)
  const atMarket = { id: 'p-market', way: 'market', at: [0, 14] as P2, rotation: 0, half: [4, 4] as P2, height: 0 }
  const atEastYard = { id: 'p-yard', way: 'east-yard', at: [37, 12] as P2, rotation: 0, half: [4, 4] as P2, height: 0 }
  const atUndefined = { id: 'p-undef', at: [0, 14] as P2, rotation: 0, half: [4, 4] as P2, height: 0 }
  // M8: plot.way === open[0].id matches undefined (0 m), secondary open place gets finite walking distance via street.
  expect(walks.far(atMarket)).toBe(0)
  expect(walks.far(atMarket)).toBe(walks.far(atUndefined))
  expect(Number.isFinite(walks.far(atEastYard))).toBe(true)
  expect(walks.far(atEastYard)).toBeGreaterThan(15)
  expect(walks.far(atEastYard)).toBeLessThan(35)

  // M8: factsOf reports at: 'square' and edges.front: 'square' for plaza-fronting plots.
  const scenery = {
    version: 0 as const,
    seed: 1,
    style,
    ground: { size: 120 },
    layout: {
      open,
      ways: [
        {
          name: 'Broad',
          is: 'street' as const,
          wide: 6,
          line: [
            [-62, 0],
            [62, 0],
          ] as P2[],
        },
      ],
      plots: [atMarket, atEastYard],
    },
    changes: { market: 'none' as const },
  }
  const builtLayout = layoutOf(scenery, ROOM, undefined, () => ROOM)
  expect(factsOf(atMarket, builtLayout).at).toBe('square')
  expect(factsOf(atMarket, builtLayout).edges.front).toBe('square')
  expect(factsOf(atEastYard, builtLayout).at).toBe('square')

  // M9: changes: { market: 'none' } must NOT suppress plots fronting open place 'market' (matches check.ts).
  expect(isOpen(scenery, atMarket)).toBe(true)
  expect(toldOf(scenery, atMarket)).toEqual([])
  expect(checkScenery(scenery).some((p) => p.severity === 'warning' && p.message.includes('changes "market"'))).toBe(
    true,
  )
})

test('M10: off-origin square anchors its well/fountain and old linden inside paving', async () => {
  const offSquare: P2[] = [
    [20, 20],
    [40, 20],
    [40, 40],
    [20, 40],
  ]
  const scenery = {
    style,
    seed: 2,
    ground: { size: 140 },
    layout: {
      open: [{ id: 'north-plaza', is: 'square' as const, outline: offSquare }],
      ways: [
        {
          name: 'Plaza Avenue',
          is: 'street' as const,
          wide: 6,
          line: [
            [-72, 20],
            [72, 20],
          ] as P2[],
        },
      ],
      plots: [],
    },
  }
  expect(checkScenery(scenery)).toEqual([])
  const { grown, problems } = await growScenery(scenery)
  expect(problems).toEqual([])
  // Old linden must be inside offSquare (at [32.5, 31.5]), NOT at [2.5, 1.5]!
  const oldTree = grown!.trees.find((t) => pointInPolygon(t.at, offSquare))
  expect(oldTree).toBeDefined()
  expect(oldTree!.at).toEqual([32.5, 31.5])
  // Well/fountain must also be inside offSquare, NOT at [0, 0]!
  const squareThing = grown!.outside!.things.find((t) => t.id === 'well' || t.id === 'fountain')
  expect(squareThing).toBeDefined()
  expect(pointInPolygon(squareThing!.at, offSquare)).toBe(true)
})

test('M11: out-of-bounds secondary open place is rejected by checkScenery', () => {
  const scenery = {
    style,
    ground: { size: 100 },
    layout: {
      open: [
        { id: 'square', is: 'square' as const, outline: square },
        {
          id: 'far-green',
          is: 'green' as const,
          outline: [
            [45, 45],
            [60, 45],
            [60, 60],
            [45, 60],
          ] as P2[],
        },
      ],
      ways: [
        {
          name: 'Main Road',
          is: 'street' as const,
          wide: 4,
          line: [
            [-52, 0],
            [52, 0],
          ] as P2[],
        },
      ],
    },
  }
  const errors = checkScenery(scenery).filter((p) => p.severity === 'error')
  expect(errors.some((p) => JSON.stringify(p.path) === JSON.stringify(['layout', 'open', 1, 'outline']))).toBe(true)
})

const freePlot = (id: string, at: P2, height = 0): Plot => ({ id, at, half: [5, 5], height, rotation: 0, free: true })
function boxChange() {
  const house = makeBoxHouse(0.15, 0.15, 9.85, 9.85)
  house.roofs[0]!.surface = 'concrete'
  return { inPlot: true as const, house }
}
function drawnFree(...plots: Plot[]): Scenery {
  return {
    style,
    trees: 0,
    outside: 'none',
    layout: {
      square,
      ways: [
        {
          name: 'Broad',
          line: [
            [-172, 0],
            [172, 0],
          ],
        },
      ],
      plots,
      houses: 0,
    },
    changes: Object.fromEntries(plots.filter((p) => p.free).map((p) => [p.id, boxChange()])),
  }
}

test('free plots need a finished house in plot coordinates and an id of their own', async () => {
  const plot = freePlot('hall', [30, 0])
  const s = drawnFree(plot)
  expect(checkScenery({ ...s, changes: {} })[0]).toMatchObject({ code: 'free-house', id: 'hall', severity: 'error' })
  expect(checkScenery({ ...s, changes: { hall: { house: boxChange().house } } })[0]?.code).toBe('free-house')
  expect(checkScenery(drawnFree({ ...plot, way: 'broad' }))[0]?.field).toBe('way')
  expect(checkScenery(drawnFree({ ...plot, id: 'broad-lamp-1' }))[0]?.field).toBe('id')
  expect(checkScenery(drawnFree({ ...plot, at: [168, 0] }))[0]?.code).toBe('bounds')
  const gone = await growScenery({ ...s, changes: { hall: 'none' } })
  expect(gone.problems).toEqual([])
  expect(gone.grown?.houses).toEqual([])
  expect(gone.grown?.regions).toBeUndefined()
})

test('the ordinary plot keeps its garden and its place in the count in either order', async () => {
  const ordinary: Plot = { id: 'home', at: [35, 13], half: [8, 9], rotation: 0, height: 0, way: 'broad' }
  const free = freePlot('hall', [40, 24])
  for (const plots of [
    [ordinary, free],
    [free, ordinary],
  ]) {
    const s = drawnFree(...plots)
    expect(checkScenery(s)).toContainEqual(
      expect.objectContaining({
        severity: 'error',
        id: 'home',
        other: 'hall',
        path: ['layout', 'plots', plots.indexOf(ordinary), 'at'],
      }),
    )
    const apart = drawnFree(...plots.map((p) => (p === free ? { ...p, at: [40, 30] as P2 } : p)))
    const layout = apart.layout as { houses: number }
    layout.houses = 1
    const { grown, problems } = await growScenery(apart)
    expect(problems).toEqual([])
    expect(grown?.houses.map((h) => h.id)).toEqual(['home', 'hall'])
    expect(grown?.layout?.houses).toBe(1)
  }
})

test('a court stays open and has no masonry on the seams', async () => {
  const s = drawnFree(freePlot('court', [25, 25]))
  const house = s.changes!.court!
  if (house === 'none') throw Error()
  const floor = house.house!.floors[0]!
  floor.walls = []
  floor.rooms = [
    [0, 0, 10, 2],
    [0, 8, 10, 10],
    [0, 1, 2, 9],
    [8, 1, 10, 9],
  ].map(([x, y, u, v], i) => ({
    ...floor.rooms[0]!,
    id: 'room-' + i,
    outline: [
      [x!, y!],
      [u!, y!],
      [u!, v!],
      [x!, v!],
    ] as P2[],
  }))
  const { grown, problems } = await growScenery(s)
  expect(problems).toEqual([])
  const regions = grown!.regions!
  expect(regionAt(regions, [25, 25])).toBeUndefined()
  expect(regionAt(regions, [21, 25])?.area).toBeCloseTo(64)
  expect(regions[0]!.edges.reduce((n, edge) => n + lengthOf(edge), 0)).toBeCloseTo(64)
})

test('a moved shell takes only what stands on the ground, also after freezing', async () => {
  const plot = freePlot('hall', [31, 10])
  plot.half = [120, 5]
  const s = drawnFree(plot)
  const house = boxChange().house
  house.roofs = []
  house.floors[0]!.walls = []
  house.floors[0]!.rooms = []
  house.objects = [
    {
      id: 'body',
      type: 'custom',
      solid: false,
      position: [120, 5],
      rotation: 0,
      parts: [
        { shape: 'box', size: [6, 2, 4], at: [0, 0, 0], surface: 'brick' },
        { shape: 'box', size: [9, 9, 2], at: [0, 0, 4], surface: 'brick' },
      ],
    },
  ]
  s.changes = { hall: { house, inPlot: true, changes: { body: { position: [120, -5], rotation: 90 } } } }
  const { grown, problems } = await growScenery(s)
  expect(problems).toMatchObject([{ code: 'free-crossing', severity: 'warning', id: 'hall', other: 'broad' }])
  expect(grown!.regions![0]!.bounds).toEqual([30, -3, 32, 3])
  expect(grown!.houses[0]!.house.objects[0]!.rotation).toBe(90)
  const again = await growScenery({ ...freezeScenery(s, grown!), layout: freezeLayout(grown!) })
  expect(again.grown?.regions).toEqual(grown!.regions)
  expect(again.grown?.houses).toEqual(grown!.houses)
  expect(again.grown?.plots[0]?.free).toBe(true)
  house.objects[0]!.lift = 0.5
  expect(checkScenery(s)[0]?.code).toBe('free-ground')
})

test('unequal neighbours can share a wall and warn only beyond half a metre', async () => {
  for (const depth of [0, 0.5, 0.51]) {
    const s = drawnFree(freePlot('east', [40 - depth, 20], 5), freePlot('west', [30, 20], 1))
    const { grown, problems } = await growScenery(s)
    expect(problems.map((p) => p.code)).toEqual(depth > 0.5 ? ['free-overlap'] : [])
    expect(grown?.houses.map((h) => h.height)).toEqual([1, 5])
    expect(grown?.regions?.map((r) => r.area)).toEqual([100, 100])
  }
})

test('centre lines warn, a reserved site and a bridge landing give errors', () => {
  const s = drawnFree(freePlot('hall', [40, 30]))
  const layout = {
    square,
    ways: [
      {
        name: 'Broad',
        line: [
          [-172, 0],
          [172, 0],
        ],
      },
    ],
    plots: [freePlot('hall', [40, 30])],
    rails: [
      {
        id: 'rail',
        line: [
          [10, 30],
          [60, 30],
        ],
      },
    ],
    canals: [
      {
        id: 'cut',
        wide: 8,
        line: [
          [40, -50],
          [40, 50],
        ],
      },
    ],
  }
  const warnings = checkScenery({ ...s, layout }).filter((p) => p.code === 'free-crossing')
  expect(warnings.map((p) => p.other)).toEqual(['rail', 'cut'])
  const site = { id: 'keep', is: 'quay', at: [40, 30], half: [2, 2], rotation: 0 }
  expect(checkScenery({ ...s, layout: { ...layout, sites: [site] } })).toContainEqual(
    expect.objectContaining({ id: 'keep', other: 'hall', severity: 'error' }),
  )
  expect(checkScenery({ ...s, layout: { ...layout, plots: [freePlot('hall', [47, 0])] } })).toContainEqual(
    expect.objectContaining({ code: 'bridge-space', other: 'hall', severity: 'error' }),
  )
})

function cutPlaces() {
  const place = (plots: Plot[], levels?: number[], stairs = false) => {
    const scenery = drawnFree(...plots)
    return {
      ...scenery,
      ground: { size: 120 },
      layout: {
        square,
        houses: 0,
        plots,
        ways: [
          {
            name: 'Hill',
            wide: 6,
            line: [
              [-62, 0],
              [0, 0],
              [62, 0],
            ] as P2[],
            ...(levels && { levels }),
            ...(stairs && { is: 'stairs' as const }),
          },
        ],
      },
    }
  }
  const slope = [0, 5, 11]
  const bank = place([{ ...freePlot('corner', [45, 22], 1), rotation: 23 }])
  return {
    road: place([{ ...freePlot('low', [22, 0], 5.8), rotation: 17 }], slope),
    canal: {
      ...bank,
      layout: {
        ...bank.layout,
        canals: [
          {
            id: 'cut',
            wide: 10,
            line: [
              [35, -52],
              [35, 52],
            ] as P2[],
          },
        ],
      },
    },
    square: place([{ ...freePlot('hall', [1, 0]), rotation: -13 }]),
    row: place(
      [freePlot('west', [12, 10], 6), freePlot('middle', [22, 10], 7.5), freePlot('east', [32, 10], 9)],
      slope,
    ),
    stairs: place([{ ...freePlot('low', [23, 0], 6), rotation: 13 }], slope, true),
  }
}

for (const [name, scenery] of Object.entries(cutPlaces()))
  test(`free ground cuts the ${name} without moving the hill`, async () => {
    const { grown, problems } = await growScenery(scenery)
    expect(problems.filter((p) => p.severity === 'error')).toEqual([])
    const bare = await growScenery({ ...scenery, changes: {}, layout: { ...scenery.layout, plots: [] } })
    expect(grown!.ground.heights).toEqual(bare.grown!.ground.heights)
    const lib = new MaterialLibrary()
    const land = atOnce(landSteps(grown!, lib))
    const outside = atOnce(gardensAndFields(grown!, lib)).children as THREE.Mesh[]
    const masonry = land.find((mesh) => mesh.name === 'foundations')!.geometry.getAttribute('position')
    for (const plot of grown!.plots) {
      for (const high of [heightAt, landAt, standAt]) expect(high(grown!, plot.at)).toBe(plot.height)
      // An independent triangle/box intersection in the room's own coordinates, allowing for Float32 positions.
      const prism = new THREE.Box3(
        new THREE.Vector3(-4.99998, -4.99998, -100),
        new THREE.Vector3(4.99998, 4.99998, 100),
      )
      let intrusions = 0
      for (const { geometry, name } of [...land, ...outside]) {
        if (name === 'foundations') continue
        const pos = geometry.getAttribute('position')
        const at = (i: number) => {
          const k = geometry.index?.getX(i) ?? i
          const local = seenFrom(plot, [pos.getX(k), -pos.getZ(k)])
          return new THREE.Vector3(...local, pos.getY(k))
        }
        for (let i = 0; i < (geometry.index ?? pos).count; i += 3)
          if (prism.intersectsTriangle(new THREE.Triangle(at(i), at(i + 1), at(i + 2)))) intrusions++
      }
      expect(intrusions).toBe(0)
      const house = grown!.houses.find((h) => h.id === plot.id)!.house
      const shell = atOnce(shellSteps(house, lib, true))
      expect(new THREE.Box3().setFromObject(shell).min.y).toBeCloseTo(0, 5)
      for (const corner of corners(plot)) {
        const levels: number[] = []
        for (let i = 0; i < masonry.count; i++)
          if (Math.abs(masonry.getX(i) - corner[0]) < 1e-5 && Math.abs(masonry.getZ(i) + corner[1]) < 1e-5)
            levels.push(masonry.getY(i))
        expect(Math.min(...levels)).toBeLessThan(Math.min(...grown!.ground.heights) - 0.3)
        expect(levels.some((z) => Math.abs(z - plot.height) < 1e-5)).toBe(true)
      }
    }
  })

test('the smallest free ground wins and a walk cannot enter it on flat land', async () => {
  const s = drawnFree(freePlot('big', [0, 0], 4), freePlot('small', [0, 0], 1))
  s.changes!.small = { house: makeBoxHouse(3, 3, 7, 7), inPlot: true }
  const { grown } = await growScenery(s)
  expect(standAt(grown!, [0, 0])).toBe(1)
  expect(standAt(grown!, [3, 0])).toBe(4)
  const walk = new Walk(grown!)
  walk.goTo([0, 0])
  walk.step(60, { ahead: 0, turn: 0, aside: 0 })
  expect(walk.eyes[0]).toBeLessThanOrEqual(-5.4)
})

test('free ground follows a house when the same builder moves and lifts it', async () => {
  const builder = new SceneryBuilder(new MaterialLibrary())
  const s = cutPlaces().square
  for (const [east, height] of [
    [1, 0],
    [16, 0],
    [16, 3],
  ] as const) {
    s.layout.plots = [freePlot('hall', [east, 0], height)]
    const { grown } = await growScenery(s)
    const built = await builder.build(grown!)
    const box = new THREE.Box3().setFromObject(built.group.getObjectByName('foundations')!)
    expect(box.min.x).toBeCloseTo(east - 5)
    expect(box.max.y).toBeCloseTo(height)
    built.dispose()
  }
}, 30_000)

test('a walk can start farther along a way when a free house covers its beginning', async () => {
  const s = cutPlaces().square
  s.layout.plots = [freePlot('hall', [0, 0])]
  s.layout.ways[0]!.line = [
    [0, 0],
    [4, 0],
    [62, 0],
  ]
  const { grown } = await growScenery(s)
  expect(new Walk(grown!).eyes[0]).toBeGreaterThanOrEqual(5.4)
})

test('free houses keep their ground without taking a street, a garden or the square', async () => {
  const s = drawnFree(freePlot('east', [42, 0]), freePlot('middle', [0, 0]))
  s.outside = { lamps: true, gardens: 'mixed', cars: 8 }
  s.trees = 30
  const { grown: g, problems } = await growScenery(s)
  expect(problems.filter((p) => p.severity === 'error')).toEqual([])
  expect(g!.outside!.gardens).toEqual([])
  expect(g!.outside!.things.some((t) => t.id.includes('lamp-'))).toBe(true)
  for (const thing of [...g!.trees, ...g!.outside!.things]) expect(regionAt(g!.regions, thing.at)).toBeUndefined()
  const topology = sceneryTopology(g!)
  expect(topology.places.filter((p) => p.kind === 'house').map((p) => p.name)).toEqual(['middle', 'east'])
  expect(topology.places.find((p) => p.kind === 'square')?.houses ?? 0).toBe(0)
  expect(topology.ways[0]!.houses).toBe(0)
  expect(
    growthOrder(g!)
      .slice(0, 2)
      .map((step) => step.id),
  ).toEqual(['middle', 'east'])
  expect(describeScenery(g!)).toContain('Houses on their own ground: middle, east.')
})

test('the demo sees the top of a tower and picking sees the walls in the large plot', async () => {
  const plot = freePlot('tower', [30, 0])
  plot.half = [30, 5]
  const s = drawnFree(plot)
  const { grown: g } = await growScenery(s)
  expect(plotAt(g!, [5, 0])?.id).toBe('tower')
  expect(plotAt(g!, [30, 0])).toBeUndefined()
  const house = g!.houses[0]!.house
  const ids = new Set(['tower'])
  const low = overview(g!, ids, 45, 1.5)
  house.objects.push({
    id: 'spire',
    type: 'custom',
    position: [5, 5],
    rotation: 0,
    parts: [{ shape: 'box', size: [1, 1, 145], surface: 'brick' }],
  })
  const high = overview(g!, ids, 45, 1.5)
  expect(high.at[2]).toBeGreaterThan(low.at[2] + 50)
  s.changes!.tower = 'none'
  expect(plotAt((await growScenery(s)).grown!, [5, 0])).toBeUndefined()
})

test('a free house under two roofs has light panes in the street view and keeps its openings', () => {
  const house = boxChange().house
  const roof = house.roofs[0]!
  house.roofs = [
    { ...roof, rect: [0, 0, 5, 10] },
    { ...roof, id: 'other', rect: [5, 0, 10, 10] },
  ]
  const wall = house.floors[0]!.walls[0]!
  wall.openings.push({ id: 'window', type: 'window', at: 2, width: 1, height: 1, sill: 1 })
  const before = structuredClone(house)
  const shell = atOnce(shellSteps(house, new MaterialLibrary(), true))
  expect(shell.children.some((o) => o instanceof THREE.Mesh && o.geometry.hasAttribute('pane'))).toBe(true)
  expect(house).toEqual(before)
})

test('free house edits report the original paths and restore a failed piece', async () => {
  const s = drawnFree(freePlot('hall', [30, 25]))
  const change = boxChange()
  change.house.objects.push({
    id: 'couch',
    type: 'custom',
    from: 'sofa',
    floor: 'ground',
    position: [5, 5],
    rotation: 0,
  })
  s.changes!.hall = change
  const before = await growScenery(s)
  expect(before.problems).toEqual([])
  expect(before.grown?.houses[0]?.house.objects[0]?.parts?.length).toBeGreaterThan(0)
  s.changes!.hall = { ...change, changes: { couch: { options: { width: 99 } }, missing: 'none' } }
  const { grown, problems } = await growScenery(s)
  expect(problems.map((p) => p.path)).toContainEqual(['changes', 'hall', 'changes', 'missing'])
  expect(problems.map((p) => p.path)).toContainEqual(['changes', 'hall', 'changes', 'couch'])
  expect(grown!.houses).toEqual(before.grown!.houses)
})

test('free house edits cannot remove the last outside wall', async () => {
  const s = drawnFree(freePlot('hall', [30, 25]))
  const change = boxChange()
  change.house.roofs = []
  const floor = change.house.floors[0]!
  floor.rooms = []
  floor.walls.splice(1)
  s.changes!.hall = { ...change, changes: { w1: 'none' } }
  const { grown, problems } = await growScenery(s)
  expect(problems).toMatchObject([
    {
      severity: 'warning',
      path: ['changes', 'hall', 'changes', 'w1'],
      message: expect.stringContaining('no outer walls'),
    },
  ])
  expect(grown?.houses[0]?.house.floors[0]?.walls).toEqual(floor.walls)
})

test('free house edits cannot move an object when its look is rejected', async () => {
  const s = drawnFree(freePlot('hall', [30, 25]))
  const change = boxChange()
  change.house.objects.push({ id: 'seat', type: 'chair', position: [5, 5], rotation: 0, floor: 'ground' })
  s.changes!.hall = { ...change, changes: { seat: { position: [2, 3], look: {} } } }
  const { grown, problems } = await growScenery(s)
  expect(grown?.houses[0]?.house.objects[0]?.position).toEqual([5, 5])
  expect(problems).toMatchObject([
    { path: ['changes', 'hall', 'changes', 'seat'], message: expect.stringContaining('look') },
  ])
})

test('suppressed free plots leave street lamps and paths as in the empty drawing', async () => {
  const outside = { lamps: true }
  const empty = await growScenery({ ...drawnFree(), outside })
  const gone = await growScenery({ ...drawnFree(freePlot('hall', [30, 25])), outside, changes: { hall: 'none' } })
  expect(gone.grown?.paths).toEqual(empty.grown?.paths)
  expect(gone.grown?.outside?.things.map((t) => t.id)).toEqual(empty.grown?.outside?.things.map((t) => t.id))
})

for (const kind of ['lamp', 'signpost'])
  test(`a ${kind} gives way to the two metres in front of a free side door`, async () => {
    const plot = freePlot('hall', [30, 25])
    const s = drawnFree(plot)
    s.outside = { lamps: true }
    const things = async () =>
      (await growScenery(s)).grown!.outside!.things.filter((t) => t.id.startsWith('broad-' + kind))
    const {
      at: [x, y],
    } = (await things()).find((t) => Math.abs(t.at[0]) < 100)!
    // Turn the house so the east wall faces the street.
    plot.rotation = y > 0 ? -90 : 90
    plot.at = [x, y + Math.sign(y) * 6.8]
    const change = boxChange()
    s.changes!.hall = change
    expect((await things()).some((t) => t.at[0] === x && t.at[1] === y)).toBe(true)
    change.house.floors[0]!.walls[1]!.openings.push({
      id: 'side',
      type: 'glassdoor',
      at: 4.85,
      width: 1.2,
      sill: 0,
      height: 2,
    })
    expect((await things()).some((t) => t.at[0] === x && t.at[1] === y)).toBe(false)
  })

test('light openings follow their own outside face and roof, with two sliding leaves on a wide glass door', () => {
  const house = boxChange().house
  const roof = house.roofs[0]!
  house.roofs = [
    { ...roof, rect: [0, 0, 4, 10] },
    { ...roof, id: 'low', rect: [4, 0, 10, 10], eaves: 2 },
  ]
  const floor = house.floors[0]!
  // The room behind the door stops short of the wall midpoint.
  floor.rooms[0]!.outline = [
    [0, 0],
    [4, 0],
    [4, 10],
    [0, 10],
  ]
  const wall = floor.walls[0]!
  wall.openings = [
    { id: 'entrance', type: 'glassdoor', at: 2, width: 1.6, height: 2.2, sill: 0 },
    { id: 'window', type: 'window', at: 7, width: 1, height: 1.8, sill: 0.9 },
  ]
  const shell = atOnce(shellSteps(house, new MaterialLibrary(), true))
  const meshes = shell.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh)
  const door = meshes.find((m) => m.geometry.hasAttribute('pane'))!.geometry
  expect(door.getAttribute('normal').getZ(0)).toBe(1)
  expect(door.getAttribute('pane').getZ(0)).toBe(2)
  const heights = meshes.flatMap((m) => {
    const p = m.geometry.getAttribute('position')
    return Array.from({ length: p.count }, (_, i) => i)
      .filter((i) => p.getX(i) > 6 && p.getX(i) < 8 && p.getZ(i) > 0.01)
      .map((i) => p.getY(i))
  })
  expect(Math.max(...heights)).toBeCloseTo(1.95)
})

test('free house edits still overlay a room look from a file', async () => {
  const s = drawnFree(freePlot('hall', [30, 25]))
  const change = boxChange()
  change.house.floors[0]!.rooms[0]!.look = 'room.look.json'
  const outline: P2[] = [
    [0, 0],
    [12, 0],
    [12, 10],
    [0, 10],
  ]
  s.changes!.hall = { ...change, changes: { r1: { outline, look: { values: { metal: 'dark' } } } } }
  const { grown, problems } = await growScenery(s, { read: () => '{"values":{"wood":"oak"}}' })
  expect(problems).toEqual([])
  expect(grown!.regions![0]!.bounds[2]).toBe(37)
  expect(grown!.houses[0]!.house.floors[0]!.rooms[0]!.look).toMatchObject({ values: { wood: 'oak', metal: 'dark' } })
})
