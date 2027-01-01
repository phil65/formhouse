/** Where the faces of a wall begin and end, what is cut out of them and how far down they go: for the builders and `quantities`. */
import { clipAll, type Half } from './clipping.js'
import { outlineOf, PROBE, roomBeside } from './doors.js'
import { wallDirection, wallLength, wallPoint } from './plan.js'
import { planeHeight, roofPlanes } from './roof.js'
import type { Opening, P2, Wall } from './schema.js'
import { inRect, planesAt, type Storey, storeyOf, wallTop } from './tops.js'

/** How far the base of the house stands out. */
export const PLINTH_DEPTH = 0.02

/** Where the two faces of a wall begin and end, as distances along its centre line. */
export interface Joint {
  /** Distance of the face's end from the centre line's end; positive = shorter. */
  left: number
  right: number
  /** Where a face that ends before the next wall's is closed, on the plan: up to here by this wall. */
  leftTip?: P2 | undefined
  rightTip?: P2 | undefined
  /** Where the next wall's face ends, on the plan, when one of the two is closed there. */
  leftNext?: P2 | undefined
  rightNext?: P2 | undefined
  /** Walls that share the end point. */
  neighbours: { wall: Wall; atStart: boolean }[]
  /** Ends at the face of a wall that runs through. */
  butt: boolean
}

export const same = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.02

/**
 * How far from their common end the face of a wall `h` thick (half of it) meets that of the next one, `turn` away.
 * `short`: it ends before that, at a sharp corner or at a thinner wall in the same line.
 */
function mitre(h: number, next: number, extra: number, turn: number): { reach: number; short: boolean } {
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
  if (Math.abs(sin) < 0.05) return { reach: 0, short: cos < 0 && h > next + extra + 1e-3 }
  const reach = (next + extra + h * cos) / sin
  const most = 2 * Math.max(h, next + extra)
  return { reach: Math.max(-most, Math.min(most, reach)), short: reach < -most }
}

/** How the wall's end meets its neighbours; `extra` = the same for faces that much further out. */
export function joint(walls: Wall[], wall: Wall, atStart: boolean, extra = 0): Joint {
  const end = atStart ? wall.from : wall.to
  const [dx, dy] = wallDirection(wall)
  // Away from the end; left and right are seen in that direction first.
  const u: P2 = atStart ? [dx, dy] : [-dx, -dy]
  const h = wall.thickness / 2 + extra

  for (const other of walls) {
    if (other === wall || same(other.from, end) || same(other.to, end)) continue
    const [ox, oy] = wallDirection(other)
    const rel: P2 = [end[0] - other.from[0], end[1] - other.from[1]]
    const s = rel[0] * ox + rel[1] * oy
    let n: P2 = [-oy, ox]
    if (n[0] * u[0] + n[1] * u[1] < 0) n = [oy, -ox]
    const offset = rel[0] * n[0] + rel[1] * n[1]
    const reach = other.thickness / 2
    const facing = n[0] * u[0] + n[1] * u[1]
    if (s < 0 || s > wallLength(other) || Math.abs(offset) > reach + 0.02 || facing < 0.2) continue
    const across = -u[1] * n[0] + u[0] * n[1]
    const left = (reach - offset - h * across) / facing
    const right = (reach - offset + h * across) / facing
    return { ...(atStart ? { left, right } : { left: right, right: left }), neighbours: [], butt: true }
  }

  const neighbours = walls.flatMap((other) => {
    if (other === wall) return []
    if (same(other.from, end)) return [{ wall: other, atStart: true }]
    if (same(other.to, end)) return [{ wall: other, atStart: false }]
    return []
  })
  let [left, right] = [0, 0]
  let [leftTip, rightTip, leftNext, rightNext]: (P2 | undefined)[] = []
  let [nextLeft, nextRight] = [Infinity, Infinity]
  for (const other of neighbours) {
    const d = wallDirection(other.wall)
    const v: P2 = other.atStart ? d : [-d[0], -d[1]]
    const angle = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])
    /** `side`: 1 = the left face, -1 = the right one. */
    const meet = (turn: number, side: 1 | -1): [number, P2 | undefined, P2 | undefined] => {
      const half = other.wall.thickness / 2
      const { reach, short } = mitre(h, half, extra, turn)
      const theirs = mitre(half + extra, wall.thickness / 2, extra, turn)
      const corner = ([x, y]: P2, along: number, across: number): P2 => [
        end[0] + x * along - y * across,
        end[1] + y * along + x * across,
      ]
      const [mine, next] = [corner(u, reach, side * h), corner(v, theirs.reach, -side * (half + extra))]
      if (!short) return [reach, undefined, theirs.short ? next : undefined]
      // Where both are short each closes its half.
      const tip: P2 = theirs.short ? [(mine[0] + next[0]) / 2, (mine[1] + next[1]) / 2] : next
      return [reach, tip, tip]
    }
    const ccw = (angle + 2 * Math.PI) % (2 * Math.PI)
    if (ccw < nextLeft) [nextLeft, [left, leftTip, leftNext]] = [ccw, meet(ccw, 1)]
    const cw = 2 * Math.PI - ccw
    if (cw < nextRight) [nextRight, [right, rightTip, rightNext]] = [cw, meet(cw, -1)]
  }
  const sides = atStart
    ? { left, right, leftTip, rightTip, leftNext, rightNext }
    : { left: right, right: left, leftTip: rightTip, rightTip: leftTip, leftNext: rightNext, rightNext: leftNext }
  return { ...sides, neighbours, butt: false }
}

