/** What sits in the walls: windows, doors, the garage door; and their sills, shutters and steps. */
import type * as THREE from 'three'
import { area, bounds, roomAt, wallDirection, wallLength, wallPoint } from '../house/plan.js'
import type { Opening, P2, Rect, Wall } from '../house/schema.js'
import type { FloorContext } from './context.js'
import { outerSide, PROBE, roomBeside, standsOnGround, topHeight, TRIM, wallTop } from './context.js'
import type { Frame, V3 } from './geometry.js'
import { Builder, clipAll, edges, inset, place, plate, rect, ring, rod } from './geometry.js'
import type { Hole } from './walls.js'

/** Depth of the frame in the wall, from the outer face: [front, back]. */
export function frameDepth(wall: Wall, opening: Opening): P2 {
  const t = wall.thickness
  if (opening.type === 'passage') return [t / 2, t / 2]
  // The lining of an inner door covers the whole thickness.
  if (opening.type === 'door' && !wall.exterior) return [0, t]
  const depth = Math.min(0.08, t * 0.6)
  const front = wall.exterior ? Math.min(0.1, (t - depth) / 2) : (t - depth) / 2
  return [front, front + depth]
}

/** So far the sashes of a window or glass door stand out of the frame around them. */
export const SASH = 0.012

interface Site {
  b: Builder
  context: FloorContext
  wall: Wall
  opening: Opening
  outline: P2[]
  /** a = along the wall, b = up, c = out of the outer face. */
  frame: Frame
  outer: 1 | -1
  /** Nothing but garden in front of it. */
  outdoors: boolean
  /** Seen from outside, +1 if the wall's direction runs to the right. */
  rightwards: 1 | -1
  metal: THREE.Material
}

export function buildOpening(context: FloorContext, wall: Wall, { opening, outline }: Hole): THREE.Group {
  const b = new Builder()
  const outer = outerSide(context.floor, wall, opening.at)
  const [dx, dy] = wallDirection(wall)
  const site: Site = {
    b,
    context,
    wall,
    opening,
    outline,
    outer,
    outdoors: wall.exterior && !roomBeside(context.floor, wall, opening.at, outer),
    rightwards: outer === -1 ? 1 : -1,
    metal: context.lib.get('#b9b7b0'),
    frame: {
      origin: [...wallPoint(wall, 0, (outer * wall.thickness) / 2), 0],
      a: [dx, dy, 0],
      b: [0, 0, 1],
      c: [-dy * outer, dx * outer, 0],
      ...(context.cut !== undefined && { top: context.cut }),
    },
  }
  switch (opening.type) {
    case 'window':
    case 'glassdoor':
      glazing(site)
      break
    case 'door':
      if (wall.exterior) outerDoor(site)
      else innerDoor(site)
      break
    case 'garage':
      garageDoor(site)
      break
    case 'passage':
      if (wall.exterior && opening.sill < 0.01) threshold(site)
      break
  }
  return b.group(opening.id, 'opening')
}

/** An inset that leaves the lower edge where it is (doors have no frame at the floor). */
const doorInset = (outline: P2[], by: number) =>
  inset(outline, (a, b) => (Math.abs(a[1] - b[1]) < 1e-6 && b[0] > a[0] ? 0 : by))

