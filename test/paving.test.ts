import { expect, test } from 'bun:test'
import { areaOf, clipAll, edges, rect } from '../src/house/clipping.js'
import { area } from '../src/house/plan.js'
import type { P2 } from '../src/house/schema.js'
import { type Grown, type Way, type Region, pavingAt, standAt, growScenery } from '../src/scenery/index.js'
import { levelOf } from '../src/scenery/paved.js'
import { pavingOf } from '../src/scenery/paving.js'
import { groundSurfaces, KINDS, roadSurface } from '../src/scenery/kinds.js'
import { WAY } from '../src/scenery/stand.js'

const road: Way = {
  id: 'mill',
  name: 'Mill',
  line: [
    [-30, 0],
    [30, 0],
  ],
  is: 'lane',
  wide: 4,
  until: 'mill',
  walk: 2,
}
function place(changes: Partial<Grown> = {}): Grown {
  const grown: Grown = {
    ground: { size: 100, count: 1, heights: [0, 0, 0, 0] },
    seed: 1,
    style: 'fachwerk',
    houses: [],
    plots: [],
    ways: [road],
    square: rect(40, 40, 44, 44),
    layout: { houses: 0, open: [], ways: [] },
    trees: [],
    ...changes,
  }
  grown.paving = pavingOf(grown)
  return grown
}
const at = (g: Grown, x: number, y: number) => pavingAt(g.paving, [x, y])
const house = (w: number, e: number, y = 9): Region => {
  const ring = rect(w, y, e, y + 5)
  return {
    id: String(w),
    bounds: [w, y, e, y + 5],
    height: 1,
    pieces: [ring],
    edges: ring.map((p, i) => [p, ring[(i + 1) % 4]!]),
    area: area(ring),
  }
}

test('the first wall, the gap in a row and the fallback beyond it', () => {
  const way: Way = { ...road, walk: ['fronts', 0] }
  const g = place({ ways: [way], regions: [house(-16, -1), house(1, 16), house(-12, -2, 14), house(20, 30, 17)] })
  expect(at(g, -8, 8.99)?.is).toBe('walk')
  expect(at(g, -8, 9.01)).toBeUndefined()
  expect(standAt(g, [-8, 10])).toBe(1)
  expect(at(g, 0, 9.39)?.is).toBe('walk')
  expect(at(g, 0, 9.41)).toBeUndefined()
  expect(at(g, 29, 3.99)?.is).toBe('walk')
  expect(at(g, 29, 4.01)).toBeUndefined()
  expect(at(g, 0, -2.1)).toBeUndefined()
  expect(g.paving!.edges.some(({ a, b }) => a[1] === 9 && b[1] === 9)).toBe(false)
})

test('the end continues as a single stretch, with two metres for fronts', () => {
  const g = place({ ways: [{ ...road, walk: [3, 'fronts'], through: true, until: undefined }] })
  expect(g.paving!.pieces.filter((p) => p.outline.some(([x]) => x > 30))).toHaveLength(3)
  for (const x of [-300, 300]) {
    expect(at(g, x, 4.9)?.is).toBe('walk')
    expect(at(g, x, -3.9)?.is).toBe('walk')
    expect(at(g, x, -4.1)).toBeUndefined()
  }
})

test('all roads precede pavements, then kind, width and id decide the junction', () => {
  const cross: Way = {
    ...road,
    id: 'cross',
    line: [
      [0, -20],
      [0, 20],
    ],
    walk: undefined,
    wide: 3,
    is: 'street',
  }
  const g = place({ ways: [road, cross] })
  expect(at(g, 0, 0)?.way).toBe('cross')
  expect(at(g, 0, 3)?.way).toBe('cross')
  expect(at(g, 3, 3)?.is).toBe('walk')
  for (const [wide, id] of [
    [6, 'z'],
    [4, 'a'],
    [3, 'z'],
  ] as const) {
    const h = place({ ways: [road, { ...cross, id, wide, is: 'lane' }] })
    expect(at(h, 0, 0)?.way).toBe(wide === 3 ? 'mill' : id)
  }
  const pieces = g.paving!.pieces
  for (const [i, piece] of pieces.entries()) {
    expect(area(piece.outline)).toBeGreaterThanOrEqual(0.001)
    const inside = edges(piece.outline)
    expect(areaOf(pieces.slice(i + 1).map((next) => clipAll(next.outline, inside)))).toBeLessThan(0.00001)
  }
  for (const { a, b } of g.paving!.kerbs) expect(Math.abs((a[0] + b[0]) / 2)).toBeGreaterThanOrEqual(1.5)
})

