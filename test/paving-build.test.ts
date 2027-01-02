import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { BladeMaterial } from '../src/build/blades.js'
import { after } from '../src/build/scenery/paving.js'
import { MaterialLibrary, SceneryBuilder } from '../src/build/index.js'
import { coverOf, landSteps } from '../src/build/scenery/land.js'
import { gardensAndFields } from '../src/build/scenery/outside.js'
import { rect } from '../src/house/clipping.js'
import type { P2 } from '../src/house/schema.js'
import { growScenery, type Grown, pavingAt, standAt, type Way } from '../src/scenery/index.js'
import { pavingOf } from '../src/scenery/paving.js'
import { rootAt } from '../src/scenery/stand.js'
import { atOnce } from '../src/steps.js'

const lib = new MaterialLibrary()
const road: Way = {
  id: 'bend',
  name: 'Bend',
  line: [
    [-30, 0],
    [0, 0],
    [20, 20],
  ],
  wide: 4,
  walk: 8,
  surface: 'asphalt',
  is: 'street',
  until: 'bend',
  levels: [0, 3, 3 + 2 * Math.SQRT2],
}
function place(): Grown {
  const g: Grown = {
    ground: { size: 100, count: 2, heights: [0, 0, 0, 2, 2, 2, 8, 8, 8] },
    seed: 1,
    style: 'fachwerk',
    houses: [],
    plots: [],
    ways: [road],
    square: rect(40, 40, 44, 44),
    layout: { houses: 0, open: [], ways: [] },
    trees: [],
  }
  g.paving = pavingOf(g)
  return g
}
const down = ([x, y]: P2) => new THREE.Raycaster(new THREE.Vector3(x, 50, -y), new THREE.Vector3(0, -1, 0))

test('the drawn slope agrees with a walker, with no land or front underneath', () => {
  const g = place()
  const land = atOnce(landSteps(g, lib))
  const streets = land.filter((m) => m.name === 'paving')
  expect(new Set(streets.map((m) => m.material)).size).toBe(streets.length)
  expect(coverOf(g, () => 1)([-20, 6, 0])).toBeLessThan(0)
  for (const p of [
    [-21, 0],
    [-13, 3],
    [-13, 2.1],
    [-13, 2.18],
    [1, -3],
    [9, 9],
    [7, 13],
  ] as P2[]) {
    const hits = down(p).intersectObjects(land)
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every((hit) => hit.object.name === 'paving')).toBe(true)
    expect(Math.abs(hits[0]!.point.y - standAt(g, p))).toBeLessThan(0.004)
    expect(rootAt(g, p)).toBeCloseTo(standAt(g, p), 6)
    expect(hits[0]!.uv!.x).toBeCloseTo(p[0], 4)
    expect(hits[0]!.uv!.y).toBeCloseTo(p[1], 4)
  }
  const kerb = down([-13, 2.1]).intersectObjects(streets)[0]!
  expect(kerb.object).not.toBe(down([-13, 2.18]).intersectObjects(streets)[0]!.object)
  for (const levels of [undefined, [2, 2, 3] as [number, number, number]]) {
    g.fronts = [{ at: [-16, 9], rotation: 0, half: [3, 3], levels }]
    const fronts = atOnce(gardensAndFields(g, lib))
    expect(down([-16, 8]).intersectObject(fronts)).toHaveLength(0)
    expect(down([-16, 11]).intersectObject(fronts).length).toBeGreaterThan(0)
  }
})

test('masonry faces the lower side and changes sides at the crossing', () => {
  const g = place()
  g.ground.heights = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  g.ways = [
    {
      ...road,
      line: [
        [-30, 0],
        [30, 0],
      ],
      levels: [-3, 3],
    },
  ]
  g.paving = pavingOf(g)
  const meshes = atOnce(landSteps(g, lib)).filter((m) => m.name === 'paving')
  const hit = (x: number, side: number) =>
    new THREE.Raycaster(
      new THREE.Vector3(x, 0.05 * side, -10 - side),
      new THREE.Vector3(0, 0, side),
      0,
      1.1,
    ).intersectObjects(meshes)
  expect(hit(15, 1).length).toBeGreaterThan(0)
  expect(hit(-15, -1).length).toBeGreaterThan(0)
  expect(hit(-15, 1)).toHaveLength(0)
  expect(hit(15, -1)).toHaveLength(0)
})

test('the kept land and grass follow a change to paving even if the ways have not moved', async () => {
  const { grown, problems } = await growScenery({
    style: 'fachwerk',
    ground: { size: 160 },
    layout: {
      square: rect(-9, -9, 9, 9),
      houses: 0,
      ways: [
        {
          name: 'Long',
          is: 'street',
          line: [
            [0, 0],
            [64, 0],
          ],
          walk: 1,
        },
      ],
    },
    outside: 'none',
    trees: 0,
  })
  expect(problems).toEqual([])
  const g = grown!
  const builder = new SceneryBuilder(lib)
  for (const walk of [1, 8, 1]) {
    const paving = pavingOf({ ...g, ways: [{ ...g.ways[0]!, walk }] })
    const made = await builder.build({ ...g, paving })
    const p: P2 = [40, 7]
    const top = down(p).intersectObjects(made.group.children.filter((o) => o.name === 'paving'))
    expect(top.length > 0).toBe(walk === 8)
    const grass = made.group.children.find(
      (m) => m instanceof THREE.Mesh && m.material instanceof BladeMaterial,
    ) as THREE.Mesh<THREE.BufferGeometry, BladeMaterial>
    const { field, place } = grass.material
    const { width, height, data } = field!.image as { width: number; height: number; data: Uint8Array }
    const i = Math.floor(((p[0] - place.x) / place.z) * width),
      j = Math.floor(((place.y + p[1]) / place.w) * height)
    expect(data[j * width + i]! < 128).toBe(walk === 8)
    made.dispose()
  }
})

