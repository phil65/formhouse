import { expect, test } from 'bun:test'
import { rect } from '../src/house/clipping.js'
import type { P2 } from '../src/house/schema.js'
import { checkScenery, type Grown, type Way, pavingAt, standAt } from '../src/scenery/index.js'
import { pavingOf } from '../src/scenery/paving.js'
import { drawnLine, WAY } from '../src/scenery/stand.js'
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