/** A point of the plan as [distance along the wall, to its left]. */
export function onWall(wall: Wall, [x, y]: P2): P2 {
  const [dx, dy] = wallDirection(wall)
  const [px, py] = [x - wall.from[0], y - wall.from[1]]
  return [px * dx + py * dy, py * dx - px * dy]
}

/** The shape of an opening in the wall's face [distance along the wall, height above the ground]. */
export interface Hole {
  opening: Opening
  /** Clipped by the slope of the roof, not by the cut of a floor view. */
  outline: P2[]
}

/** The limits of an opening and its trim on both faces of the wall. */
export function openingCuts(context: Storey, wall: Wall, opening: Opening): Half[] {
  const h = wall.thickness / 2
  const top = wallTop({ ...context, cut: Infinity }, wall, opening.at)
  const slopes = planesAt(top, wallPoint(wall, opening.at)).flatMap((height) =>
    [h, -h].map(
      (t): Half =>
        (p) =>
          height(wallPoint(wall, p[0], t)) - 0.05 - p[1],
    ),
  )
  return [(p) => top.limit - p[1], ...slopes]
}

export function wallHoles(context: Storey, wall: Wall): Hole[] {
  const { elevation } = context
  return wall.openings.flatMap((opening) => {
    const low = elevation + opening.sill
    const outline = clipAll(
      outlineOf(opening).map(([x, z]): P2 => [opening.at + x, low + z]),
      openingCuts(context, wall, opening),
    )
    return outline.length ? [{ opening, outline }] : []
  })
}

/** Distances along the wall where anything changes: openings, rooms, roof slopes. */
export function breaks(context: Storey, wall: Wall, holes: Hole[]): number[] {
  const { house, floor, above, below, ceiling, next, cut } = context
  const length = wallLength(wall)
  const h = wall.thickness / 2
  const found = holes.flatMap((hole) => hole.outline.map((p) => p[0]))

  /** Zero of a function that is linear along the wall. */
  const zero = (f: (s: number) => number) => {
    const [a, b] = [f(0), f(1)]
    if (Math.abs(b - a) > 1e-9) found.push(a / (a - b))
  }
  for (const offset of [h + PROBE, -h - PROBE]) {
    const at = (s: number) => wallPoint(wall, s, offset)
    for (const { outline } of [floor, above, below].flatMap((f) => f?.rooms ?? [])) {
      outline.forEach((a, i) => {
        const b = outline[(i + 1) % outline.length]!
        const side = (p: P2) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
        const [d0, d1] = [side(at(0)), side(at(1))]
        if (Math.abs(d1 - d0) < 1e-9) return
        const s = d0 / (d0 - d1)
        const p = at(s)
        const l = Math.hypot(b[0] - a[0], b[1] - a[1])
        const along = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l
        if (along > -0.01 && along < l + 0.01) found.push(s)
      })
    }
  }
  for (const offset of [h, -h]) {
    const at = (s: number) => wallPoint(wall, s, offset)
    const heights = house.roofs.flatMap((roof) => {
      const [w, s, e, n] = roof.rect
      for (const v of [w, e]) zero((d) => at(d)[0] - v)
      for (const v of [s, n]) zero((d) => at(d)[1] - v)
      return roofPlanes(roof).map((plane) => (d: number) => planeHeight(plane, ...at(d)))
    })
    heights.forEach((f, i) => {
      for (const z of [ceiling, next, cut]) if (z !== undefined) zero((d) => f(d) - z)
      for (const g of heights.slice(0, i)) zero((d) => f(d) - g(d))
    })
  }
  const sorted = [0, ...found.filter((s) => s > 1e-3 && s < length - 1e-3).toSorted((a, b) => a - b), length]
  return sorted.filter((s, i) => i === 0 || s - sorted[i - 1]! > 1e-4)
}

/** How far down a wall goes. Without a room underneath an outer one also covers the edge of the slab it stands on. */
export function wallBottom({ house, index, below, elevation }: Storey, wall: Wall, distance: number): number {
  if (!below || !wall.exterior || roomBeside(below, wall, distance, 1) || roomBeside(below, wall, distance, -1))
    return elevation
  return storeyOf(house, index - 1).ceiling
}

/** The space under a lower roof that only covers what is beside the wall, in the wall's face. */
export function lowerRoof(
  { house }: Storey,
  wall: Wall,
  distance: number,
  side: number,
  face: (s: number) => P2,
): Half[] | undefined {
  const beside = wallPoint(wall, distance, side * (wall.thickness / 2 + PROBE))
  const centre = wallPoint(wall, distance)
  const roof = house.roofs.find((r) => inRect(beside, r.rect) && !inRect(centre, r.rect))
  return (
    roof &&
    roofPlanes(roof).map(
      (plane): Half =>
        (p) =>
          planeHeight(plane, ...face(p[0])) - p[1],
    )
  )
}
