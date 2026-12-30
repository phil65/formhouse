/** The ways through the gaps between houses that stand already: from every door to the streets there are. */
import type { P2 } from '../../house/schema.js'
import { pointInPolygon } from '../../house/plan.js'
import { aheadOf } from '../box.js'
import { mm, point, reach, towards } from '../dice.js'
import { nearestOn } from '../ground.js'
import type { Box } from '../schema.js'
import type { Streets } from './types.js'

const CELL = 0.7
/** The narrowest gap one goes through, half of it, seen from the middle of a cell. */
const LEAST = 0.68
/** From this far on the middle of a gap is no better than beside it. */
const EASY = 2
/** Ground further than this from any wall is a field. */
const OUT = 3.6
/** Two cells in one number. */
const TWO = 2 ** 20
const WIDEST = 3.6
const NARROWEST = 1.6
/** Half of a gap a lane goes to some trouble for. */
const WISHED = 1.15
/** Between a lane and the wall beside it. */
const GAP = 0.13

/** So dear a link may be, about 30 for each metre, and so many metres one has to walk without it. */
const LINK = 2000
const ROUND = 60
const MOST_LINKS = 9
const MOST_LANES = 70

export interface Lane {
  line: P2[]
  wide: number
}

type Fronted = Box & { front: P2; into: number }

