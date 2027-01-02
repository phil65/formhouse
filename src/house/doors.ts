/** How the doors of rooms hang: the builders read it, and so does the question of how far one opens. */
import { roomAt, wallLength, wallPoint } from './plan.js'
import type { Floor, House, Opening, P2, Room, Surface, Wall } from './schema.js'
import { INNER_TURN } from './switch.js'

/** How far off a wall's face the room in front of it is looked up. */
export const PROBE = 0.02

/** The room a wall's side faces; side 1 = left of its direction, -1 = right. A balcony is outdoors. */
export function roomBeside(floor: Floor, wall: Wall, distance: number, side: number, reach = PROBE): Room | undefined {
  const room = roomAt(floor, wallPoint(wall, distance, side * (wall.thickness / 2 + reach)))
  return room?.open ? undefined : room
}

/** The surface of an opening's interior surround on the side facing `room`, or undefined for none. */
export function trimOf(
  house: Pick<House, 'trim'>,
  room: Pick<Room, 'trim' | 'open'> | undefined,
  opening: Pick<Opening, 'type' | 'trim'>,
): Surface | undefined {
  if (!room || room.open || opening.type === 'garage') return undefined
  const chosen = opening.trim ?? room.trim ?? house.trim
  return chosen && chosen !== 'none' ? chosen : undefined
}

/**
 * The side of the wall that is outdoors (or, between two rooms, the wall's right side): 1 = left of its direction, -1 =
 * right. Without `distance`, along the whole wall.
 */
export function outerSide(floor: Floor, wall: Wall, distance?: number): 1 | -1 {
  const length = wallLength(wall)
  const points = distance === undefined ? [0.1, 0.3, 0.5, 0.7, 0.9].map((f) => length * f) : [distance]
  let more = 0
  for (const at of points)
    // Further away only where no room is close: one drawn by hand may end some centimetres before its wall.
    for (const reach of [PROBE, 0.15]) {
      const [left, right] = [1, -1].map((side) => Number(!!roomBeside(floor, wall, at, side, reach))) as [
        number,
        number,
      ]
      more += right - left
      if (left || right) break
    }
  return more > 0 ? 1 : -1
}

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

/** Degrees of an arch that one straight piece takes. */
const FACET = 8
/**
 * The shape of an opening, without dents, against the clock as seen from the right side of its wall: metres from the middle
 * of its lower edge along the wall and up.
 */
export function outlineOf({
  width,
  height,
  sill,
  arch,
  round,
}: Pick<Opening, 'width' | 'height' | 'sill' | 'arch' | 'round'>): P2[] {
  // prettier-ignore
  const half = width / 2
  /** From one angle to the other, in degrees, around a middle. */
  const arc = (x: number, z: number, radius: number, from: number, to: number): P2[] => {
    // An even number, so that there is a corner at the very top.
    const steps = 2 * Math.max(1, Math.ceil(Math.abs(to - from) / FACET / 2))
    return Array.from({ length: steps + 1 }, (_, i): P2 => {
      const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180
      return [x + radius * Math.cos(angle), z + radius * Math.sin(angle)]
    })
  }
  const degrees = (sine: number) => (Math.asin(Math.min(1, sine)) * 180) / Math.PI
  const feet: P2[] = [[-half, 0], [half, 0]] // prettier-ignore
  let points: P2[]
  if (arch && arch <= half + 1e-6) {
    const radius = (half * half + arch * arch) / (2 * arch)
    const reach = degrees(half / radius)
    points = [...feet, ...arc(0, height - radius, radius, 90 - reach, 90 + reach)]
  } else if (arch) {
    // Two of them, each around a point as high as they begin.
    const radius = (half * half + arch * arch) / (2 * half)
    const reach = degrees(arch / radius)
    points = [
      ...feet,
      ...arc(half - radius, height - arch, radius, 0, reach),
      ...arc(radius - half, height - arch, radius, 180 - reach, 180).slice(1),
    ]
  } else if (round) {
    const [x, z] = [half - round, height - round]
    points = [
      ...(sill > 0.01 ? [...arc(-x, round, round, 180, 270), ...arc(x, round, round, 270, 360)] : feet),
      ...arc(x, z, round, 0, 90),
      ...arc(-x, z, round, 90, 180),
    ]
  } else points = [...feet, [half, height], [-half, height]]
  return points.filter((p, i) => {
    const before = points.at(i - 1)!
    return Math.abs(p[0] - before[0]) + Math.abs(p[1] - before[1]) > 1e-6
  })
}
export const isCurved = ({ arch, round }: Pick<Opening, 'arch' | 'round'>): boolean => Boolean(arch || round)

