/** How the doors of rooms hang: the builders read it, and so does the question of how far one opens. */
import { roomAt, wallPoint } from './plan.js'
import type { Floor, Opening, P2, Room, Wall } from './schema.js'
import { INNER_TURN } from './switch.js'

/** How far off a wall's face the room in front of it is looked up. */
export const PROBE = 0.02

/** The room a wall's side faces; side 1 = left of its direction, -1 = right. A balcony is outdoors. */
export function roomBeside(floor: Floor, wall: Wall, distance: number, side: number): Room | undefined {
  const room = roomAt(floor, wallPoint(wall, distance, side * (wall.thickness / 2 + PROBE)))
  return room?.open ? undefined : room
}

/** The side of the wall that is outdoors (or, between two rooms, the wall's right side). */
export function outerSide(floor: Floor, wall: Wall, distance: number): 1 | -1 {
  const left = roomBeside(floor, wall, distance, 1)
  const right = roomBeside(floor, wall, distance, -1)
  return right && !left ? 1 : -1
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
    // It opens into the room with fewer doors: out of the hall, into the living room.
    const doors = (side: number) => {
      const room = roomBeside(floor, wall, opening.at, side)
      return room ? doorCount(floor, room.id) : 0
    }
    const left = doors(1) !== 0 && doors(1) < doors(-1)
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