function glazing(site: Site): void {
  const { b, context, wall, opening, outline, frame, outdoors, metal, rightwards } = site
  const { lib, lit, winter } = context
  const [front, back] = frameDepth(wall, opening)
  const paint = lib.get(opening.surface ?? TRIM)
  const glass = b.noShadow(lib.glass(lit))
  const door = opening.type === 'glassdoor'

  const width = door ? 0.05 : Math.min(0.055, opening.width / 8)
  const inner = inset(outline, width)
  if (inner.length === 0) return
  ring(b, frame, outline, inner, -front - SASH, -back, paint)
  const [left, , right] = bounds(inner)
  const panes = Math.max(1, Math.round(opening.panes ?? (opening.width > 1.1 ? 2 : 1)))
  const pane = (right - left) / panes
  for (let i = 0; i < panes; i++) {
    const [x0, x1] = [left + pane * i + 0.004, left + pane * (i + 1) - 0.004]
    const sash = clipAll(inner, edges(rect(x0, -100, x1, 1000)))
    const bar = Math.min(door ? 0.075 : 0.05, pane / 5)
    const view = inset(sash, bar)
    if (view.length === 0) continue
    const last = i === panes - 1
    // The last pane slides behind the one beside it; a single one swings.
    const sashFrame = !(door && opening.open && last)
      ? frame
      : panes > 1
        ? { ...frame, origin: place(frame, -pane * wide(opening), 0, -(back - front) - 0.02) }
        : swung(frame, rightwards === 1 ? x0 : x1, -back, 1.4 * wide(opening), rightwards === 1)
    ring(b, sashFrame, sash, view, -front, -back + 0.012, paint)
    pane2d(b, sashFrame, view, -(front + back) / 2, glass)
    if (panes === 1 || i % 2 === 1 || (door && i === panes - 1)) {
      const x = panes === 1 ? (rightwards === 1 ? x1 : x0) : x0
      const at = x + (x === x0 ? bar / 2 : -bar / 2)
      // Under a slope the pane is lower on one side.
      const [, lower, , upper] = bounds(clipAll(sash, edges(rect(at - 0.02, -100, at + 0.02, 1000))))
      const middle = door ? Math.min(context.elevation + opening.sill + 1.05, upper - 0.15) : (lower + upper) / 2
      if (upper - lower > 0.2) handle(b, sashFrame, at, middle, -back + 0.012, -1, x === x0 ? 1 : -1, metal)
    }
  }

  const [a0, low, a1] = bounds(outline)
  if (door) {
    if (wall.exterior) threshold(site)
    if (outdoors) steps(site)
    return
  }
  if (!wall.exterior) return
  // Sills: stone outside, a board inside.
  plate(b, frame, rect(a0 - 0.04, low - 0.035, a1 + 0.04, low + 0.012), 0.045, -front - 0.01, lib.get('#cdc6b8'))
  if (wall.thickness - back > 0.06) {
    plate(b, frame, rect(a0 - 0.03, low - 0.012, a1 + 0.03, low + 0.014), -back, -wall.thickness - 0.035, lib.get(TRIM))
  }
  if (winter && outdoors) {
    const snow = lib.get('snow')
    plate(b, frame, rect(a0 - 0.03, low + 0.012, a1 + 0.03, low + 0.035), 0.036, -front + 0.005, snow)
    plate(b, frame, rect(a0 + 0.02, low + 0.035, a1 - 0.02, low + 0.055), 0.015, -front + 0.005, snow)
  }
  if (opening.shutters && outdoors) shutters(site, opening.shutters)
}

function pane2d(b: Builder, frame: Frame, outline: P2[], c: number, glass: THREE.Material): void {
  const { top } = frame
  const cut = top === undefined ? outline : clipAll(outline, [(p) => top - p[1]])
  b.face(
    cut.map((p) => place(frame, p[0], p[1], c)),
    cut,
    glass,
    frame.c,
  )
}

/**
 * How wide the open shutters on both sides of a window are, and how high they go: as far as there is room beside it and
 * under the roof. Nothing where that is too little.
 */
export function shutterRoom(
  wall: Wall,
  opening: Opening,
  [a0, low, a1, upper]: Rect,
  roofAt: (along: number) => number,
): { width: number; high: number } | undefined {
  const wanted = Math.min(Math.max(opening.width / 2, 0.3), 0.75)
  const others = wall.openings.filter((o) => o !== opening)
  const space = (o: Opening) => (o.type === 'window' && o.shutters ? 2 : 1)
  const freeLeft = Math.min(
    a0 - 0.05,
    ...others.filter((o) => o.at < opening.at).map((o) => (a0 - o.at - o.width / 2) / space(o) - 0.03),
  )
  const freeRight = Math.min(
    wallLength(wall) - a1 - 0.05,
    ...others.filter((o) => o.at > opening.at).map((o) => (o.at - o.width / 2 - a1) / space(o) - 0.03),
  )
  const width = Math.min(wanted, freeLeft - 0.03, freeRight - 0.03)
  if (width < 0.2) return undefined
  // Under a slope they are a little lower than the window, or there is no room for them.
  const high = Math.min(upper, roofAt(a0 - 0.03 - width) - 0.04, roofAt(a1 + 0.03 + width) - 0.04)
  return high - low < 0.75 * (upper - low) ? undefined : { width, high }
}