test('groves and garden borders stay off a wide walk', async () => {
  const { grown, problems } = await growScenery({
    style: 'fachwerk',
    ground: { size: 160 },
    trees: 60,
    layout: {
      square: rect(-10, -10, 10, 10),
      frontage: 'garden',
      houses: 5,
      ways: [
        {
          name: 'Long',
          is: 'street',
          line: [
            [0, 0],
            [78, 0],
          ],
          wide: 6,
          walk: 8,
        },
      ],
    },
  })
  expect(problems).toEqual([])
  const { paving, trees, outside } = grown!
  expect(trees.length).toBeGreaterThan(0)
  for (const tree of trees) if (!tree.way) expect(pavingAt(paving, tree.at)).toBeUndefined()
  for (const garden of outside!.gardens)
    for (const p of garden.border?.lines.flat() ?? []) expect(pavingAt(paving, p)).toBeUndefined()
})

test('a crossing footpath stops at the pavement on flat and graded ground', () => {
  for (const levels of [undefined, [0, 0]]) {
    const g = place()
    g.ways = [
      {
        ...road,
        line: [
          [-25, 0],
          [25, 0],
        ],
        walk: 2,
        levels,
      },
      {
        ...road,
        id: 'path',
        line: [
          [0, -25],
          [0, 25],
        ],
        wide: 2,
        walk: undefined,
        is: 'footpath',
        surface: 'sand',
        levels,
      },
    ]
    g.ground.heights.fill(0)
    g.paving = pavingOf(g)
    const land = atOnce(landSteps(g, lib))
    for (const p of [
      [0.25, 1],
      [0.25, 3],
    ] as P2[]) {
      const hits = down(p).intersectObjects(land)
      expect(hits.length).toBeGreaterThan(0)
      expect(hits.every((hit) => hit.object.name === 'paving')).toBe(true)
    }
    expect(
      down([0.25, 8])
        .intersectObjects(land)
        .some((h) => h.object.name !== 'paving'),
    ).toBe(true)
  }
})

test('two footpath surfaces meeting beside a road leave a single top face', () => {
  const g = place()
  g.ground.heights.fill(0)
  const path: Way = {
    ...road,
    is: 'footpath',
    wide: 2,
    walk: undefined,
    levels: undefined,
    surface: 'concrete',
    line: [
      [-10, 12],
      [10, 12],
    ],
  }
  g.ways = [
    path,
    {
      ...path,
      id: 'other',
      surface: 'asphalt',
      line: [
        [0, 5],
        [0, 18],
      ],
    },
  ]
  g.paving = pavingOf(g)
  const land = atOnce(landSteps(g, lib))
  for (const p of [
    [0.31, 12.22],
    [-6.25, 12.22],
    [0.31, 16.4],
  ] as P2[]) {
    expect(
      down(p)
        .intersectObjects(land)
        .filter((hit) => hit.point.y > 0.05),
    ).toHaveLength(1)
  }
})

test('the edge at a square has only the face between the two heights', () => {
  for (const kerb of [0.04, 0.12]) {
    const g = place()
    g.ground.heights.fill(0)
    g.ways = [
      {
        ...road,
        line: [
          [-25, 0],
          [25, 0],
        ],
        levels: undefined,
        walk: 3,
        kerb,
      },
    ]
    g.layout!.open = [{ id: 'market', is: 'square', outline: rect(-7, 4, 7, 14) }]
    g.paving = pavingOf(g)
    expect(g.paving.kerbs.some((edge) => edge.a[1] > 2.01)).toBe(false)
    const streets = atOnce(landSteps(g, lib)).filter((m) => m.name === 'paving')
    const face = (z: number) =>
      new THREE.Raycaster(new THREE.Vector3(0.41, z, -6), new THREE.Vector3(0, 0, 1), 0, 2.1).intersectObjects(streets)
    expect(face(0.09)).toHaveLength(0)
    expect(face(0.13)).toHaveLength(kerb === 0.04 ? 0 : 1)
    expect(down([0.41, 3.95]).intersectObjects(streets)[0]!.point.y).toBeCloseTo(0.06 + kerb, 5)
  }
})

test('a narrow kerb cap never spills over onto the adjoining flush walk', () => {
  const g = place()
  const straight: Way = {
    ...road,
    line: [
      [-20, 0],
      [20, 0],
    ],
    walk: [0.08, 0],
    levels: [0, 0],
  }
  g.ways = [
    straight,
    {
      ...straight,
      id: 'flush',
      line: [
        [-20, 6.08],
        [20, 6.08],
      ],
      walk: [0, 2],
      kerb: 0,
    },
  ]
  g.paving = pavingOf(g)
  const meshes = atOnce(landSteps(g, lib)).filter((m) => m.name === 'paving')
  const top = (y: number) => down([0.31, y]).intersectObjects(meshes)[0]?.point.y
  expect(top(2.04)).toBeCloseTo(0.183, 5)
  expect(top(2.1)).toBeCloseTo(0.06, 5)
})

test('finding the next grid line takes logarithmic work even at the last cell', () => {
  let reads = 0
  const grid = new Proxy(
    Array.from({ length: 10001 }, (_, i) => i / 2),
    {
      get(target, key) {
        reads++
        return Reflect.get(target, key)
      },
    },
  )
  for (const [x, index] of [
    [-1, 0],
    [0, 1],
    [4.01, 9],
    [4999.5, 10000],
    [5000, 10001],
  ] as P2[]) {
    reads = 0
    expect(after(grid, x)).toBe(index)
    expect(reads).toBeLessThan(20)
  }
})