test('kerbs face the road and do not cross junctions. A flush pavement continues its material', () => {
  for (const kerb of [0, 0.12, 0.2]) {
    const g = place({ ways: [{ ...road, surface: 'asphalt', kerb }] })
    const paving = g.paving!
    expect(standAt(g, [0, 3])).toBeCloseTo(WAY + kerb)
    expect(at(g, 0, 3)?.surface).toBe(kerb ? 'paving' : KINDS.meadow.city.way)
    expect(paving.kerbs.length > 0).toBe(!!kerb)
    for (const { a, b, walk, road } of paving.kerbs) {
      expect((b[0] - a[0]) * a[1]).toBeGreaterThan(0)
      expect(walk[0] - road[0]).toBeCloseTo(kerb)
    }
  }
})

test('the ways left as strips can still name their material', () => {
  const g = place({
    ways: [
      { ...road, is: 'footpath', surface: 'sand' },
      { ...road, id: 'b' },
      { ...road, id: 'c', is: 'stairs' },
    ],
    paths: ['b'],
  })
  expect(g.paving!.pieces).toEqual([])
  expect(roadSurface(g, g.ways[0]!)).toBe('sand')
  expect(roadSurface(g, { ...road, surface: 'brick:#aabbcc' })).toBe('brick:#aabbcc')
  for (const kind of ['snow', 'beach', 'meadow'] as const) {
    g.ground.kind = kind
    expect(roadSurface(g, { ...road, surface: 'asphalt' })).toBe(KINDS[kind].city.way)
    expect(roadSurface(g, { ...road, surface: 'paving' })).toBe(groundSurfaces(g.ground).square)
    for (const surface of ['gravel', 'concrete', 'sand', 'earth', 'sett'])
      expect(roadSurface(g, { ...road, surface }).startsWith('snow')).toBe(kind === 'snow')
  }
})

test('a ray stops at an open place, site, train or other road even with a house beyond', () => {
  const g = place({
    ways: [
      { ...road, walk: 'fronts' },
      {
        ...road,
        id: 'other',
        wide: 1,
        line: [
          [10, 6],
          [20, 6],
        ],
        walk: 0,
      },
    ],
    regions: [house(-30, 30, 14)],
    layout: {
      open: [
        { id: 'yard', is: 'yard', outline: rect(-25, -1, -18, 6) },
        { id: 'park', is: 'green', outline: rect(-15, 5, -10, 6) },
      ],
      ways: [],
      houses: 0,
      sites: [{ id: 'tower', is: 'tower', rotation: 0, at: [-5, 6], half: [2, 1] }],
    },
    rails: [
      {
        id: 'train',
        line: [
          [0, 7],
          [7, 7],
        ],
        gauge: 2,
      },
    ],
  })
  // The yard stops the ray, but the small patch behind it is enclosed on three sides by paving.
  expect(at(g, -20, 5)).toBeUndefined()
  expect(at(g, -20, 10)?.is).toBe('walk')
  for (const x of [-12, -5, 4, 15]) expect(at(g, x, 10)).toBeUndefined()
  expect(at(g, -20, 0)).toBeUndefined()
  expect(at(g, 4, 4.99)?.is).toBe('walk')
  expect(at(g, 4, 5.01)).toBeUndefined()
  for (const rail of [{ kind: 'tram' as const }, { levels: [4, 4] }]) {
    const h = place({ ways: [{ ...road, walk: 10 }], rails: [{ ...g.rails![0]!, ...rail }] })
    expect(at(h, 4, 7)?.is).toBe('walk')
  }
})

test('no strip over a bridge, a jetty, water or its quay', () => {
  const deck = {
    id: 'bridge',
    water: 'canal',
    way: 'mill',
    at: [0, 0] as P2,
    half: [6, 2] as P2,
    height: 1,
    rise: 1,
    rotation: 0,
  }
  const g = place({
    ways: [
      {
        ...road,
        line: [
          [-30, 0],
          [-6, 0],
          [6, 0],
          [30, 0],
        ],
        walk: 7,
      },
    ],
    water: {
      waters: [{ id: 'canal', outline: rect(-2, -30, 2, 30), level: -1, kind: 'canal', surface: 'water' }],
      bed: 'sand',
      bridges: [deck],
      jetties: [{ ...deck, id: 'jetty', at: [20, 5] }],
    },
  })
  expect(standAt(g, [0, 0])).toBe(2)
  for (const p of [
    [0, 0],
    [0, 8],
    [4, 6],
    [5, 7],
    [20, 5],
  ] as P2[])
    expect(pavingAt(g.paving, p)).toBeUndefined()
  expect(at(g, 7, 6)?.is).toBe('walk')
})