function shutters({ b, context, wall, opening, outline, frame }: Site, surface: string): void {
  const paint = context.lib.get(surface)
  const window = bounds(outline)
  const [a0, low, a1] = window
  const whole = { ...context, cut: Infinity }
  const room = shutterRoom(wall, opening, window, (x) => topHeight(wallTop(whole, wall, x), wallPoint(wall, x)))
  if (!room) return
  const { width, high } = room
  for (const x0 of [a0 - 0.03 - width, a1 + 0.03]) {
    const shape = rect(x0, low + 0.02, x0 + width, high - 0.01)
    const field = inset(shape, 0.055)
    ring(b, frame, shape, field, 0.012, 0.045, paint)
    plate(b, frame, field, 0.012, 0.022, paint)
    const middle = (low + high) / 2
    plate(b, frame, rect(x0 + 0.055, middle - 0.03, x0 + width - 0.055, middle + 0.03), 0.02, 0.044, paint)
    for (let z = low + 0.09; z < high - 0.09; z += 0.062) {
      if (Math.abs(z + 0.02 - middle) < 0.055) continue
      slat(b, frame, x0 + 0.055, x0 + width - 0.055, z, paint)
    }
  }
}

/** One louvre: a board leaning outwards at its lower edge. */
function slat(b: Builder, frame: Frame, x0: number, x1: number, z: number, material: THREE.Material): void {
  if (frame.top !== undefined && z + 0.05 > frame.top) return
  const quad = (z0: number, c0: number, z1: number, c1: number, up: number) =>
    b.face(
      [place(frame, x0, z0, c0), place(frame, x1, z0, c0), place(frame, x1, z1, c1), place(frame, x0, z1, c1)],
      [
        [0, z0],
        [x1 - x0, z0],
        [x1 - x0, z1],
        [0, z1],
      ],
      material,
      [frame.c[0], frame.c[1], up],
    )
  quad(z, 0.04, z + 0.048, 0.022, 0.4)
  quad(z, 0.022, z, 0.04, -100)
}

/** A lever on a small plate; `out` = the direction it stands out, `turn` = where the lever points (along a). */
function handle(
  b: Builder,
  frame: Frame,
  a: number,
  z: number,
  c: number,
  out: 1 | -1,
  turn: number,
  metal: THREE.Material,
): void {
  if (frame.top !== undefined && z + 0.1 > frame.top) return
  plate(b, frame, rect(a - 0.016, z - 0.08, a + 0.016, z + 0.05), c, c + out * 0.008, metal)
  rod(b, place(frame, a, z, c), place(frame, a, z, c + out * 0.05), 0.009, metal, { sides: 6 })
  rod(b, place(frame, a, z, c + out * 0.045), place(frame, a + turn * 0.11, z, c + out * 0.045), 0.01, metal, {
    sides: 6,
  })
}

function threshold({ b, context, wall, outline, frame }: Site): void {
  const [a0, low, a1] = bounds(outline)
  plate(b, frame, rect(a0, low - 0.03, a1, low + 0.012), 0.03, -wall.thickness / 2 - 0.02, context.lib.get('stone'))
}