export function lanesBetween(
  houses: readonly Fronted[],
  paths: readonly (readonly [P2, P2])[],
  streets: Streets,
): Lane[] {
  if (!houses.length) return []
  // A house can still go where a lane has no room, the court can't.
  const courts = (streets.sites ?? []).map(({ at, rotation, half: [w, d] }) => ({
    at,
    rotation,
    half: [w + 0.4, d + 0.4] as P2,
  }))
  const boxes: Box[] = [...houses, ...courts]
  const edge = Math.max(...boxes.flatMap(({ at }) => at.map(Math.abs))) + 16
  const n = Math.ceil((2 * edge) / CELL)
  const spot = (cell: number): P2 => [mm((cell % n) * CELL - edge), mm(Math.floor(cell / n) * CELL - edge)]
  const cellAt = ([x, y]: P2) => Math.round((y + edge) / CELL) * n + Math.round((x + edge) / CELL)

  // How much room there is around each cell, up to what matters.
  const room = new Float32Array(n * n).fill(OUT + 1)
  for (const { at, rotation, half } of boxes) {
    const r = reach(...half) + OUT
    const first = cellAt([at[0] - r, at[1] - r])
    const [c, s] = towards(rotation)
    const [x, y] = [(first % n) * CELL - edge - at[0], Math.floor(first / n) * CELL - edge - at[1]]
    for (let j = 0; j * CELL <= 2 * r; j++)
      for (let i = 0; i * CELL <= 2 * r; i++) {
        const [dx, dy] = [x + i * CELL, y + j * CELL]
        const off = mm(Math.max(Math.abs(dx * c + dy * s) - half[0], Math.abs(dy * c - dx * s) - half[1]))
        const cell = first + j * n + i
        if (off < room[cell]!) room[cell] = off
      }
  }

  /** All cells around a line. */
  function* beside(line: readonly P2[], r: number) {
    const k = Math.ceil(r / CELL)
    for (const [i, b] of line.slice(1).entries()) {
      const a = line[i]!
      const steps = Math.ceil(reach(b[0] - a[0], b[1] - a[1]) / Math.max(1, r))
      for (let m = 0; m <= steps; m++) {
        const p = [a[0] + ((b[0] - a[0]) * m) / steps, a[1] + ((b[1] - a[1]) * m) / steps] as P2
        if (Math.max(...p.map(Math.abs)) > edge - r - 1) continue
        const middle = cellAt(p)
        for (let j = -k; j <= k; j++) for (let x = -k; x <= k; x++) yield middle + j * n + x
      }
    }
  }
  // From door to door is where people walk. Round the back it is further.
  const worn = new Uint8Array(n * n)
  for (const path of paths) for (const cell of beside(path, 2)) worn[cell] = 1

  const price = Uint8Array.from(room, (free, cell) =>
    Math.round((2 + 3 * Math.max(0, EASY - free)) * (worn[cell] ? 1 : 3)),
  )

  /** The cheapest way from each cell to the nearest of these. */
  function flood(from: readonly number[]) {
    const far = new Int32Array(n * n).fill(-1)
    const back = new Int32Array(n * n).fill(-1)
    const root = new Int32Array(n * n)
    // Each cell with the one before it, by what it costs to get there.
    const open: number[][] = [from.map((cell) => cell * TWO)]
    for (let cost = 0; cost < open.length; cost++)
      for (const pair of open[cost] ?? []) {
        const cell = Math.floor(pair / TWO)
        if (far[cell]! >= 0) continue
        far[cell] = cost
        back[cell] = (pair % TWO) - 1
        root[cell] = back[cell]! < 0 ? cell : root[back[cell]!]!
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const to = cell + dy * n + dx
            const free = room[to] ?? 0
            if (free < LEAST || free > OUT || far[to]! >= 0) continue
            const next = cost + price[to]! * (dx && dy ? 14 : 10)
            ;(open[next] ??= []).push(to * TWO + cell + 1)
          }
      }
    return { far, back, root }
  }

  const square = streets.open[0]!.outline
  const rim = [...square, square[0]!]
  const roads = streets.ways.map(({ line, wide }) => ({ line, wide }))
  const streetCells = new Set<number>()
  for (const { line, wide } of roads)
    for (const cell of beside(line, wide / 2))
      if (!streetCells.has(cell) && nearestOn(line, spot(cell)).far < wide / 2 - 0.3) streetCells.add(cell)
  for (const cell of beside([square[0]!, square[2]!], Math.max(...square.map((p) => reach(...p)))))
    if (!streetCells.has(cell) && pointInPolygon(spot(cell), square)) streetCells.add(cell)
  const { far, back } = flood([...streetCells])
  const climb = (cell: number, back: Int32Array) => {
    const path = [cell]
    while (back[path.at(-1)!]! >= 0) path.push(back[path.at(-1)!]!)
    return path
  }
  const taken = new Set<number>()
  const lanes: Lane[] = []
  const near = (cell: number, r: number) => {
    const k = Math.ceil(r / CELL)
    let [best, least] = [-1, r / CELL + 0.01]
    for (let j = -k; j <= k; j++)
      for (let i = -k; i <= k; i++) {
        const other = cell + j * n + i
        if ((taken.has(other) || streetCells.has(other)) && reach(i, j) < least) [best, least] = [other, reach(i, j)]
      }
    return best
  }

  const fits = (line: readonly P2[], r: number, walls: Box[]) =>
    line.slice(1).every((b, i) => {
      const a = line[i]!
      const step: P2 = [b[0] - a[0], b[1] - a[1]]
      return walls.every((box) => {
        const half: P2 = [box.half[0] + r, box.half[1] + r]
        const ahead = aheadOf({ at: box.at, rotation: box.rotation, half }, a, step)
        return ahead === undefined || ahead > 1
      })
    })

  /** Where a lane meets another one, or a street, it ends on its middle line. */
  function onto(p: P2): P2 {
    const all = [...roads, ...lanes, { line: rim }].map(({ line }) => nearestOn(line, p))
    return all.reduce((a, b) => (b.far < a.far ? b : a)).at.map(mm) as P2
  }

  /** Move the bends that come too near to a corner towards the middle of the gap. */
  function ease(line: P2[], walls: Box[], end: number) {
    const free = (i: number, p: P2) => {
      const pieces = [line[i - 1]!, p, ...line.slice(i + 1, i + 2)]
      let r = WISHED
      while (r > 0.3 && !fits(pieces, r, walls)) r -= 0.1
      return r
    }
    for (let round = 0; round < 4; round++)
      for (let i = 1; i < end; i++) {
        let best = { p: line[i]!, r: free(i, line[i]!) }
        if (best.r === WISHED) continue
        for (const far of [0.25, 0.5, 0.9])
          for (let angle = 0; angle < 360; angle += 45) {
            const p = point(angle, far, line[i]!)
            const r = best.r < WISHED ? free(i, p) : 0
            if (r > best.r) best = { p, r }
          }
        line[i] = best.p
      }
  }

  /** As long as it runs side by side with another lane it is still that one. */
  function leaving(cells: number[]) {
    const first = cells.findIndex((cell) => lanes.every(({ line }) => nearestOn(line, spot(cell)).far > 0.8))
    return cells.slice(Math.max(0, first - 1))
  }

  /** Pull the cells of a path into a few straight pieces, as wide as the gap lets them be. */
  function draw(cells: readonly number[], ends: (P2 | undefined)[]) {
    const points = cells.map(spot)
    points[0] = ends[0] ?? points[0]!
    if (ends[1]) points.push(ends[1])
    const line = [points[0]!]
    const [xs, ys] = [0, 1].map((k) => points.map((p) => p[k]!)) as [number[], number[]]
    const [west, east, south, north] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const walls = boxes.filter(({ at: [x, y], half }) => {
      const r = reach(...half) + 3
      return x + r > west && x - r < east && y + r > south && y - r < north
    })
    for (let i = 0; i < points.length - 1;) {
      let to = i + 1
      for (let j = i + 2; j < Math.min(points.length, i + 45); j += j < i + 8 ? 1 : 3) {
        const inner = points.slice(i + 1, j)
        const piece = [points[i]!, points[j]!]
        if (inner.some((p) => nearestOn(piece, p).far > 1.1)) break
        const free = Math.min(...cells.slice(i + 1, j).map((cell) => room[cell]!))
        if (fits(piece, Math.min(1.6, free * 0.92), walls)) to = j
      }
      line.push(points[to]!)
      i = to
    }
    if (!fits(line, WISHED, walls)) ease(line, walls, ends[1] ? line.length - 1 : line.length)
    let wide = WIDEST
    while (wide > NARROWEST && !fits(line, wide / 2 + GAP, walls)) wide = mm(wide - 0.1)
    lanes.push({ line, wide })
    for (const cell of cells) taken.add(cell)
  }

  // The longest first: on its way it passes the doors of the others.
  const doors = houses
    .map(({ front, into }) => cellAt(point(into, -1.3, front)))
    .filter((cell) => far[cell]! >= 0)
    .sort((a, b) => far[b]! - far[a]! || a - b)
  for (const door of doors) {
    if (near(door, 2.4) >= 0) continue
    const path = climb(door, back)
    const end = path.findIndex((cell) => near(cell, 1.5) >= 0)
    if (end < 0) continue
    const cells = leaving(path.slice(0, end + 1).toReversed())
    draw(cells, [onto(spot(cells[0]!)), undefined])
  }
  for (const link of links()) {
    const cells = leaving(leaving(link).toReversed())
    draw(cells, [onto(spot(cells[0]!)), onto(spot(cells.at(-1)!))])
  }
  return lanes.slice(0, MOST_LANES)

  /** Two blind ends with a gap between them, where the way round by the streets is long. */
  function links() {
    const { far: off, back: to, root } = flood([...streetCells, ...taken])
    const apart = (a: number, b: number) => reach((a % n) - (b % n), Math.floor(a / n) - Math.floor(b / n))
    // The best of those side by side in the same gap.
    const found = new Map<number, { a: number; b: number; cost: number }>()
    for (let a = 0; a < off.length; a++) {
      if (off[a]! <= 0) continue
      for (const b of [a + 1, a + n]) {
        const cost = off[a]! + (off[b] ?? 0)
        if (cost > LINK || off[b]! <= 0 || apart(root[a]!, root[b]!) < 9) continue
        const patch = Math.floor(a / n / 6) * n + Math.floor((a % n) / 6)
        if (cost < (found.get(patch)?.cost ?? Infinity)) found.set(patch, { a, b, cost })
      }
    }
    const links: number[][] = []
    const middles: P2[] = []
    for (const { a, b } of [...found.values()].sort((p, q) => p.cost - q.cost || p.a - q.a)) {
      const middle = spot(a)
      if (middles.some((p) => reach(p[0] - middle[0], p[1] - middle[1]) < 18)) continue
      // Down both ways to where they meet, or to the streets.
      const [one, other] = [climb(root[a]!, back), climb(root[b]!, back)]
      const steps = new Map(one.map((cell, i) => [cell, i]))
      const j = other.findIndex((cell) => steps.has(cell))
      const walk = j < 0 ? one.length + other.length + apart(one.at(-1)!, other.at(-1)!) : j + steps.get(other[j]!)!
      if (walk * CELL < ROUND) continue
      middles.push(middle)
      links.push([...climb(a, to).toReversed(), ...climb(b, to)])
      if (links.length === MOST_LINKS) break
    }
    return links
  }
}