test('two strips share their heights round a 45 degree bend on a ten percent grade', () => {
  const run = 20 * Math.SQRT2
  const g = place({
    ways: [
      {
        ...road,
        walk: 8,
        line: [
          [-20, 0],
          [0, 0],
          [20, 20],
        ],
        levels: [0, 2, 2 + run / 10],
      },
    ],
  })
  const paving = g.paving!
  expect(areaOf(paving.pieces.map((p) => p.outline))).toBeCloseTo((20 + run) * 20, 7)
  expect(paving.edges.some((edge) => edge.right)).toBe(false)
  const heights = new Map<string, number>()
  for (const piece of paving.pieces)
    for (const p of piece.outline) {
      const key = p.map((n) => n.toFixed(7)).join()
      const z = levelOf(piece, p) - (piece.is === 'walk' ? 0.12 : 0)
      expect(z).toBeCloseTo(heights.get(key) ?? z, 8)
      heights.set(key, z)
    }
  for (const p of [
    [0, 0],
    [10, 10],
    [4, 9],
  ] as P2[]) {
    const piece = pavingAt(paving, p)!
    expect(standAt(g, p)).toBeCloseTo(levelOf(piece, p), 8)
  }
})

test('ordinary houses stop fronts, and a tree and hydrant stand on the pavement', async () => {
  const { grown, problems } = await growScenery({
    style: 'fachwerk',
    layout: {
      square: rect(-10, -10, 10, 10),
      ways: [
        {
          ...road,
          is: 'street',
          line: [
            [0, 0],
            [95, 0],
          ],
          walk: 'fronts',
        },
      ],
      houses: 4,
      trees: [{ at: [78, 3] }],
      things: [{ id: 'tap', at: [70, 3], rotation: 0, from: 'hydrant' }],
    },
  })
  expect(problems).toEqual([])
  expect(grown!.houses.length).toBeGreaterThan(0)
  expect(grown!.outside!.things.find((t) => t.id === 'tap')?.height).toBeCloseTo(0.18)
  expect(grown!.trees.some((t) => t.at[0] === 78)).toBe(true)
  expect(at(grown!, 78, 3)?.is).toBe('walk')
})

test('the carriageway continues through a green, without paving over it on either side', () => {
  const g = place({
    layout: { ways: [], houses: 0, open: [{ id: 'grass', is: 'green', outline: rect(-3, -8, 3, 8) }] },
  })
  expect(at(g, 0, 0)?.is).toBe('road')
  expect(at(g, 0, 3)).toBeUndefined()
  expect(at(g, 0, -3)).toBeUndefined()
  expect(at(g, 4, 3)?.is).toBe('walk')
})

test('a recessed front between stations gets its own strip without going through a wall', () => {
  const g = place({ ways: [{ ...road, walk: 'fronts' }], regions: [house(0.6, 1.3, 12), house(1.3, 1.9, 7)] })
  expect(at(g, 1, 11.99)?.is).toBe('walk')
  expect(at(g, 1.5, 6.99)?.is).toBe('walk')
  expect(at(g, 1.5, 12.5)).toBeUndefined()
  expect(at(g, 2, 11)).toBeUndefined()
})

const east: Way = {
  ...road,
  is: 'street',
  surface: 'gravel',
  line: [
    [0, 0],
    [20, 0],
  ],
  walk: [3, 0],
}
const north: Way = {
  ...east,
  id: 'north',
  line: [
    [0, 0],
    [0, 20],
  ],
  walk: 0,
  surface: 'asphalt',
}
test('the tangent arc belongs to the first arm, and needs a pavement on the inside', () => {
  const g = place({ ways: [north, east] })
  expect(at(g, 3, 3)).toMatchObject({ is: 'road', surface: 'gravel', way: 'mill' })
  expect(at(g, 3.3, 3.3)?.is).toBe('walk')
  expect(at(g, 6, 2.01)?.is).toBe('walk')
  expect(g.paving!.kerbs.some((k) => k.a[0] > 2 && k.a[1] > 2 && k.b[0] > 2 && k.b[1] > 2)).toBe(true)
  const small = place({ ways: [east, { ...north, is: 'alley' }] })
  expect(at(small, 2.3, 2.3)?.is).toBe('road')
  expect(at(small, 2.6, 2.6)?.is).toBe('walk')
  const plain = place({ ways: [{ ...east, walk: [0, 3] }, north] })
  expect(at(plain, 2.1, 2.1)).toBeUndefined()
  const steep = place({ ways: [{ ...east, levels: [0, 2] }, north] })
  expect(standAt(steep, [3, 3])).toBeCloseTo(0.3 + WAY, 6)
})

