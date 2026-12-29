/** The plots of a city: wall to wall around each block, with their fronts at the ways. */
import type { P2 } from '../../house/schema.js'
import { blockId } from '../districts.js'
import { chance, mm, reach } from '../dice.js'
import type { Lie } from '../layout.js'
import { type Found, inOrder, isOnLand } from '../plots.js'
import type { Plot } from '../schema.js'
import type { Room } from '../style.js'
import { type BlockSide, countIn, type Grid, type RoomIn, SIDES } from './grid.js'

/** A city digs deeper into its hills than a village: a gap in a row is seen from far away. */
const DEEPEST = 2.6

/** Which way the houses on a side look, as their rotation. */
const TURN = { s: 0, e: 90, n: 180, w: 270 } as const satisfies Record<BlockSide, number>

/** How wide each of them is along so many metres: no two beside each other alike, and together all of it. */
function widths(long: number, [least, most]: Room['wide'], dice: (n: number) => number): number[] {
  const count = countIn(long, [least, most])
  const each = Math.min(most, long / count)
  const all = Array.from({ length: count }, () => each)
  const play = Math.min(each - least, most - each)
  // What one gets its neighbour gives.
  for (let i = 0; i + 1 < count; i += 2) {
    const by = mm(play * (2 * dice(i) - 1))
    all[i]! += by
    all[i + 1]! -= by
  }
  return all
}

/** From the left to the right as one sees a side from its way: where it begins, which way it goes, and how long it is. */
function sideOf(
  side: BlockSide,
  [west, south, east, north]: [number, number, number, number],
  ends: { w: number; e: number },
) {
  const long = {
    s: east - west - ends.w - ends.e,
    n: east - west - ends.w - ends.e,
    e: north - south,
    w: north - south,
  }[side]
  const from: P2 = { s: [west + ends.w, south], e: [east, south], n: [east - ends.e, north], w: [west, north] }[
    side
  ] as P2
  const to: P2 = { s: [1, 0], e: [0, 1], n: [-1, 0], w: [0, -1] }[side] as P2
  return { from, to, long, into: [-to[1], to[0]] as P2 }
}

/** `ways`: those a side of a block is at, by the ids they have. */
export function cityPlots(
  { grid, seed, size, roomIn }: { grid: Grid; seed: number; size: number; roomIn: RoomIn },
  ids: { avenues: readonly string[]; streets: readonly string[] },
  lie: Lie,
): Plot[] {
  const found: Found[] = []
  for (const [c, [west, east]] of grid.columns.entries())
    for (const [r, [south, north]] of grid.rows.entries()) {
      const [column, row] = [c + 1, r + 1]
      if (column === grid.middle[0] && row === grid.middle[1]) continue
      const block = blockId(column, row)
      const ends = { w: roomIn(column, row, 'w').deep, e: roomIn(column, row, 'e').deep }
      const way = { s: ids.streets[r]!, n: ids.streets[r + 1]!, w: ids.avenues[c]!, e: ids.avenues[c + 1]! }
      for (const side of SIDES) {
        const { wide, deep } = roomIn(column, row, side)
        const { from, to, long, into } = sideOf(side, [west, south, east, north], ends)
        const own = widths(long, wide, (n) => chance(seed, block, side, n, 'wide'))
        // Houses that can't be as wide as that leave a gap at both ends.
        let run = (long - own.reduce((sum, one) => sum + one, 0)) / 2
        for (const [i, breadth] of own.entries()) {
          const middle = run + breadth / 2
          run += breadth
          const at: P2 = [0, 1].map((k) => mm(from[k]! + to[k]! * middle + (into[k]! * deep) / 2)) as P2
          const front: P2 = [mm(from[0] + to[0] * middle), mm(from[1] + to[1] * middle)]
          const plot: Plot = {
            id: `${block}-${side}${i + 1}`,
            way: way[side],
            block,
            height: lie.hills(side === 's' || side === 'n' ? [front[0], grid.streets[r + (side === 'n' ? 1 : 0)]!] : [grid.avenues[c + (side === 'e' ? 1 : 0)]!, front[1]]), // prettier-ignore
            at,
            rotation: TURN[side],
            half: [mm(breadth / 2), mm(deep / 2)],
          }
          if (isOnLand(plot, size, lie, DEEPEST)) found.push({ ...plot, far: reach(...at) })
        }
      }
    }
  return inOrder(found)
}
