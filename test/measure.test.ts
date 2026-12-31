import { describe, expect, test } from 'bun:test'
import { growScenery, measureLayout, type Way } from '../src/scenery/index.js'

const square: [number, number][] = [[-10, -10], [10, -10], [10, 10], [-10, 10]] // prettier-ignore
const ground = { size: 200, count: 1, heights: [0, 0, 0, 0] }
const way = (id: string, line: Way['line']): Way => ({ id, name: id, line, wide: 4 })
const measured = (...ways: Way[]) => measureLayout({ ways, square, plots: [], ground })

describe('a street plan in numbers', () => {
  test('ways that meet, close a loop, end somewhere or stand apart', () => {
    const north = way('north', [[0, 8], [0, 60], [0, 100]]) // prettier-ignore
    const east = way('east', [[8, 0], [60, 0], [100, 0]]) // prettier-ignore
    expect(measured(north, east)).toMatchObject({ crossings: 1, loops: 0, deadEnds: 0, apart: 0, length: 184 })
    // From one to the other: at its first end it only comes to the edge of the way.
    const around = way('around', [[2, 60], [60, 60], [60, 0]]) // prettier-ignore
    expect(measured(north, east, around)).toMatchObject({ crossings: 3, loops: 1, deadEnds: 0, apart: 0 })
    const lost = way('lost', [[-40, -40], [-60, -60]]) // prettier-ignore
    expect(measured(north, lost)).toMatchObject({ deadEnds: 2, apart: 1 })
    // One that goes on over the other one.
    expect(measured(way('a', [[0, 8], [0, 100]]), way('b', [[-50, 50], [50, 50]]))).toMatchObject({ crossings: 2, deadEnds: 2 }) // prettier-ignore
  })

  test('only the layout: the same ways and plots as with the houses', async () => {
    const village = { style: 'fachwerk', village: { houses: 12 }, water: 'river' }
    const [plain, whole] = [await growScenery(village, { only: 'layout' }), await growScenery(village)]
    expect(plain.grown!.ways).toEqual(whole.grown!.ways)
    expect(plain.grown!.plots).toEqual(whole.grown!.plots)
    expect(plain.used).toEqual(whole.grown!.houses.map(({ id }) => id))
    expect(plain.grown!.houses).toEqual([])
    const { walk, ...rest } = measureLayout(plain.grown!, new Set(plain.used))
    expect(rest).toMatchObject({ plots: 12, crossings: 1, loops: 0, deadEnds: 0, apart: 0 })
    expect(walk[1]).toBeGreaterThan(walk[0])
  })

  test('the grid of a city has a loop for each block', async () => {
    const { grown } = await growScenery({ style: 'downtown', city: { avenues: 4, streets: 3 } }, { only: 'layout' })
    expect(measureLayout(grown!)).toMatchObject({ loops: 6, apart: 0, deadEnds: 0, bend: 0 })
  })

  test('collinear plots have density 0 rather than Infinity', () => {
    const main = way('main', [[-50, 0], [50, 0]]) // prettier-ignore
    const plots = [-20, 0, 20].map((x, i) => ({
      id: `p${i}`,
      way: 'main',
      at: [x, 10] as [number, number],
      rotation: 0,
      half: [5, 7] as [number, number],
      height: 0,
    }))
    expect(measureLayout({ ways: [main], square, plots, ground }).dense).toBe(0)
  })
})