test('a short arm or a house reduces the radius, and an almost straight street has no arc', () => {
  for (const g of [
    place({
      ways: [
        east,
        {
          ...north,
          line: [
            [0, 0],
            [0, 4],
          ],
        },
      ],
    }),
    place({ ways: [east, north], regions: [house(2.9, 3.1, 2.9)] }),
  ]) {
    expect(at(g, 2.1, 2.1)?.is).toBe('road')
    expect(at(g, 3.3, 2.7)?.is).toBe('walk')
  }
  const g = place({
    ways: [
      east,
      {
        ...north,
        line: [
          [0, 0],
          [-20, 2],
        ],
      },
    ],
  })
  expect(at(g, 0.3, 2.005)?.is).toBe('walk')
})

test('an island takes the plane and material of the longest adjoining walk', () => {
  const top: Way = {
    ...road,
    id: 'top',
    line: [
      [-20, 12],
      [20, 12],
    ],
    walk: [0, 1],
    kerb: 0,
    surface: 'gravel',
    levels: [0, 4],
  }
  const bottom: Way = {
    ...road,
    line: [
      [-20, 0],
      [20, 0],
    ],
    walk: 2,
  }
  const box = (width: number, park = false) =>
    place({
      ways: [top, bottom],
      layout: {
        ways: [],
        houses: 0,
        open: [
          { id: 'west', is: 'square', outline: rect(-20, 4, 0, 9) },
          { id: 'east', is: 'square', outline: rect(width, 4, 20, 9) },
          ...(park ? [{ id: 'park', is: 'green' as const, outline: rect(0, 4, width, 9) }] : []),
        ],
      },
    })
  expect(at(box(11), 5, 7)).toMatchObject({ is: 'walk', surface: 'paving', way: 'mill' })
  expect(at(box(12), 5, 7)).toBeUndefined()
  expect(at(box(11, true), 5, 7)).toBeUndefined()
  // A square cuts 3 m from the lower walk. The upper one now has the longer common edge.
  const taper = place({
    ways: [top, bottom],
    layout: {
      ways: [],
      houses: 0,
      open: [
        { id: 'west', is: 'square', outline: rect(-20, 4, 0, 9) },
        {
          id: 'east',
          is: 'square',
          outline: [
            [7, 4],
            [20, 4],
            [20, 9],
            [10, 9],
          ],
        },
      ],
    },
  })
  expect(at(taper, 5, 7)).toMatchObject({ is: 'walk', surface: 'gravel', way: 'top' })
  expect(standAt(taper, [5, 7])).toBeCloseTo(2.5 + WAY)
  const g = place({
    ways: [
      top,
      {
        ...bottom,
        line: [
          [-4, 0],
          [4, 0],
        ],
      },
    ],
    regions: [house(-10, -4, 4), house(4, 10, 4)],
  })
  expect(at(g, 0, 7)?.is).toBe('walk')
})

test('a corner touching the middle of a walk closes a separate island on either side', () => {
  const g = place({
    layout: {
      ways: [],
      houses: 0,
      open: [
        { id: 'west', is: 'square', outline: rect(-20, 4, -8, 10) },
        { id: 'east', is: 'square', outline: rect(8, 4, 20, 10) },
        { id: 'north', is: 'square', outline: rect(-20, 10, 20, 12) },
        {
          id: 'tip',
          is: 'square',
          outline: [
            [0.35, 4],
            [2, 10],
            [-2, 10],
          ],
        },
      ],
    },
  })
  for (const x of [-4, 4]) expect(at(g, x, 7)?.is).toBe('walk')
  expect(at(g, 0, 7)).toBeUndefined()
})

test('a court with most of its rim at houses stays open', () => {
  const g = place({ regions: [house(-8, -3, 4), house(3, 8, 4), house(-3, 3, 9)] })
  expect(at(g, 0, 7)).toBeUndefined()
})
