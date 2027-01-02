import { expect, test } from 'bun:test'
import { roundCorners } from '../src/scenery/paving-corners.js'
import { Cuts } from '../src/scenery/paving-cuts.js'
import { fillIslands, type Border } from '../src/scenery/paving-islands.js'
import type { Paved } from '../src/scenery/paved.js'
import { area } from '../src/house/plan.js'
import { rect } from '../src/house/clipping.js'
import type { P2 } from '../src/house/schema.js'
import { checkScenery, type Grown, type Way, pavingAt, standAt } from '../src/scenery/index.js'
import { pavingOf } from '../src/scenery/paving.js'
import { drawnLine } from '../src/scenery/stand.js'
import { pathsOf } from '../src/scenery/outside/streets.js'
import { offStreet, clearOf } from '../src/scenery/layouts/plots.js'
import { roadSurface } from '../src/scenery/kinds.js'
import { withCanals } from '../src/scenery/water/canals.js'

const way: Way = {
  line: [
    [-20, 0],
    [20, 0],
  ],
  name: 'Mill',
  id: 'mill',
  is: 'lane',
  wide: 4,
  walk: 2,
  until: 'mill',
}
function place(ways: Way[], changes: Partial<Grown> = {}) {
  const g: Grown = {
    ground: { size: 100, count: 1, heights: [0, 0, 0, 0] },
    seed: 1,
    style: 'fachwerk',
    houses: [],
    plots: [],
    ways,
    square: rect(35, 35, 41, 41),
    layout: { houses: 0, open: [], ways: [] },
    trees: [],
    ...changes,
  }
  g.paving = pavingOf(g)
  return g
}
const at = (g: Grown, x: number, y: number) => pavingAt(g.paving, [x, y])
const file = (fields: Partial<Way>) => ({
  style: 'fachwerk',
  layout: {
    square: rect(-9, -9, 9, 9),
    ways: [
      {
        ...way,
        line: [
          [0, 0],
          [95, 0],
        ] as P2[],
        ...fields,
      },
    ],
    houses: 0,
  },
})

test('a repeated endpoint is rejected in a drawing and harmless in an internal line', () => {
  const line: P2[] = [
    [0, 0],
    [0, 0],
    [95, 0],
    [95, 0],
  ]
  expect(checkScenery(file({ line })).some((problem) => problem.message.includes('repeated'))).toBe(true)
  const repeated: Way = { ...way, line, through: true, until: undefined, levels: [0, 0, 5, 5], walk: ['fronts', 1] }
  const simple = { ...repeated, line: [line[0]!, line[2]!], levels: [0, 5] }
  expect(drawnLine(repeated)).toEqual(drawnLine(simple))
  expect(place([repeated]).paving).toEqual(place([simple]).paving)
  expect(clearOf({ ways: [{ ...repeated, is: 'lane' }], open: [] })({ at: [22, 16], rotation: 0, half: [1, 1] })).toBe(
    true,
  )
})

test('a canal landing already on the way occurs once', () => {
  const canal = {
    id: 'cut',
    wide: 6,
    line: [
      [0, -20],
      [0, 20],
    ] as P2[],
  }
  const cross = (road: Way) => withCanals([canal], [road], () => 0).ways[0]!.line
  const line = cross(way)
  expect(line).toHaveLength(4)
  expect(cross({ ...way, line })).toEqual(line)
})

test('only an unmarked distant lane can narrow to a path', () => {
  const ways = [{ ...way, id: 'path', walk: undefined }, way, { ...way, id: 'flush', walk: 0, kerb: 0 }]
  expect(pathsOf({ ways, used: [], square: { off: () => 40 } } as unknown as Parameters<typeof pathsOf>[0])).toEqual([
    'path',
  ])
})

test('the village square takes priority even when there is no drawing', () => {
  const g = place([way], { layout: undefined, square: rect(-6, -6, 6, 6) })
  expect(at(g, 0, 0)).toBeUndefined()
  expect(at(g, 8, 0)?.is).toBe('road')
})

test('the nearest segment decides which side of an asymmetric walk a plot faces', () => {
  const bend: Way = {
    ...way,
    line: [
      [-10, 0],
      [0, 0],
      [0, 10],
    ],
    walk: [4, 0],
  }
  expect(offStreet(bend, [-3, -1])).toBe(-1)
  expect(offStreet(bend, [-3, 1])).toBe(-5)
})