/**
 * How low and how high an opening is free for something as wide as from one place to the other, in metres from its middle and
 * from its lower edge. Beyond its sides it counts as at them.
 */
export function freeWithin(opening: Opening, from: number, to: number): P2 {
  const { width, height } = opening
  if (!isCurved(opening)) return [0, height]
  const points = outlineOf(opening)
  // It has no dents: of all places between two the lowest top is at one of them.
  const ends = [from, to].map((x) => {
    const at = Math.max(-width / 2, Math.min(width / 2, x))
    const there = points.flatMap(([a, b], i) => {
      const [c, d] = points[(i + 1) % points.length]!
      if (Math.min(a, c) > at + 1e-9 || Math.max(a, c) < at - 1e-9) return []
      return Math.abs(c - a) < 1e-9 ? [b, d] : [b + ((d - b) * (at - a)) / (c - a)]
    })
    return [Math.min(...there), Math.max(...there)] as const
  })
  return [Math.max(...ends.map(([low]) => low)), Math.min(...ends.map(([, high]) => high))]
}

/** What doesn't go with a curved top, with what does. */
export function curveFault(opening: Opening): [string, 'arch' | 'round' | 'shutters'] | undefined {
  const { type, width, height, sill, arch, round, shutters } = opening
  if (!isCurved(opening)) return undefined
  const key = arch ? 'arch' : 'round'
  if (arch && round) return ['has an arch or round corners, not both: leave out arch or round', 'round']
  if (type === 'garage') return [`is a garage door, which lifts up and has no ${key}: leave it out`, key]
  if (arch && arch > height)
    return [
      `its arch is ${arch} m high, the whole opening only ${height}: arch is a part of height, at most all of it`,
      key,
    ]
  const most = Math.min(width / 2, sill > 0.01 ? height / 2 : height)
  if (round && round > most + 1e-6)
    return [
      `round ${round} is more than fits: at most ${Math.floor(most * 1e4) / 1e4} with ${width} x ${height} m`,
      key,
    ]
  if (type === 'glassdoor' && panesOf(opening) > 1)
    return [`is a glass door whose panes slide past each other, which an arch or round corners don't allow: panes: 1 swings, or take several beside each other`, key] // prettier-ignore
  if (round && shutters)
    return ['has shutters, which need straight sides: leave out shutters or round; an arch may have them', 'shutters']
  return undefined
}

/** So many panes beside each other. */
export const panesOf = ({ panes, width }: Opening): number => Math.max(1, Math.round(panes ?? (width > 1.1 ? 2 : 1)))

/** Of a door with hinges. */
export interface Hinges {
  /** The side it opens to: 1 = left of the wall's direction, -1 = right. */
  into: 1 | -1
  /** They are at the end that is nearer to the wall's start. */
  atStart: boolean
  /** Radians when it is wide open. */
  turn: number
}

/** Undefined for what has none: windows and passages, and what slides or lifts. */
export function hingesOf(floor: Floor, wall: Wall, opening: Opening): Hinges | undefined {
  if (opening.type === 'door' && !wall.exterior) {
    // It opens into the room with fewer doors: out of the hall, into the living room; never outside or where no room is.
    const doors = (side: number) => {
      const room = roomBeside(floor, wall, opening.at, side)
      return room ? doorCount(floor, room.id) : Infinity
    }
    const left = doors(1) < doors(-1)
    // The hinge side is given as seen from the wall's left.
    return { into: left ? 1 : -1, atStart: opening.hinge === 'right', turn: INNER_TURN }
  }
  if (opening.type !== 'door' && (opening.type !== 'glassdoor' || panesOf(opening) > 1)) return undefined
  const outer = outerSide(floor, wall, opening.at)
  const into = outer === 1 ? -1 : 1
  // As seen from outside, where the wall runs to the right when that is its right side.
  if (opening.type === 'glassdoor') return { into, atStart: outer === -1, turn: 1.4 }
  return { into, atStart: (outer === -1) !== (opening.hinge === 'right'), turn: 1.45 }
}

function doorCount(floor: Floor, roomId: string): number {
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