/** Steps from the ground up to the door; from a terrace none are needed. */
function steps({ b, context, wall, opening, outline, outer, frame }: Site): void {
  const { lib, elevation, winter } = context
  const rise = elevation + opening.sill
  if (roomAt(context.floor, wallPoint(wall, opening.at, outer * (wall.thickness / 2 + PROBE)))) return
  if (!standsOnGround(context) || rise < 0.05 || rise > 1.2) return
  const [a0, , a1] = bounds(outline)
  const count = Math.ceil(rise / 0.19)
  for (let i = 0; i < count; i++) {
    const top = rise - 0.015 - (i * rise) / count
    const side = 0.14 + i * 0.12
    plate(b, frame, rect(a0 - side, -0.05, a1 + side, top), 0, 0.42 + i * 0.3, lib.get('stone'))
    if (winter && i === 0) {
      // Swept, but for the corners.
      for (const [x0, x1] of [
        [a0 - side + 0.01, a0 - side + 0.1],
        [a1 + side - 0.1, a1 + side - 0.01],
      ] as const) {
        plate(b, frame, rect(x0, top, x1, top + 0.03), 0.02, 0.4, lib.get('snow'))
      }
    }
  }
}

function outerDoor(site: Site): void {
  const { b, context, wall, opening, outline, frame, outdoors, metal, rightwards } = site
  const { lib, lit } = context
  const [front, back] = frameDepth(wall, opening)
  const leaf = lib.get(opening.surface ?? 'wood')
  const inner = doorInset(outline, 0.055)
  if (inner.length === 0) return
  ring(b, frame, outline, inner, -front, -back, lib.get(TRIM))
  const [a0, low, a1, high] = bounds(inner)
  const [c0, c1] = [-front - 0.02, -back + 0.015]
  const width = a1 - a0
  const field = (x0: number, z0: number, x1: number, z1: number) => clipAll(rect(x0, z0, x1, z1), edges(inner))

  const hingeRight = opening.hinge === 'right'
  const at = (hingeRight ? -1 : 1) * rightwards === 1 ? a1 - 0.065 : a0 + 0.065
  const turn = at > (a0 + a1) / 2 ? -1 : 1
  // The hinges are opposite the handle.
  const swing = opening.open ? swung(frame, turn === -1 ? a0 : a1, c1, 1.45 * wide(opening), turn === -1) : frame

  // The front door has a light at eye level; the others are plain.
  const light = outdoors && high - low > 1.9 ? rect(a0 + width * 0.24, low + 1.38, a1 - width * 0.24, high - 0.22) : []
  if (light.length) {
    ring(b, swing, inner, light, c0, c1, leaf)
    ring(b, swing, inset(light, -0.03), light, c0 + 0.012, c0, leaf)
    pane2d(b, swing, light, (c0 + c1) / 2, b.noShadow(lib.glass(lit)))
    const [x0, z0, x1, z1] = bounds(light)
    plate(b, swing, rect((x0 + x1) / 2 - 0.012, z0, (x0 + x1) / 2 + 0.012, z1), c0, c1, leaf)
    plate(b, swing, rect(x0, (z0 + z1) / 2 - 0.012, x1, (z0 + z1) / 2 + 0.012), c0, c1, leaf)
  } else {
    plate(b, swing, inner, c0, c1, leaf)
  }
  for (const panel of light.length
    ? [
        field(a0 + 0.13, low + 0.16, a0 + width / 2 - 0.05, low + 1.2),
        field(a0 + width / 2 + 0.05, low + 0.16, a1 - 0.13, low + 1.2),
      ]
    : [field(a0 + 0.13, low + 0.16, a1 - 0.13, low + 0.9), field(a0 + 0.13, low + 1.12, a1 - 0.13, high - 0.14)]) {
    if (panel.length === 0) continue
    for (const [c, out] of [
      [c0, 1],
      [c1, -1],
    ] as const) {
      plate(b, swing, panel, c, c + out * 0.012, leaf)
      const middle = inset(panel, 0.035)
      if (middle.length) plate(b, swing, middle, c, c + out * 0.024, leaf)
    }
  }
  handle(b, swing, at, low + 1.03, c0, 1, turn, metal)
  handle(b, swing, at, low + 1.03, c1, -1, turn, metal)
  threshold(site)
  if (outdoors) steps(site)
}

