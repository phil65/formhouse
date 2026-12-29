/** A city: straight ways that cross, blocks of houses between them, and one block that is the square. */
import type { P2, Rect } from '../../house/schema.js'
import { pointInPolygon } from '../../house/plan.js'
import { rectCore } from '../box.js'
import { chance, cm, mm, reach, smooth } from '../dice.js'
import { blockId, saidOf } from '../districts.js'
import { STEP } from '../ground.js'
import type { Ask, Beside, Plan } from '../layout.js'
import { isThingId } from '../outside/ids.js'
import type { Block, Box, City, Way } from '../schema.js'
import type { Spot, Square } from '../square.js'
import { isWalk, RAMP } from '../stand.js'
import type { Room } from '../style.js'
import type { Wished } from '../water/words.js'
import { wayId } from '../ways.js'
import { type Grid, gridOf, kerbOf, type RoomIn, WALK, WIDE } from './grid.js'
import { namesOf } from './names.js'
import { cityPlots } from './plots.js'

/** So far beyond the edge of the ground a way begins and ends. */
const PAST = 2
/** Where one crosses a way: from the kerb of the other one, and half as wide as it is. */
const CROSSING = { off: 0.5, half: 1.4 }
/** From the kerb to a sign with a name, which stands behind the crossing. */
const SIGN = 0.45
/** So much of the hills there is between the houses, and metres beyond the last pavement where they are all there. */
const SLOPES = { share: 0.35, out: 30 }
/** The middle is at most so much longer one way than the other, as a share. */
const ROUND = 0.42
/** As many as there are without a word about it: in the streets, and with those beyond the last of them. */
const CARS = { streets: 90, all: 115 }
/** Between two trees in a park and on the square, and from there to its edge. */
const TREES = { park: 8, square: 9, edge: 2.4 }

const boxOf = ([west, south, east, north]: Rect): Box => ({
  at: [mm((west + east) / 2), mm((south + north) / 2)],
  rotation: 0,
  half: [mm((east - west) / 2), mm((north - south) / 2)],
})

/** From edge to edge, with a point at each kerb it crosses. */
function straight(
  name: string,
  at: number,
  wide: number,
  across: readonly number[],
  isAvenue: boolean,
  size: number,
): Way {
  const kerb = kerbOf(isAvenue ? WIDE.street : WIDE.avenue)
  const end = size / 2 + PAST
  const cuts = [-end, ...across.flatMap((one) => [cm(one - kerb), cm(one + kerb)]), end]
  const line = cuts.flatMap((to, i) => {
    const from = cuts[i - 1]
    if (from === undefined) return [to]
    const pieces = Math.ceil((to - from) / STEP)
    return Array.from({ length: pieces }, (_, k) => mm(from + ((to - from) * (k + 1)) / pieces))
  })
  return { id: wayId(name), name, line: line.map((one): P2 => (isAvenue ? [at, one] : [one, at])), wide, through: true }
}

/** All that lies between the ways, and the pavements on the other side of the last ones: these go on a little where a way leaves. */
function blocksOf({ avenues, streets, columns, rows, middle }: Grid, isPark: (id: string) => boolean): Block[] {
  const own = columns.flatMap(([west, east], c) =>
    rows.map(([south, north], r): Block => {
      const id = blockId(c + 1, r + 1)
      const is = c + 1 === middle[0] && r + 1 === middle[1] ? 'square' : isPark(id) ? 'park' : undefined
      const box = boxOf([west - WALK, south - WALK, east + WALK, north + WALK])
      return { id, ...box, walk: WALK, ...(is && { is }) }
    }),
  )
  const strips: Rect[] = []
  /** `flip`: the numbers are those from south to north. */
  const beside = (list: Grid['columns'], ways: number[], ends: number[], [wide, other]: P2, flip: boolean) => {
    const [kerb, far] = [kerbOf(wide), kerbOf(other)]
    for (const [end, out] of [
      [ends[0]!, -1],
      [ends.at(-1)!, 1],
    ] as const) {
      const strip = (from: number, to: number, start: number, reach: number) => {
        const [near, away] = [end + out * (far + start), end + out * (far + reach)]
        const [low, high] = [Math.min(near, away), Math.max(near, away)]
        strips.push(flip ? [low, from, high, to] : [from, low, to, high])
      }
      for (const [from, to] of list) strip(from, to, 0, WALK)
      for (const [i, at] of ways.entries())
        for (const side of [-1, 1]) {
          const [a, b] = [at + side * kerb, at + side * (kerb + WALK)]
          // At the four corners the avenues have it.
          const isCorner = flip && (side < 0 ? i === 0 : i === ways.length - 1)
          strip(Math.min(a, b), Math.max(a, b), isCorner ? WALK : 0, RAMP)
        }
    }
  }
  beside(columns, avenues, streets, [WIDE.avenue, WIDE.street], false)
  beside(rows, streets, avenues, [WIDE.street, WIDE.avenue], true)
  return [...own, ...strips.map((rect): Block => ({ ...boxOf(rect), walk: WALK }))]
}