test('faults give the two ways of writing a pavement and the names of road surfaces', () => {
  for (const walk of [-1, [1], ['bad', 1]])
    expect(checkScenery(file({ walk } as Partial<Way>))[0]?.message).toContain('[left, right]')
  const message = checkScenery(file({ surface: '!' }))[0]?.message
  for (const name of ['asphalt', 'concrete', 'sett', 'paving', 'gravel', 'sand', 'earth'])
    expect(message).toContain(name)
  const g = place([way])
  for (const surface of ['asphalt', 'sett', 'earth', 'concrete', 'paving', 'sand', 'gravel']) {
    const material = roadSurface(g, { ...way, surface }).split(':')[0]
    expect(roadSurface(g, { ...way, surface: surface + ':#555' })).toBe(material + ':#555')
  }
})

test('a narrower coincident arm cannot take the corner from the wider street', () => {
  const east: Way = {
    ...way,
    is: 'street',
    line: [
      [0, 0],
      [20, 0],
    ],
    wide: 6,
    walk: 3,
  }
  const small: Way = { ...east, id: 'slip', wide: 2, walk: 0 }
  const north: Way = {
    ...east,
    id: 'north',
    line: [
      [0, 0],
      [0, 20],
    ],
    walk: 0,
  }
  const g = place([east, small, north])
  expect(at(g, 4, 4)?.is).toBe('road')
})

test('the plane at a corner comes from the containing tile even beside a closer vertex', () => {
  const east: Way = {
    ...way,
    is: 'street',
    line: [
      [0, 0],
      [20, 0],
    ],
  }
  const north: Way = {
    ...east,
    id: 'north',
    line: [
      [0, 0],
      [0, 20],
    ],
  }
  const g = place([])
  const paving = g.paving!
  const tile: Paved = { is: 'road', surface: 'paving', way: east.id, plane: [1, 0, 0.1], outline: rect(0, -2, 6, 2) }
  paving.pieces.push({ ...tile, plane: [0, 0, 0], outline: rect(1.95, 2.05, 2.2, 2.2) }, tile)
  paving.cells[0] = [0, 1]
  const fan: Paved[] = []
  roundCorners(g, [east, north], paving, new Cuts(), (piece) => fan.push(piece))
  expect(fan[0]?.plane).toEqual(tile.plane)
})

test('an island closes past a return edge or a tiny edge at a rounded corner', () => {
  for (const extra of [
    { a: [0, 4], b: [0, 0] },
    { a: [0.00021, 3.99987], b: [0.00023, 3.99988] },
  ] as Border[]) {
    const g = place([])
    const paving = g.paving!
    const borders: Border[] = [
      { a: [0, 0], b: [0, 4] },
      { a: [0, extra.a[1] === 4 ? 4 : 4.0003], b: [4, 4] },
      { a: [4, 4], b: [4, 0] },
      { a: [4, 0], b: [0, 0] },
      extra,
    ]
    fillIslands(
      g,
      paving,
      new Cuts(),
      borders.map((edge) => ({ ...edge, square: 'market' })),
      (piece) => paving.pieces.push(piece),
    )
    expect(paving.pieces.reduce((sum, piece) => sum + area(piece.outline), 0)).toBeCloseTo(16, 2)
  }
})

test('a hairpin retains both widths up to the turn and closes its outside', () => {
  const g = place([
    {
      ...way,
      line: [
        [-20, 0],
        [0, 0],
        [-20, 12],
      ],
      walk: [0, 2],
    },
  ])
  expect(at(g, -10, -1.8)?.is).toBe('road')
  expect(at(g, -10, -3.9)?.is).toBe('walk')
  expect(at(g, 1, 0)?.is).toBe('road')
  expect(at(g, 3, -0.5)?.is).toBe('walk')
  expect(at(g, -10, 3)).toBeUndefined()
})

function wall(w: number, e: number, y: number, depth = 2) {
  const ring = rect(w, y, e, y + depth)
  return {
    id: String(w),
    bounds: [w, y, e, y + depth] as [number, number, number, number],
    height: 1,
    pieces: [ring],
    edges: ring.map((a, i) => [a, ring[(i + 1) % 4]!] as [P2, P2]),
    area: (e - w) * depth,
  }
}

test('a numeric walk ends at the near side of a house, a second road or a canal', () => {
  const g = place(
    [
      { ...way, walk: 30 },
      {
        ...way,
        id: 'cross',
        line: [
          [-8, 10],
          [2, 10],
        ],
        wide: 2,
        walk: 0,
      },
    ],
    {
      regions: [wall(-20, -10, 20), wall(3.1, 3.8, 11)],
      water: {
        bed: 'sand',
        waters: [{ id: 'cut', kind: 'canal', surface: 'water', outline: rect(6, 7, 30, 11), level: 0 }],
        bridges: [],
        jetties: [],
      },
    },
  )
  for (const [x, y] of [
    [-15, 24],
    [-5, 12],
    [3.5, 15],
    [10, 15],
  ] as P2[])
    expect(at(g, x, y), String(x)).toBeUndefined()
  expect(at(g, -15, 19.99)?.is).toBe('walk')
  expect(at(g, -5, 8.99)?.is).toBe('walk')
  expect(at(g, 0, -31.99)?.is).toBe('walk')
})