/** A lined opening with the door ajar. */
function innerDoor({ b, context, wall, opening, outline, frame, metal }: Site): void {
  const { lib, floor } = context
  const trim = lib.get(TRIM)
  const t = wall.thickness
  const inner = doorInset(outline, 0.03)
  if (inner.length === 0) return
  ring(b, frame, outline, inner, 0.002, -t - 0.002, trim)
  const casing = doorInset(outline, -0.055)
  const [, low] = bounds(outline)
  const above = clipAll(casing, [(p) => p[1] - low])
  for (const [c0, c1] of [
    [0, 0.014],
    [-t, -t - 0.014],
  ] as const) {
    ring(b, frame, above, doorInset(outline, 0.012), c0, c1, trim)
  }

  // It opens into the room with fewer doors: out of the hall, into the living room.
  const doors = (side: number) => {
    const room = roomBeside(floor, wall, opening.at, side)
    return room ? doorCount(context, room.id) : 0
  }
  const left = doors(1) !== 0 && doors(1) < doors(-1)
  const [a0, z0, a1, z1] = bounds(inner)
  // The hinge side is given as seen from the wall's left.
  const hingeAtStart = opening.hinge === 'right'
  const pivot = hingeAtStart ? a0 : a1
  const into = left ? 1 : -1
  // The frame's c axis points out of the wall's `outer` side.
  const { outer, open } = {
    outer: outerSide(floor, wall, opening.at),
    open: opening.open === undefined ? ajar(opening.id) : OPEN * wide(opening),
  }
  const swing = into * outer
  const face = swing === 1 ? 0 : -t
  const [dx, dy] = wallDirection(wall)
  const along = hingeAtStart ? 1 : -1
  const [cos, sin] = [Math.cos(open), Math.sin(open)]
  const out = [frame.c[0] * swing, frame.c[1] * swing] as const
  const leaf: Frame = {
    ...frame,
    origin: place(frame, pivot, 0, face),
    a: [dx * along * cos + out[0] * sin, dy * along * cos + out[1] * sin, 0],
    c: [-dx * along * sin + out[0] * cos, -dy * along * sin + out[1] * cos, 0],
  }
  const width = a1 - a0 - 0.008
  const slope = (x: number) => pivot + along * x
  const shape = clipAll(
    rect(0.004, z0 + 0.012, width, z1 - 0.004),
    edges(inner).map((half) => (p: P2) => half([slope(p[0]), p[1]])),
  )
  if (shape.length === 0) return
  const paint = lib.get(opening.surface ?? TRIM)
  plate(b, leaf, shape, -0.04, 0, paint)
  for (const [low2, high2] of [
    [z0 + 0.16, z0 + 0.9],
    [z0 + 1.12, z1 - 0.14],
  ] as const) {
    if (high2 - low2 < 0.2) continue
    const panel = clipAll(rect(0.13, low2, width - 0.13, high2), edges(shape))
    if (panel.length === 0) continue
    plate(b, leaf, panel, -0.047, 0.007, paint)
  }
  handle(b, leaf, width - 0.06, z0 + 1.03, 0, 1, -1, metal)
  handle(b, leaf, width - 0.06, z0 + 1.03, -0.04, -1, -1, metal)
}

/** The frame of a leaf that is swung inwards by an angle, around its edge at `pa` on the depth `pc`. */
function swung(frame: Frame, pa: number, pc: number, angle: number, toRight: boolean): Frame {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle) * (toRight ? -1 : 1)]
  const mix = (u: V3, v: V3, by: number): V3 => [0, 1, 2].map((i) => u[i]! * cos + v[i]! * by) as V3
  const [a, c] = [mix(frame.a, frame.c, sin), mix(frame.c, frame.a, -sin)]
  const at = place(frame, pa, 0, pc)
  return { ...frame, a, c, origin: at.map((n, i) => n - pa * a[i]! - pc * c[i]!) as V3 }
}

/** An inner door that is wide open, in radians. */
const OPEN = 1.5
/** How far something is open, from 0 to 1: while a film opens it, also a part of it. */
const wide = ({ open }: Opening): number => Number(open ?? 0)
/** How far a door stands open in the house, from 0 to 1. */
export const usuallyOpen = (wall: Wall, opening: Opening): number =>
  opening.open === undefined && opening.type === 'door' && !wall.exterior ? ajar(opening.id) / OPEN : wide(opening)