/** At each corner one gets over both ways. */
function crossingsOf({ avenues, streets }: Grid): Box[] {
  const [wide, narrow] = [kerbOf(WIDE.avenue), kerbOf(WIDE.street)]
  const off = CROSSING.off + CROSSING.half
  return avenues.flatMap((x) =>
    streets.flatMap((y) =>
      [-1, 1].flatMap((side): Box[] => [
        { at: [x, mm(y + side * (narrow + off))], rotation: 0, half: [wide, CROSSING.half] },
        { at: [mm(x + side * (wide + off)), y], rotation: 90, half: [narrow, CROSSING.half] },
      ]),
    ),
  )
}

/** All of it is paved: stalls in rows before the fountain, lamps at its edge. */
function squareOf({ columns, rows, middle }: Grid): Square & { rect: Rect } {
  const [[west, east], [south, north]] = [columns[middle[0] - 1]!, rows[middle[1] - 1]!]
  const box = boxOf([west, south, east, north])
  const [w, d] = box.half
  const radius = cm(reach(w, d))
  const { off } = rectCore([west, south, east, north])
  const spot = (x: number, y: number): Spot => ({ at: [mm(x), mm(y)], rotation: y > 0 ? 0 : 180 })
  return {
    rect: [west, south, east, north],
    radius,
    off,
    level: radius + 4,
    stalls: [1, -1].flatMap((side) => [-2, -1, 0, 1, 2].map((i) => spot(i * 4.2, side * (d - 6)))),
    lamps: [1, -1].flatMap((side) => [-1, 0, 1].map((i) => spot(i * (w - 1.2), side * (d - 1.2)))),
  }
}

/** Trees in the parks, not in rows, and along two edges of the square. */
function grovesOf({ seed }: Ask, blocks: readonly Block[], [west, south, east, north]: Rect): P2[] {
  const inParks = blocks.flatMap(({ id, is, at, half, walk }) => {
    if (is !== 'park') return []
    const [w, d] = [half[0] - walk - TREES.edge, half[1] - walk - TREES.edge]
    const [columns, rows] = [w, d].map((n) => Math.max(1, Math.round((2 * n) / TREES.park))) as P2
    return Array.from({ length: columns * rows }, (_, i): P2 => {
      const [c, r] = [i % columns, Math.floor(i / columns)]
      const by = (k: string) => 0.8 * (chance(seed, id!, 'tree', i, k) - 0.5)
      const spot = [((c + 0.5 + by('x')) / columns) * 2 - 1, ((r + 0.5 + by('y')) / rows) * 2 - 1]
      return [mm(at[0] + spot[0]! * w), mm(at[1] + spot[1]! * d)]
    })
  })
  const count = Math.floor((east - west - 2 * TREES.edge) / TREES.square)
  const rows = Array.from({ length: count + 1 }, (_, i) => mm((i - count / 2) * TREES.square))
    // Between them one comes in.
    .filter((x) => Math.abs(x) > 7)
    .flatMap((x): P2[] => [[x, mm(south + TREES.edge)], [x, mm(north - TREES.edge)]]) // prettier-ignore
  return [...rows, ...inParks]
}

/** On which sides there may be water: one of these has to have room for it. */
function shoresOf(wished: Wished | undefined): { x: boolean; y: boolean }[] {
  const { sea, river } = wished ?? {}
  if (!sea && !river) return []
  if (sea && river)
    return [
      { x: true, y: true },
      ...(sea === true ? [] : [{ x: sea === 'east' || sea === 'west', y: sea === 'north' || sea === 'south' }]),
    ]
  if (typeof sea === 'string') return [sea === 'east' || sea === 'west' ? { x: true, y: false } : { x: false, y: true }]
  return [
    { x: false, y: true },
    { x: true, y: false },
  ]
}

