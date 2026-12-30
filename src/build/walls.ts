/** Walls: a grid of quads around the openings, on both sides, closed at the top and at free ends. */
import type * as THREE from 'three'
import { frameDepth, outerSide, outlineOf, PROBE, roomBeside } from '../house/doors.js'
import { bounds, roomAt, wallDirection, wallLength, wallPoint } from '../house/plan.js'
import { planeHeight, roofPlanes } from '../house/roof.js'
import type { Opening, P2, Wall } from '../house/schema.js'
import type { FloorContext } from './context.js'
import {
  CAP,
  CEILING,
  facade,
  floorContext,
  inRect,
  planesAt,
  sideMaterial,
  standsOnGround,
  topHeight,
  wallTop,
} from './context.js'
import type { Half } from './geometry.js'
import {
  Builder,
  clip,
  clipAll,
  convexParts,
  counterClockwise,
  edges,
  rect,
  subtract,
  subtractEach,
} from './geometry.js'
import { SASH } from './openings.js'

/** How far the base of the house stands out. */
export const PLINTH_DEPTH = 0.02
/** Walls and base go a little into the ground. */
export const BURIED = -0.1

/** Where the two faces of a wall begin and end, as distances along its centre line. */
interface Joint {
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

const same = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.02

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
function joint(walls: Wall[], wall: Wall, atStart: boolean, extra = 0): Joint {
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
function onWall(wall: Wall, [x, y]: P2): P2 {
  const [dx, dy] = wallDirection(wall)
  const [px, py] = [x - wall.from[0], y - wall.from[1]]
  return [px * dx + py * dy, py * dx - px * dy]
}

/** Whether a point is no further out than the faces of a wall. */
const isWithin = (wall: Wall, p: P2 | undefined): p is P2 =>
  p !== undefined && Math.abs(onWall(wall, p)[1]) < wall.thickness / 2 + 1e-6

/** The plan of the whole wall between its joints: [along, left]. */
function planOf(wall: Wall, start: Joint, end: Joint): P2[] {
  const [length, h] = [wallLength(wall), wall.thickness / 2]
  // A step between two thicknesses belongs to the thicker wall; else the outline of the thinner one would cross itself.
  const tip = (p: P2 | undefined): P2[] => (isWithin(wall, p) ? [onWall(wall, p)] : [])
  return [
    [start.left, h],
    ...tip(start.leftNext),
    ...(start.butt ? [] : [[0, 0] as P2]),
    ...tip(start.rightNext),
    [start.right, -h],
    [length - end.right, -h],
    ...tip(end.rightNext),
    ...(end.butt ? [] : [[length, 0] as P2]),
    ...tip(end.leftNext),
    [length - end.left, h],
  ]
}

/** The ground a wall stands on, among the others of its floor. */
export const footprintOf = (walls: Wall[], wall: Wall): P2[] =>
  planOf(wall, joint(walls, wall, true), joint(walls, wall, false)).map((p) => wallPoint(wall, ...p))

/** The shape of an opening in the wall's face [distance along the wall, height above the ground]. */
export interface Hole {
  opening: Opening
  /** Clipped by the slope of the roof, not by the cut of a floor view. */
  outline: P2[]
}

export function wallHoles(context: FloorContext, wall: Wall): Hole[] {
  const { elevation } = context
  const h = wall.thickness / 2
  return wall.openings.flatMap((opening) => {
    const top = wallTop({ ...context, cut: Infinity }, wall, opening.at)
    const slopes = planesAt(top, wallPoint(wall, opening.at)).flatMap((height) =>
      [h, -h].map(
        (t): Half =>
          (p) =>
            height(wallPoint(wall, p[0], t)) - 0.05 - p[1],
      ),
    )
    const low = elevation + opening.sill
    const outline = clipAll(
      outlineOf(opening).map(([x, z]): P2 => [opening.at + x, low + z]),
      [(p) => top.limit - p[1], ...slopes],
    )
    return outline.length ? [{ opening, outline }] : []
  })
}

/** Distances along the wall where anything changes: openings, rooms, roof slopes. */
function breaks(context: FloorContext, wall: Wall, holes: Hole[]): number[] {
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

export function buildWall(context: FloorContext, walls: Wall[], wall: Wall, holes: Hole[]): THREE.Group {
  const { floor, elevation, below, lib, cut, view, roofs: shown } = context
  const b = new Builder()
  const length = wallLength(wall)
  const h = wall.thickness / 2
  const [dx, dy] = wallDirection(wall)
  const start = joint(walls, wall, true)
  const end = joint(walls, wall, false)
  const stops = breaks(context, wall, holes)
  const plinth = wall.exterior && standsOnGround(context)
  const [outerStart, outerEnd] = plinth
    ? [joint(walls, wall, true, PLINTH_DEPTH), joint(walls, wall, false, PLINTH_DEPTH)]
    : [start, end]
  const cellar = plinth ? cellarHoles(context, wall) : []
  const levels = [...new Set(holes.flatMap((hole) => hole.outline.map((p) => Math.round(p[1] * 1e4) / 1e4)))].toSorted(
    (x, y) => x - y,
  )
  const visible = new Set(shown.map((roof) => roof.id))

  const underside = below ? floorContext(context, context.index - 1).ceiling : elevation
  /** Without a room underneath, the wall also covers the edge of the slab it stands on. */
  const bottomAt = (s: number) => {
    if (!below || !wall.exterior || roomBeside(below, wall, s, 1) || roomBeside(below, wall, s, -1)) return elevation
    return underside
  }

  // To cap the wall piece by piece.
  const footprint = planOf(wall, start, end)

  for (let i = 0; i < stops.length - 1; i++) {
    const [first, last] = [i === 0, i === stops.length - 2]
    const [from, to] = [stops[i]!, stops[i + 1]!]
    const middle = (from + to) / 2
    const top = wallTop(context, wall, middle)
    const bottom = bottomAt(middle)

    for (const side of [1, -1] as const) {
      const key = side === 1 ? 'left' : 'right'
      const lo = first ? start[key] : Math.max(from, start[key])
      const hi = last ? length - end[key] : Math.min(to, length - end[key])
      if (hi - lo < 1e-4) continue
      const face = (s: number) => wallPoint(wall, s, side * h)
      const toward: P2 = [-dy * side, dx * side]
      const sample = Math.min(Math.max((lo + hi) / 2, 0.001), length - 0.001)
      const [z0, z1] = [topHeight(top, face(lo)), topHeight(top, face(hi))]
      const paint = (outline: P2[], material: THREE.Material) => {
        for (const part of bands(outline, levels)) {
          b.face(
            part.map((p) => [...face(p[0]), p[1]]),
            part.map((p) => [side === 1 ? length - p[0] : p[0], p[1]]),
            material,
            [...toward, 0],
          )
        }
      }

      const high = Math.max(z0, z1)
      if (high > bottom + 1e-3) {
        const slope: Half = (p) => z0 + ((z1 - z0) * (p[0] - lo)) / (hi - lo) - p[1]
        let pieces = [clip(rect(lo, bottom, hi, high), slope)].filter((p) => p.length)
        for (const hole of holes) {
          if (hole.outline.some((p) => p[0] > lo) && hole.outline.some((p) => p[0] < hi)) {
            pieces = pieces.flatMap((piece) => subtract(piece, edges(hole.outline)))
          }
        }
        const material = sideMaterial(context, wall, sample, side)
        // Beside a lower part (a garage): above its roof the wall is outdoors again.
        const lower = wall.exterior && cut === undefined ? lowerRoof(context, wall, sample, side, face) : undefined
        for (const piece of pieces) {
          if (!lower) {
            paint(piece, material)
            continue
          }
          for (const part of subtract(piece, lower)) paint(part, lib.get(facade(wall)))
          const inside = clipAll(piece, lower)
          if (inside.length) paint(inside, material)
        }
      }

      if (plinth && !roomBeside(floor, wall, sample, side)) {
        const [p0, p1] = [first ? outerStart[key] : from, last ? length - outerEnd[key] : to]
        const out = (s: number) => wallPoint(wall, s, side * (h + PLINTH_DEPTH))
        const stone = lib.get('stone')
        let pieces = [rect(p0, BURIED, p1, elevation)]
        for (const { outline } of cellar) pieces = subtractEach(pieces, edges(outline))
        for (const piece of pieces) {
          b.face(
            piece.map((p) => [...out(p[0]), p[1]]),
            piece.map((p) => [p[0] * -side, p[1]]),
            stone,
            [...toward, 0],
          )
        }
        const ledge = [out(p0), out(p1), face(hi), face(lo)]
        b.level(ledge, elevation, stone)
      }
    }

    // On top: visible in a floor view, and where neither a roof nor a floor covers the wall.
    const centre = wallPoint(wall, middle)
    const underRoof =
      top.roofs.length > 0 &&
      Math.max(...top.roofs.map((roof) => topHeight({ ...top, limit: Infinity, roofs: [roof] }, centre))) <
        top.limit + 1e-3
    // A floor view cuts through windows and doors: no cap over them.
    const cutOpen =
      cut !== undefined &&
      holes.some(({ outline }) => {
        const [x0, , x1] = bounds(outline)
        if (middle <= x0 || middle >= x1) return false
        // Of a round one what is over this place.
        const there = clipAll(outline, [(p) => p[0] - middle + 1e-3, (p) => middle + 1e-3 - p[0]])
        const [, z0, , z1] = bounds(there.length ? there : outline)
        return z0 < cut - 1e-3 && z1 > cut - 1e-3
      })
    let cell = footprint
    if (!first) cell = clip(cell, (p) => p[0] - from)
    if (!last) cell = clip(cell, (p) => to - p[0])
    if (cell.length && !cutOpen && !(underRoof && top.roofs.every((roof) => visible.has(roof.id)))) {
      const material = lib.get(floor.id === view ? CAP : wall.exterior ? facade(wall) : CEILING)
      const sink = top.covered && cut === undefined ? 0.003 : 0
      for (const part of convexParts(cell)) {
        const plan = part.map((p) => wallPoint(wall, ...p))
        const heights = plan.map((p) => topHeight(top, p) - sink)
        if (Math.max(...heights) <= bottom + 1e-3) continue
        b.face(
          plan.map((p, k) => [...p, heights[k]!]),
          part,
          material,
          [0, 0, 1],
        )
      }
    }
    if (cell.length && bottom < elevation - 1e-3) {
      const outline = cell.map((p) => wallPoint(wall, ...p))
      b.level(outline, bottom, lib.get(facade(wall)), false)
    }
  }

  for (const [here, outer, atStart] of [
    [start, outerStart, true],
    [end, outerEnd, false],
  ] as const) {
    if (here.butt) continue
    const inwards = atStart ? 0.01 : length - 0.01
    const top = wallTop(context, wall, inwards)
    const at = (s: number, t: number) => wallPoint(wall, atStart ? s : length - s, t)
    const outwards: P2 = atStart ? [-dx, -dy] : [dx, dy]
    const [left, right] = [at(here.left, h), at(here.right, -h)]
    // Where its face ends before the next wall's.
    for (const [corner, tip, out, outTip, side] of [
      [left, here.leftTip, at(outer.left, h + PLINTH_DEPTH), outer.leftTip, 1],
      [right, here.rightTip, at(outer.right, -h - PLINTH_DEPTH), outer.rightTip, -1],
    ] as const) {
      // To the side one sees the face from: with a thicker wall behind the corner that is back along this one.
      const away = (from: P2, to: P2): P2 => {
        const by = side * (atStart ? 1 : -1)
        return [by * (to[1] - from[1]), by * (from[0] - to[0])]
      }
      if (tip) {
        const low = bottomAt(inwards)
        const material = sideMaterial(context, wall, inwards, side)
        b.strip(corner, tip, low, (r) => Math.max(low, topHeight(top, r)), material, away(corner, tip))
      }
      if (!plinth || !(tip || outTip) || roomBeside(floor, wall, inwards, side)) continue
      if (outTip) b.strip(out, outTip, BURIED, elevation, lib.get('stone'), away(out, outTip))
      b.level([out, ...(outTip ? [outTip] : []), ...(tip ? [tip] : []), corner], elevation, lib.get('stone'))
    }
    const node = atStart ? wall.from : wall.to
    const height = topHeight(top, node)
    const theirs = here.neighbours.map(({ wall: other, atStart }) =>
      topHeight(wallTop(context, other, atStart ? 0.01 : wallLength(other) - 0.01), node),
    )
    const lowest = Math.min(...theirs)
    if (theirs.length && lowest >= height - 0.005) continue
    const beyond = roomAt(floor, wallPoint(wall, atStart ? -PROBE : length + PROBE))
    const material = lib.get(beyond?.walls ?? (wall.exterior ? facade(wall) : CEILING))
    const corners = [
      isWithin(wall, here.leftNext) ? here.leftNext : left,
      at(0, 0),
      isWithin(wall, here.rightNext) ? here.rightNext : right,
    ]
    const low = bottomAt(inwards) - (here.neighbours.length === 0 && plinth ? elevation - BURIED : 0)
    for (const [p, q] of [
      [corners[0]!, corners[1]!],
      [corners[1]!, corners[2]!],
    ] as const) {
      b.strip(p, q, low, (r) => Math.max(low, topHeight(top, r)), material, outwards)
    }
    // What the next wall closes of this end it closes only as high as it is itself.
    for (const [p, q, tip] of [
      [left, corners[0]!, here.leftTip],
      [corners[2]!, right, here.rightTip],
    ] as const) {
      if (tip || same(p, q)) continue
      const from = Math.max(low, lowest)
      b.strip(p, q, from, (r) => Math.max(from, topHeight(top, r)), material, outwards)
    }
  }

  for (const hole of holes) reveals(b, context, wall, hole)
  for (const { outline, left, right, cutAt } of cellar) {
    for (const [side, behind] of [
      [1, left],
      [-1, -right],
    ] as const) {
      const [x0, , x1] = bounds(outline)
      const out = h + PLINTH_DEPTH
      if (behind > out - 1e-3 || roomBeside(floor, wall, (x0 + x1) / 2, side)) continue
      const at = (s: number, depth: number) => wallPoint(wall, s, side * (out - depth))
      outline.forEach((p, i) => {
        const q = outline[(i + 1) % outline.length]!
        // The opening goes on beside the next wall: no side there.
        if (cutAt.some((end) => Math.abs(p[0] - end) < 1e-6 && Math.abs(q[0] - end) < 1e-6)) return
        lining(b, wall, [p, q], [0, out - behind], at, lib.get('stone'))
      })
    }
  }
  return b.group(wall.id, 'wall')
}

/** Splits a polygon at the given heights, so that neighbouring pieces share their corners. */
function bands(outline: P2[], levels: number[]): P2[][] {
  const out: P2[][] = []
  let rest = outline
  for (const z of levels) {
    const under = clip(rest, (p) => z - p[1])
    if (under.length) out.push(under)
    rest = clip(rest, (p) => p[1] - z)
    if (rest.length === 0) return out
  }
  return [...out, rest]
}

/** The space under a lower roof that only covers what is beside the wall, in the wall's face. */
function lowerRoof(
  { house }: FloorContext,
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

/**
 * The openings of the outer walls right under this one, in its own measures: the base of the house stands before them.
 * `left` and `right`: how far that wall reaches to both sides of this one's centre line. `cutAt`: the ends of this wall
 * that an opening goes past.
 */
function cellarHoles(
  context: FloorContext,
  wall: Wall,
): { outline: P2[]; left: number; right: number; cutAt: number[] }[] {
  const { below, index } = context
  if (!below) return []
  const [dx, dy] = wallDirection(wall)
  const length = wallLength(wall)
  return below.walls.flatMap((under) => {
    const [ox, oy] = wallDirection(under)
    const [, across] = onWall(wall, under.from)
    const half = under.thickness / 2
    const apart = Math.abs(across) > half + wall.thickness / 2 || Math.abs(dx * oy - dy * ox) > 0.02
    if (apart || !under.exterior || !under.openings.length) return []
    return wallHoles(floorContext(context, index - 1), under).flatMap((hole) => {
      const along = hole.outline.map((p): P2 => [onWall(wall, wallPoint(under, p[0]))[0], p[1]])
      const outline = clipAll(counterClockwise(along), edges(rect(0, BURIED, length, context.elevation)))
      const [low, , high] = bounds(along)
      const cutAt = [...(low < -1e-6 ? [0] : []), ...(high > length + 1e-6 ? [length] : [])]
      return outline.length ? [{ outline, left: across + half, right: across - half, cutAt }] : []
    })
  })
}

/** A side of a hole in a wall, along the edge from `p` to `q` and from one depth to another; `at`: where that is. */
function lining(
  b: Builder,
  wall: Wall,
  [p, q]: [P2, P2],
  [from, to]: P2,
  at: (s: number, depth: number) => P2,
  material: THREE.Material,
): void {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1])
  // Into the opening: left of a counter-clockwise edge.
  const [nx, nz] = [(p[1] - q[1]) / l, (q[0] - p[0]) / l]
  const [dx, dy] = wallDirection(wall)
  b.face(
    [
      [...at(p[0], from), p[1]],
      [...at(q[0], from), q[1]],
      [...at(q[0], to), q[1]],
      [...at(p[0], to), p[1]],
    ],
    [
      [from, 0],
      [from, l],
      [to, l],
      [to, 0],
    ],
    material,
    [dx * nx, dy * nx, nz],
  )
}

/** The wall's thickness around an opening, up to its frame on both sides. */
function reveals(b: Builder, context: FloorContext, wall: Wall, { opening, outline }: Hole): void {
  const { cut, floor } = context
  const h = wall.thickness / 2
  const outer = outerSide(floor, wall, opening.at)
  const [front, far] = frameDepth(wall, opening)
  const near = opening.type === 'window' || opening.type === 'glassdoor' ? front + SASH : front
  const visible = cut === undefined ? outline : clip(outline, (p) => cut - p[1])
  const length = wallLength(wall)
  visible.forEach((p, i) => {
    const q = visible[(i + 1) % visible.length]!
    if (cut !== undefined && Math.min(p[1], q[1]) > cut - 1e-6) return
    // At the floor the rooms' floors meet, or there is a threshold.
    if (Math.max(p[1], q[1]) < context.elevation + 0.01) return
    for (const [from, to, side] of [
      [0, near, outer],
      [far, wall.thickness, -outer],
    ] as const) {
      if (to - from < 1e-3) continue
      const at = (s: number, depth: number) => wallPoint(wall, Math.min(Math.max(s, 0), length), outer * (h - depth))
      lining(b, wall, [p, q], [from, to], at, sideMaterial(context, wall, opening.at, side))
    }
  })
}
