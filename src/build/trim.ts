/** Interior surrounds of windows, doors and passages (`trim`): architraves, heads, sills and aprons. */
import type * as THREE from 'three'
import { frameDepth, isCurved, roomBeside, trimOf } from '../house/doors.js'
import { bounds, wallDirection, wallLength, wallPoint } from '../house/plan.js'
import type { Opening, P2, Wall } from '../house/schema.js'
import { planesAt } from '../house/tops.js'
import { joint } from '../house/wall-faces.js'
import type { FloorContext } from './context.js'
import { SASH, wallTop } from './context.js'
import type { Builder, Frame, Half } from './geometry.js'
import { clipAll, counterClockwise, edges, inset, plate, rect, ring } from './geometry.js'

/** Proportions of an interior surround, in metres. */
const ARCH_W = 0.095
const ARCH_D = 0.028
const HEAD_H = 0.115
const HEAD_CAP = 0.035
const HEAD_OVER = 0.025
const HEAD_D = 0.044
const SILL_H = 0.035
const SILL_UP = 0.013
const SILL_PROTRUDE = 0.052
const SILL_OVER = 0.02
const APRON_H = 0.13
const APRON_D = 0.02
const APRON_INSET = 0.015

export interface SurroundTarget {
  b: Builder
  context: FloorContext
  wall: Wall
  opening: Opening
  outline: P2[]
  frame: Frame
  outer: 1 | -1
}

/** An inset that leaves the lower edge where it is (doors and passages have no frame at the floor). */
const doorInset = (outline: P2[], by: number) =>
  inset(outline, (a, b) => (Math.abs(a[1] - b[1]) < 1e-6 && b[0] > a[0] ? 0 : by))

/** Expands a convex polygon outwards by `by`; `keepBottom` leaves a flat lower edge where it is. */
function outset(polygon: P2[], by: number, keepBottom: boolean): P2[] {
  const [x0, y0, x1, y1] = bounds(polygon)
  const pad = by * 2 + 0.1
  const box = rect(x0 - pad, keepBottom ? y0 : y0 - pad, x1 + pad, y1 + by * 1.5)
  const shift = (a: P2, b: P2) => (keepBottom && Math.abs(a[1] - b[1]) < 1e-6 && b[0] > a[0] ? 0 : -by)
  return clipAll(box, edges(polygon, shift))
}

/** Whether the opening outline is an unclipped upright rectangle (no curves, no roof slope cut). */
function isRectOutline(outline: P2[], [a0, low, a1, high]: [number, number, number, number]): boolean {
  if (outline.length !== 4) return false
  return outline.every(
    ([x, z]) =>
      (Math.abs(x - a0) < 1e-4 || Math.abs(x - a1) < 1e-4) && (Math.abs(z - low) < 1e-4 || Math.abs(z - high) < 1e-4),
  )
}

/** Builds the interior trim surrounds on every side of `opening` that faces an enclosed room with trim. */
export function buildSurrounds(target: SurroundTarget): void {
  const { context, wall, opening, outer } = target
  if (opening.type === 'garage') return
  for (const side of [outer, -outer as 1 | -1] as const) {
    const surface = trimOf(context.house, roomBeside(context.floor, wall, opening.at, side), opening)
    if (surface) buildSideSurround(target, side, context.lib.get(surface), 0)
  }
}

/**
 * Builds one side's trim surround on `side` (`1` = wall left, `-1` = wall right).
 * `lap`: how far the casing overlaps inside `outline` (used on inner doors to cover the jamb seam).
 */
export function buildSideSurround(target: SurroundTarget, side: 1 | -1, material: THREE.Material, lap: number): void {
  const { b, context, wall, opening, outline, frame, outer } = target
  const [a0, low, a1, high] = bounds(outline)
  const dir = side === outer ? 1 : -1
  const cFace = side === outer ? 0 : -wall.thickness
  const hasSill = opening.type === 'window' && opening.sill > 0.05 && !opening.round
  const sillTop = low + SILL_UP
  const sillLow = low - (SILL_H - SILL_UP)
  const boundsAt = makeBounds(context, wall, opening, outline, side)

  const emit = (poly: P2[], depth: number, botOverride?: number) => {
    const clipped = clipAll(poly, boundsAt(depth, botOverride))
    if (clipped.length >= 3) plate(b, frame, clipped, cFace, cFace + dir * depth, material)
  }

  if (!isCurved(opening) && isRectOutline(outline, [a0, low, a1, high])) {
    const jambBot = hasSill ? sillTop : low
    const headBase = high - lap
    // Left and right architraves.
    emit(rect(a0 - ARCH_W, jambBot, a0 + lap, headBase), ARCH_D)
    emit(rect(a1 - lap, jambBot, a1 + ARCH_W, headBase), ARCH_D)
    // Two-step head: lintel aligned with architraves, topped by a proud cornice cap.
    const capBot = high + HEAD_H - HEAD_CAP
    emit(rect(a0 - ARCH_W, headBase, a1 + ARCH_W, capBot), ARCH_D + 0.004)
    emit(rect(a0 - ARCH_W - HEAD_OVER, capBot, a1 + ARCH_W + HEAD_OVER, high + HEAD_H), HEAD_D)
  } else {
    const keepBottom = !opening.round || opening.sill <= 0.01
    const expanded = outset(outline, ARCH_W, keepBottom)
    const outerPoly = clipAll(expanded, boundsAt(ARCH_D, hasSill ? sillTop : undefined))
    const innerPoly = lap > 0 ? doorInset(outline, lap) : outline
    if (outerPoly.length >= 3 && innerPoly.length >= 3) {
      ring(b, frame, outerPoly, innerPoly, cFace, cFace + dir * ARCH_D, material)
    }
  }

  if (!hasSill) return

  // Sill board inside the wall reveal (up to the window frame), strictly within the opening width.
  const [front, back] = frameDepth(wall, opening)
  const cFrame = side === outer ? -(front + SASH) : -back
  if (Math.abs(cFace - cFrame) > 0.002) {
    const revealBoard = clipAll(rect(a0, low, a1, sillTop), boundsAt(0))
    if (revealBoard.length >= 3) plate(b, frame, revealBoard, cFrame, cFace, material)
  }
  // Projecting sill nose into the room.
  emit(rect(a0 - ARCH_W - SILL_OVER, sillLow, a1 + ARCH_W + SILL_OVER, sillTop), SILL_PROTRUDE)

  // Slim apron below the sill, leaving room above the floor.
  const floorLimit = boundsAt.limitBot
  const apronBot = Math.max(floorLimit + 0.02, sillLow - APRON_H)
  if (sillLow - apronBot >= 0.04) {
    emit(rect(a0 - ARCH_W + APRON_INSET, apronBot, a1 + ARCH_W - APRON_INSET, sillLow), APRON_D)
  }
}