export function cityOf(ask: Ask): Plan {
  const { scenery, seed, size, room, roomOf, wished } = ask
  const { city, changes = {} } = scenery
  const names = namesOf(city!)
  const ids = { avenues: names.avenues.map(wayId), streets: names.streets.map(wayId) }
  /** Nothing for a style that isn't there: its houses are then of the one around it. */
  const roomOfAll = (id: string) => {
    const said = saidOf(scenery, id)
    return typeof said === 'object' && said.from !== undefined ? roomOf(said.from) : undefined
  }
  const roomIn: RoomIn = (column, row, side) => {
    const way = side === 's' || side === 'n' ? ids.streets[row - (side === 's' ? 1 : 0)]! : ids.avenues[column - (side === 'w' ? 1 : 0)]! // prettier-ignore
    return roomOfAll(blockId(column, row)) ?? roomOfAll(way) ?? room
  }
  const counts = { avenues: names.avenues.length, streets: names.streets.length, size, room }
  const tried = [...shoresOf(wished), { x: false, y: false }].map((isWet) => gridOf(counts, roomIn, isWet))
  const { grid, needs } = tried.find((one) => one.needs <= size) ?? tried.at(-1)!
  const isPark = (id: string) =>
    changes[id] === 'none' &&
    !Object.entries(changes).some(([one, said]) => one.startsWith(`${id}-`) && !isThingId(one, []) && said !== 'none')
  const blocks = blocksOf(grid, isPark)
  const told: City = { blocks, bounds: grid.bounds.map(mm) as Rect, crossings: crossingsOf(grid) }
  const { rect, ...square } = squareOf(grid)
  const [west, south, east, north] = rect
  const paving: P2[] = [[west, south], [east, south], [east, north], [west, north]] // prettier-ignore
  const ways = [
    ...names.avenues.map((name, i) => straight(name, grid.avenues[i]!, WIDE.avenue, grid.streets, true, size)),
    ...names.streets.map((name, i) => straight(name, grid.streets[i]!, WIDE.street, grid.avenues, false, size)),
  ]
  const lined = ways.filter(({ id }) => chance(seed, 'outside', 'avenue', id) < 0.5)
  const { off } = rectCore(told.bounds)
  return {
    square,
    paving,
    ways,
    city: told,
    plotsOn: (lie) => cityPlots({ grid, seed, size, roomIn }, ids, lie),
    core: () => rectCore(told.bounds),
    central: centralOf(grid, room),
    isPaved: (p) => pointInPolygon(p, paving) || isWalk(told, p),
    signs: (way) => signsOf(way, grid),
    lined: (lined.length ? lined : ways.slice(0, 1)).map(({ id }) => id),
    groves: grovesOf(ask, blocks, rect),
    slopes: (p) => SLOPES.share + (1 - SLOPES.share) * smooth(off(p) / SLOPES.out),
    usual: {
      fields: false,
      gardens: 'open',
      signals: true,
      cars: city!.outskirts === 0 ? CARS.streets : CARS.all,
      pavements: true,
    },
    ...(needs > size && { short: Math.ceil(needs / 10) * 10 }),
  }
}

/** Behind the crossing that is nearest to the square. */
function signsOf({ line, wide }: Way, { avenues, streets }: Grid): Beside[] {
  const [first, second] = [line[0]!, line[1]!]
  const isAvenue = first[0] === second[0]
  const [across, kerb, begin] = isAvenue
    ? [streets, kerbOf(WIDE.street), first[1]]
    : [avenues, kerbOf(WIDE.avenue), first[0]]
  const nearest = across.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a))
  const middle = Math.abs(nearest - begin)
  const off = kerb + CROSSING.off + 2 * CROSSING.half + SIGN
  return [middle + off, middle - off].flatMap((metres) =>
    ([1, -1] as const).map((side): Beside => [metres, side, kerbOf(wide) + SIGN]),
  )
}

/** 1 for the houses that look at the square, 0 for those at the corners of the city. */
function centralOf({ columns, rows, middle }: Grid, { deep }: Room): (p: P2) => number {
  /** From the houses across the way to the last ones, on the longer side of the square. */
  const reachOf = (list: readonly [number, number][], at: number, wide: number) => {
    const near = list[at - 1]![1] + 2 * (kerbOf(wide) + WALK) + deep / 2
    return { near, far: Math.max(0, Math.max(-list[0]![0], list.at(-1)![1]) - deep / 2 - near) }
  }
  const [x, y] = [reachOf(columns, middle[0], WIDE.avenue), reachOf(rows, middle[1], WIDE.street)]
  // A city that is much longer than wide: houses back to back are never as different as its middle and its edge.
  const least = ROUND * Math.max(x.far, y.far, 1)
  const share = (n: number, { near, far }: typeof x) =>
    Math.min(far, Math.max(0, Math.abs(n) - near)) / Math.max(far, least)
  const most = reach(share(Infinity, x), share(Infinity, y)) || 1
  return (p) => cm(1 - reach(share(p[0], x), share(p[1], y)) / most)
}