/** How far a door stands open (radians): always the same for the same door. */
function ajar(id: string): number {
  let hash = 7
  for (const c of id) hash = (hash * 31 + c.codePointAt(0)!) % 997
  return ((25 + (hash % 40)) * Math.PI) / 180
}

function doorCount({ floor }: FloorContext, roomId: string): number {
  let count = 0
  for (const wall of floor.walls) {
    for (const opening of wall.openings) {
      if (opening.type !== 'door' && opening.type !== 'passage') continue
      const d = wall.thickness / 2 + PROBE
      if ([d, -d].some((t) => roomAt(floor, wallPoint(wall, opening.at, t))?.id === roomId)) count++
    }
  }
  return count
}

function garageDoor(site: Site): void {
  const { b, context, wall, opening, outline, frame, metal } = site
  const { lib } = context
  const [front, back] = frameDepth(wall, opening)
  const paint = lib.get(opening.surface ?? '#e6e3db')
  const inner = doorInset(outline, 0.05)
  if (inner.length === 0) return
  ring(b, frame, outline, inner, -front, -back, paint)
  const [a0, low, a1, high] = bounds(inner)
  if (opening.open) {
    // Up under the ceiling, unless that is cut off.
    if (frame.top === undefined || frame.top > high) {
      const under: Frame = {
        origin: place(frame, 0, high - 0.06, -back),
        a: frame.a,
        b: frame.c.map((n) => -n) as V3,
        c: [0, 0, 1],
      }
      plate(b, under, rect(a0, 0, a1, (high - low) * 0.92), 0, 0.045, paint)
    }
    threshold(site)
    ramp(site, a0, low, a1)
    return
  }
  plate(b, frame, inner, -front - 0.045, -back + 0.01, lib.get('#8b8a86'))
  const rows = Math.max(3, Math.round((high - low) / 0.5))
  const columns = Math.max(2, Math.round((a1 - a0) / 0.62))
  const [w, h] = [(a1 - a0) / columns, (high - low) / rows]
  for (let r = 0; r < rows; r++) {
    const z = low + r * h
    const c = -front - 0.022
    plate(b, frame, clipAll(rect(a0, z + 0.006, a1, z + h - 0.006), edges(inner)), -front - 0.05, c, paint)
    for (let k = 0; k < columns; k++) {
      const x = a0 + k * w
      const panel = clipAll(rect(x + 0.05, z + 0.07, x + w - 0.05, z + h - 0.07), edges(inner))
      if (panel.length === 0 || Math.abs(area(panel)) < 0.01) continue
      plate(b, frame, panel, c, c + 0.01, paint)
    }
  }
  const middle = (a0 + a1) / 2
  plate(
    b,
    frame,
    rect(middle - 0.09, low + h * 1.0 - 0.02, middle + 0.09, low + h * 1.0 + 0.02),
    -front - 0.022,
    -front + 0.02,
    metal,
  )
  threshold(site)
  ramp(site, a0, low, a1)
}

/** From the driveway up to the garage. */
function ramp({ b, context, frame, outdoors }: Site, a0: number, low: number, a1: number): void {
  const { lib, elevation } = context
  if (!outdoors || !standsOnGround(context) || elevation > 0.6) return
  const slope = lib.get('concrete')
  const at = (a: number, z: number, c: number) =>
    place({ ...frame, origin: [frame.origin[0], frame.origin[1], 0] }, a, z, c)
  const [x0, x1, top, run] = [a0 - 0.05, a1 + 0.05, low - 0.005, Math.min(1.2, elevation * 5)]
  b.face(
    [at(x0, top, 0), at(x1, top, 0), at(x1, 0, run), at(x0, 0, run)],
    [
      [x0, 0],
      [x1, 0],
      [x1, run],
      [x0, run],
    ],
    slope,
    [0, 0, 1],
  )
  for (const x of [x0, x1]) {
    b.face(
      [at(x, 0, 0), at(x, 0, run), at(x, top, 0)],
      [
        [0, 0],
        [run, 0],
        [0, top],
      ],
      slope,
      [frame.a[0] * (x === x0 ? -1 : 1), frame.a[1] * (x === x0 ? -1 : 1), 0],
    )
  }
}
