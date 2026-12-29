/** The grid of a city in numbers: where its ways are and how large the blocks between them, from the room its houses need. */
import type { Rect } from '../../house/schema.js'
import { cm } from '../dice.js'
import { MOST_HOUSES } from '../schema.js'
import { LEVEL, RAMP } from '../stand.js'
import type { Room } from '../style.js'

/** Metres from kerb to kerb, about, and of the pavement beside them. */
export const WIDE = { avenue: 12, street: 8 }
export const WALK = 3.5
/** No block is longer from one avenue to the next. */
const LONGEST = 110
/** From the last pavement to the edge of the ground, and where there is water. */
const MARGIN = 2
const SHORE = 32

export const SIDES = ['s', 'e', 'n', 'w'] as const
export type BlockSide = (typeof SIDES)[number]
/** How much room the houses on a side of a block need: columns and rows from 1. */
export type RoomIn = (column: number, row: number, side: BlockSide) => Room

export interface Grid {
  /** The middles of the avenues from the west, and of the streets from the south. */
  avenues: number[]
  streets: number[]
  /** The blocks between them without their pavements: from west to east, and from south to north. */
  columns: [number, number][]
  rows: [number, number][]
  /** Which of these is the square. */
  middle: [column: number, row: number]
  /** As far as there are pavements. */
  bounds: Rect
}

/** From the middle of a way to the kerb, and to the houses. */
export const kerbOf = (wide: number): number => cm(wide * LEVEL)
const frontOf = (wide: number) => kerbOf(wide) + WALK

/** How many houses stand wall to wall along so many metres, all as wide as they may be. */
export function countIn(long: number, [least, most]: Room['wide']): number {
  const usual = Math.round(long / ((least + most) / 2))
  return Math.min(Math.floor(long / least + 1e-6), Math.max(Math.ceil(long / most - 1e-6), usual))
}
/** Whether they fill all of it. */
const isFull = (long: number, wide: Room['wide']) => countIn(long, wide) * wide[1] >= long - 1e-6

/** The first length from this one on that houses fill, and the last one up to it: some styles have only one width. */
const filled = (long: number, wide: Room['wide']): number =>
  isFull(long, wide) ? long : (countIn(long, wide) + 1) * wide[0]
const fitted = (long: number, wide: Room['wide']): number => (isFull(long, wide) ? long : countIn(long, wide) * wide[1])

/** Side by side, with ways between them, so that the middle of one of them is at 0. */
function placed(sizes: readonly number[], middle: number, wide: number): Pick<Grid, 'avenues' | 'columns'> {
  const between = 2 * frontOf(wide)
  const before = sizes.slice(0, middle - 1).reduce((sum, size) => sum + size + between, 0)
  let at = -before - sizes[middle - 1]! / 2
  const avenues = [cm(at - between / 2)]
  const columns = sizes.map((size): [number, number] => {
    const from = at
    at += size + between
    avenues.push(cm(at - between / 2))
    return [cm(from), cm(from + size)]
  })
  return { avenues, columns }
}

/** What there is of a grid, and how large the ground has to be for it. */
export function gridOf(
  { avenues, streets, size, room }: { avenues: number; streets: number; size: number; room: Room },
  roomIn: RoomIn,
  /** Where there is to be water beside it. */
  isWet: { x: boolean; y: boolean },
): { grid: Grid; needs: number } {
  const list = (count: number) => Array.from({ length: count }, (_, i) => i + 1)
  const [columns, rows] = [list(avenues - 1), list(streets - 1)]
  const middle: Grid['middle'] = [Math.ceil(columns.length / 2), Math.ceil(rows.length / 2)]
  const isSquare = (column: number, row: number) => column === middle[0] && row === middle[1]
  const wideOf = (column: number, row: number, side: BlockSide) =>
    isSquare(column, row) ? room : roomIn(column, row, side)
  /** Two rows of houses back to back; the ones at both ends look at the avenues, and fill the block from street to street. */
  const depths = rows.map((row) => {
    const least = columns.flatMap((column) => [
      wideOf(column, row, 's').deep + wideOf(column, row, 'n').deep,
      // One at least at each end.
      wideOf(column, row, 'w').wide[0],
      wideOf(column, row, 'e').wide[0],
    ])
    return filled(Math.max(2 * room.deep, ...least), room.wide)
  })
  /** What the houses at both ends take of a block, and one more between them. */
  const ends = (column: number, row: number) => wideOf(column, row, 'w').deep + wideOf(column, row, 'e').deep
  const shortest = columns.map((column) =>
    Math.max(
      filled(room.wide[0], room.wide) + 2 * room.deep,
      ...rows.map(
        (row) =>
          ends(column, row) + Math.max(...(['s', 'n'] as const).map((side) => wideOf(column, row, side).wide[0])),
      ),
    ),
  )
  const laid = (long: number) => {
    const [x, y] = [
      placed(
        shortest.map((least) => Math.max(least, long)),
        middle[0],
        WIDE.avenue,
      ),
      placed(depths, middle[1], WIDE.street),
    ]
    const [outX, outY] = [kerbOf(WIDE.avenue) + RAMP, kerbOf(WIDE.street) + RAMP]
    const bounds: Rect = [
      x.avenues[0]! - outX,
      y.avenues[0]! - outY,
      x.avenues.at(-1)! + outX,
      y.avenues.at(-1)! + outY,
    ]
    const reaches = (from: number, to: number, wet: boolean) => 2 * (Math.max(-from, to) + (wet ? SHORE : MARGIN))
    const needs = Math.max(reaches(bounds[0], bounds[2], isWet.x), reaches(bounds[1], bounds[3], isWet.y))
    return { grid: { ...x, streets: y.avenues, rows: y.columns, middle, bounds }, needs }
  }
  const houses = ({ columns: xs, rows: ys }: Grid) => {
    let count = 0
    for (const [c, [west, east]] of xs.entries())
      for (const [r, [south, north]] of ys.entries()) {
        if (isSquare(c + 1, r + 1)) continue
        const along = { s: east - west - ends(c + 1, r + 1), n: east - west - ends(c + 1, r + 1), e: north - south, w: north - south } // prettier-ignore
        for (const side of SIDES) count += countIn(along[side], wideOf(c + 1, r + 1, side).wide)
      }
    return count
  }
  // Blocks get shorter until there is a house for every plot.
  const least = Math.min(...shortest)
  for (let long = LONGEST; long > least; long -= 0.5) {
    const one = laid(2 * room.deep + fitted(long - 2 * room.deep, room.wide))
    if (one.needs <= size && houses(one.grid) <= MOST_HOUSES) return one
  }
  return laid(least)
}