test('the opposite leg of a returning way stops both a ray and a wall between rays', () => {
  const loop: Way = {
    ...way,
    line: [
      [-20, 0],
      [20, 0],
      [20, 8],
      [-20, 8],
    ],
    walk: ['fronts', 0],
  }
  for (const house of [wall(-20, 20, 14), wall(0.3, 1.3, 14)]) {
    const g = place([loop], { regions: [house] })
    expect(at(g, 0.7, 12)).toBeUndefined()
    expect(at(g, 0.7, 8)?.is).toBe('road')
  }
})

test('a recessed front between rays follows the same hill as the road', () => {
  const g = place([{ ...way, walk: 'fronts' }], {
    ground: { size: 50, count: 2, heights: [0, 4, 0, 0, 4, 0, 0, 4, 0] },
    regions: [wall(0.4, 1.3, 12)],
  })
  expect(at(g, 1, 11)?.is).toBe('walk')
  expect(standAt(g, [1, 11])).toBeCloseTo(standAt(g, [1, 0]) + 0.12, 6)
})

test('where a green crosses a front, only the visible stretch gets pavement', () => {
  const outline: P2[] = [
    [0.4, 9.5],
    [1.9, 11],
    [1.9, 11.15],
    [0.4, 9.65],
  ]
  const g = place([{ ...way, walk: 'fronts' }], {
    regions: [wall(0.4, 1.9, 10)],
    layout: { ways: [], houses: 0, open: [{ id: 'bank', is: 'green', outline }] },
  })
  expect(at(g, 0.55, 9.85)).toBeUndefined()
  expect(at(g, 1.65, 9.9)?.is).toBe('walk')
})

test('raising a walk beside a flush one puts the stone on the high side', () => {
  const g = place([
    { ...way, walk: 2 },
    {
      ...way,
      id: 'flush',
      line: [
        [-20, 8],
        [20, 8],
      ],
      walk: 2,
      kerb: 0,
      levels: [0.01, 0.01],
    },
  ])
  expect(g.paving!.kerbs.some((k) => k.a[1] === 4 && k.b[1] === 4)).toBe(true)
  const crossing = place([
    { ...way, walk: 2, kerb: 0 },
    {
      ...way,
      id: 'north',
      line: [
        [0, -20],
        [0, 20],
      ],
      walk: 0,
      levels: [0.01, 0.01],
    },
  ])
  expect(crossing.paving!.kerbs).toHaveLength(0)
  const slope = place([way, { ...g.ways[1]!, levels: [0, 0.24] }])
  const stones = slope.paving!.kerbs.filter((k) => k.a[1] === 4 && k.b[1] === 4)
  expect(stones.length).toBeGreaterThan(0)
  for (const stone of stones) expect(Math.max(stone.a[0], stone.b[0])).toBeLessThanOrEqual(1e-6)
})

test('the rounded kerb at the foot of a front leaves the way to its door paved', () => {
  const east: Way = {
    ...way,
    is: 'street',
    line: [
      [0, 0],
      [20, 0],
    ],
    walk: ['fronts', 0],
  }
  const north: Way = {
    ...east,
    id: 'north',
    line: [
      [0, 0],
      [0, 20],
    ],
    walk: 0,
  }
  const g = place([east, north], { regions: [wall(2.4, 5.6, 12)] })
  expect(at(g, 3, 3)?.is).toBe('road')
  expect(at(g, 3, 9)?.is).toBe('walk')
})

test('the ray behind a narrow house follows the turning normals of the road', () => {
  const g = place(
    [
      {
        ...way,
        line: [
          [-20, 0],
          [0, 0],
          [20, 20],
        ],
        walk: [25, 0],
      },
    ],
    { regions: [wall(-11.12, -10.95, 5, 0.3)] },
  )
  const x = (y: number) => -10 - ((Math.SQRT2 - 1) * y) / 2
  expect(at(g, x(4), 4)?.is).toBe('walk')
  expect(at(g, x(24), 24)).toBeUndefined()
  expect(at(g, x(24) + 0.7, 24)?.is).toBe('walk')
})

test('a wall ending halfway along a longer edge closes the island', () => {
  const g = place([])
  const paving = g.paving!
  const borders: Border[] = [
    { a: [0, -1], b: [0, 4], square: 'market' },
    { a: [0, 4], b: [4, 4], square: 'market' },
    { a: [4, 4], b: [4, 0], square: 'market' },
    { a: [4, 0], b: [0, 0] },
  ]
  fillIslands(g, paving, new Cuts(), borders, (piece) => paving.pieces.push(piece))
  expect(paving.pieces.map((p) => area(p.outline))).toEqual([16])
})
