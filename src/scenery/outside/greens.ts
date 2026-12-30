/** The common, the little shops opposite, and garden sheds. */
import { bounds, pointInPolygon } from '../../house/plan.js'
import type { P2 } from '../../house/schema.js'
import { farFrom, onPlan } from '../box.js'
import { chance, facing, mm, pick } from '../dice.js'
import { nearestOn } from '../ground.js'
import type { Layout } from '../layout.js'
import type { Box, Garden, GrownHouse } from '../schema.js'
import type { Around } from './around.js'
import type { Site } from './site.js'
import { BENCHES, type Wanted } from './things.js'

/** Paving from drives and second doors across the verge. gardensOf takes the first door. */
export function approaches({ ways }: Layout, houses: GrownHouse[], arounds: Around[]): Box[] {
  const fronts: Box[] = []
  for (const [i, house] of houses.entries()) {
    const { plot, toPlan, door, ground } = arounds[i]!
    const way = ways.find(({ id }) => id === plot.way)
    if (!way || !house.inPlot) continue
    for (const { outline } of house.house.scene.zones) {
      const [left, start, right] = bounds(outline)
      if (Math.abs(start - ground[1]) > 0.02 || right - left > 4 || (door && door.at[0] >= left && door.at[0] <= right))
        continue
      const x = (left + right) / 2
      const depth = nearestOn(way.line, toPlan([x, start])).far - way.wide / 2 + 0.4
      if (depth < 0.2 || depth > 6) continue
      const at = toPlan([x, start - depth / 2]).map(mm) as P2
      fronts.push({ at, half: [mm((right - left) / 2), mm(depth / 2)], rotation: plot.rotation })
    }
  }
  return fronts
}

export function* onGreens(site: Site, gardens: Garden[]): Generator<Wanted> {
  const { streets, seed } = site.layout
  if (!streets || streets.frontage !== 'garden') return
  let shops = 0,
    benches = BENCHES,
    swings = 0
  for (const { is, at, rotation, half } of streets.sites ?? []) {
    if (is === 'shops' && half[0] >= 10 && half[1] >= 4.5)
      yield { id: 'shops-' + ++shops, at, rotation, from: 'parade', seed: String(seed) }
  }
  for (const { is, outline } of streets.open) {
    if (is !== 'green') continue
    const [west, south, east, north] = bounds(outline)
    if (Math.min(east - west, north - south) < 16) continue
    // The first edge faces the square, with a walk perpendicular to it.
    const long = Math.abs(outline[0]![1] - outline[1]![1]) > Math.abs(outline[0]![0] - outline[1]![0])
    const rotation = long ? 90 : 0
    const centre: P2 = [(west + east) / 2, (south + north) / 2]
    const [w, d] = long ? [north - south, east - west] : [east - west, north - south]
    const spot = (x: number, y: number) => onPlan({ at: centre, rotation }, [x, y]).map(mm) as P2
    let play = false
    for (const hand of [-1, 1]) {
      for (let y = 7 - d / 2; y < d / 2 - 3; y += 8) {
        const at = spot((hand * w) / 4, y)
        if (!play && pointInPolygon(at, outline) && site.isFree(at, 3)) {
          site.take(at, 3)
          yield { id: 'swing-' + ++swings, from: 'swing', at, rotation, seed: String(seed) }
          play = true
        }
        const seat = spot(hand * 2.7, y)
        if (chance(seed, 'seat', ...seat) < 0.32 && pointInPolygon(seat, outline) && site.isFree(seat, 1)) {
          site.take(seat, 1)
          yield {
            id: 'bench-' + ++benches,
            from: 'bench',
            at: seat,
            rotation: facing(rotation + (hand > 0 ? 180 : 0)),
            seed: String(seed),
          }
        }
      }
    }
  }
  for (const [i, { plot, ground, toPlan }] of site.arounds.entries()) {
    if (chance(seed, plot.id, 'shed') > 0.36) continue
    const garden = gardens.find((g) => g.id === plot.id)
    if (!garden?.border) continue
    for (const x of [ground[0] + 2.5, ground[2] - 2.5]) {
      const at = toPlan([x, ground[3] - 2.4]).map(mm) as P2
      if (!site.isFree(at, 1.8) || (garden.bed && farFrom(garden.bed, at) < 1.8)) continue
      site.take(at, 1.8)
      const wood = pick(['#906b48', '#506956', '#715c4c'], seed, plot.id, 'boards')
      yield { id: 'shed-' + (i + 1), from: 'shed', at, rotation: plot.rotation, seed: String(seed), options: { wood } }
      break
    }
  }
}
