import { expect, test } from 'bun:test'
import { rect } from '../src/house/clipping.js'
import {
  checkScenery,
  describeScenery,
  freezeLayout,
  growScenery,
  sceneryDigest,
  sceneryTopology,
  type Way,
} from '../src/scenery/index.js'
import { clearOf, clearFootprintOf } from '../src/scenery/layouts/plots.js'

const way = {
  name: 'Mill',
  id: 'mill',
  is: 'lane' as const,
  line: [
    [0, 0],
    [95, 0],
  ] as Way['line'],
  wide: 4,
}
const file = (fields: Partial<Way>) => ({
  style: 'fachwerk',
  layout: { square: rect(-9, -9, 9, 9), ways: [{ ...way, ...fields }], houses: 0 },
})

test('a pavement has two sides in walking order and survives freezing', async () => {
  const fields = { walk: [5, 'fronts'] as [number, 'fronts'], surface: 'sett', kerb: 0 }
  const { grown, problems } = await growScenery(file(fields))
  expect(problems).toEqual([])
  expect(freezeLayout(grown!).ways[0]).toMatchObject(fields)
  expect(checkScenery({ style: 'fachwerk', layout: freezeLayout(grown!) })).toEqual([])
  expect(sceneryTopology(grown!).ways[0]).toMatchObject(fields)
  for (const text of [describeScenery(grown!), sceneryDigest(grown!)]) {
    expect(text).toContain('walk [5, fronts]')
    expect(text).toContain('surface sett')
    expect(text).toContain('kerb 0')
  }
  const plots = grown!.plots.filter((p) => p.way === 'mill')
  expect(plots.some((p) => p.at[1] - p.half[1] >= 7)).toBe(true)
  expect(plots.some((p) => p.at[1] < 0 && -p.at[1] - p.half[1] < 5)).toBe(true)
})

test('the drawing checks widths, height, surface and kind of way', () => {
  for (const bad of [
    { walk: -1 },
    { walk: [1] },
    { walk: [1, 2, 3] },
    { walk: 'front' },
    { walk: 2, kerb: 0.21 },
    { walk: 2, kerb: -0.01 },
    { kerb: 0 },
    { is: 'footpath', walk: 0 },
    { is: 'stairs', levels: [0, 1], surface: 'gravel' },
    { is: 'stairs', levels: [0, 1], walk: 1, kerb: 0.1 },
    { surface: '!' },
  ])
    expect(checkScenery(file(bad as Partial<Way>)), JSON.stringify(bad)).not.toEqual([])
  for (const good of [
    { is: 'footpath', surface: 'sand' },
    { surface: 'concrete:#ccbbaa' },
    { walk: 2, kerb: 0.2 },
  ] as Partial<Way>[])
    expect(checkScenery(file(good))).toEqual([])
})

test('the same side counts for rectangular plots and the footprint of a house', () => {
  const streets = { ways: [{ ...way, walk: [4, 0] as [number, number] }], open: [] }
  for (const y of [5, -5]) {
    const box = { at: [30, y] as [number, number], half: [1, 1] as [number, number], rotation: 0 }
    expect(clearOf(streets)(box)).toBe(y < 0)
    expect(clearFootprintOf(streets)(box, [rect(29, y - 1, 31, y + 1)])).toBe(y < 0)
  }
})