/** Computes 2D clipping half-planes on `(wall, side)` for any protrusion `depth` into the room. */
function makeBounds(
  context: FloorContext,
  wall: Wall,
  opening: Opening,
  outline: P2[],
  side: 1 | -1,
): ((depth: number, botOverride?: number) => Half[]) & { limitBot: number } {
  const { floor, house, elevation, ceiling } = context
  const [a0, low, a1, high] = bounds(outline)
  const [dx, dy] = wallDirection(wall)
  const length = wallLength(wall)
  const h = wall.thickness / 2
  const key = side === 1 ? 'left' : 'right'
  const start0 = joint(floor.walls, wall, true)
  const end0 = joint(floor.walls, wall, false)

  // Limits from neighbouring openings on the same wall.
  let openLo = -Infinity
  let openHi = Infinity
  let limitBot = elevation
  let limitTop = ceiling

  for (const other of wall.openings) {
    if (other === opening) continue
    const [o0, o1] = [other.at - other.width / 2, other.at + other.width / 2]
    const [oLow, oHigh] = [elevation + other.sill, elevation + other.sill + other.height]
    const otherHasCasing =
      Boolean(trimOf(house, roomBeside(floor, wall, other.at, side), other)) ||
      (other.type === 'door' && !wall.exterior)

    if (oHigh > low - 0.25 && oLow < high + HEAD_H + 0.05) {
      if (o1 <= a0 + 0.005) openLo = Math.max(openLo, otherHasCasing ? (o1 + a0) / 2 : o1)
      else if (o0 >= a1 - 0.005) openHi = Math.min(openHi, otherHasCasing ? (a1 + o0) / 2 : o0)
    }
    if (o1 > a0 - ARCH_W - HEAD_OVER && o0 < a1 + ARCH_W + HEAD_OVER) {
      if (oLow >= high - 0.005) limitTop = Math.min(limitTop, otherHasCasing ? (high + oLow) / 2 : oLow)
      else if (oHigh <= low + 0.005) limitBot = Math.max(limitBot, otherHasCasing ? (oHigh + low) / 2 : oHigh)
    }
  }

  // Local plan coordinates: [along wall, perpendicular into `side`].
  const local = ([x, y]: P2): P2 => {
    const [px, py] = [x - wall.from[0], y - wall.from[1]]
    return [px * dx + py * dy, (py * dx - px * dy) * side]
  }
  const otherQuads = floor.walls
    .filter((other) => other !== wall)
    .map((other) => {
      const [odx, ody] = wallDirection(other)
      const oh = other.thickness / 2
      const [nx, ny] = [-ody * oh, odx * oh]
      return counterClockwise(
        [
          [other.from[0] + nx, other.from[1] + ny],
          [other.to[0] + nx, other.to[1] + ny],
          [other.to[0] - nx, other.to[1] - ny],
          [other.from[0] - nx, other.from[1] - ny],
        ].map((p) => local(p as P2)),
      )
    })

  const top = wallTop({ ...context, cut: Infinity }, wall, opening.at)
  const roofPlanesHere = planesAt(top, wallPoint(wall, opening.at))

  const fn = (depth: number, botOverride?: number): Half[] => {
    let lo = Math.max(start0[key], openLo)
    let hi = Math.min(length - end0[key], openHi)
    if (depth > 0) {
      for (const quad of otherQuads) {
        const hit = clipAll(quad, [(p) => p[1] - (h + 0.002), (p) => h + depth + 0.002 - p[1]])
        if (!hit.length) continue
        const [oMin, , oMax] = bounds(hit)
        if (oMax <= a0 + 0.01) lo = Math.max(lo, oMax)
        else if (oMin >= a1 - 0.01) hi = Math.min(hi, oMin)
      }
    }
    const bot = botOverride === undefined ? limitBot : Math.max(limitBot, botOverride)
    const slopes = roofPlanesHere.flatMap((height) =>
      (depth > 0 ? [0, depth] : [0]).map(
        (d): Half =>
          (p) =>
            height(wallPoint(wall, p[0], side * (h + d))) - p[1],
      ),
    )
    return [(p) => p[0] - lo, (p) => hi - p[0], (p) => p[1] - bot, (p) => limitTop - p[1], ...slopes]
  }
  return Object.assign(fn, { limitBot })
}
