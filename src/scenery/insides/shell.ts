/** A storey as far as the walls to come into it matter: a rectangle, and what is in the walls around it. */
import { openingRooms } from '../../house/place.js'
import { bounds, dedupeOutline, pointInPolygon, wallPoint } from '../../house/plan.js'
import type { Floor, P2, Rect, Room } from '../../house/schema.js'

/** A side of a rectangle by its place in the list: west, south, east, north. */
export type Edge = 0 | 1 | 2 | 3
export const EDGES = [0, 1, 2, 3] as const

/** What no wall may end at. */
export interface Hole {
  edge: Edge
  /** Along that side, as x or y on the plan. */
  from: number
  to: number
  /** `bay`: there the room goes on beyond the rectangle; `room`: another room lies there. */
  kind: 'window' | 'door' | 'bay' | 'room'
  /** One comes into the house here, or into this room from there. */
  isWayIn?: true
  /** A door that is a window as well. */
  isGlass?: true
}

export interface Shell {
  /** Along the middles of the walls. */
  rect: Rect
  /** How far the wall on each side reaches into it. */
  depth: [number, number, number, number]
  holes: Hole[]
}

const near = (a: number, b: number, by = 0.06) => Math.abs(a - b) < by
/** From where to where a side goes. */
export const spanOf = ([w, s, e, n]: Rect, edge: Edge): [number, number] => (edge % 2 ? [w, e] : [s, n])

/** The largest rectangle in an outline along the axes; nothing in one with slanting walls. */
export function largestIn(outline: P2[]): Rect | undefined {
  const deduped = dedupeOutline(outline)
  // Simplify collinear points along straight edges so subdivided rectangles stay small.
  const simple =
    deduped.length <= 3
      ? deduped
      : deduped.filter((p, i) => {
          const prev = deduped[(i - 1 + deduped.length) % deduped.length]!
          const next = deduped[(i + 1) % deduped.length]!
          return Math.abs((p[0] - prev[0]) * (next[1] - p[1]) - (p[1] - prev[1]) * (next[0] - p[0])) > 1e-4
        })
  const isStraight = simple.every((p, i) => {
    const q = simple[(i + 1) % simple.length]!
    return near(p[0], q[0], 0.02) || near(p[1], q[1], 0.02)
  })
  if (!isStraight) return undefined
  const sorted = (k: 0 | 1) => [...new Set(simple.map((p) => p[k]))].sort((a, b) => a - b)
  const [xs, ys] = [sorted(0), sorted(1)]
  const grid = Array.from({ length: xs.length - 1 }, (_, i) =>
    Array.from({ length: ys.length - 1 }, (_, j) =>
      pointInPolygon([(xs[i]! + xs[i + 1]!) / 2, (ys[j]! + ys[j + 1]!) / 2], simple),
    ),
  )
  let best: Rect | undefined
  let most = 0
  for (let w = 0; w < xs.length - 1; w++)
    for (let s = 0; s < ys.length - 1; s++) {
      let top = ys.length - 1
      for (let e = w; e < xs.length - 1 && top > s; e++) {
        let n = s
        while (n < top && grid[e]![n]) n++
        top = n
        const size = (xs[e + 1]! - xs[w]!) * (ys[top]! - ys[s]!)
        if (top > s && size > most) [best, most] = [[xs[w]!, ys[s]!, xs[e + 1]!, ys[top]!], size]
      }
    }
  return best
}

/** On which side of a rectangle a point is, at most so far beyond it. */
const edgeAt = (rect: Rect, [x, y]: P2, beyond = 0.06): Edge | undefined =>
  EDGES.find((edge) => {
    const [from, to] = spanOf(rect, edge)
    const [along, off] = edge % 2 ? [x, y] : [y, x]
    return along > from && along < to && near(off, rect[edge], beyond)
  })

/** Where an outline goes on beyond the rectangle in it. */
function baysOf(outline: P2[], rect: Rect): Hole[] {
  return EDGES.flatMap((edge) => {
    const [from, to] = spanOf(rect, edge)
    const stops = [...new Set([from, ...outline.map((p) => p[edge % 2 ? 0 : 1]), to])]
      .filter((n) => n >= from && n <= to)
      .sort((a, b) => a - b)
    const out = rect[edge] + (edge < 2 ? -0.05 : 0.05)
    const bays: Hole[] = []
    for (const [i, end] of stops.slice(1).entries()) {
      const start = stops[i]!
      const middle = (start + end) / 2
      if (!pointInPolygon(edge % 2 ? [middle, out] : [out, middle], outline)) continue
      // A corner somewhere else in the room parts no bay.
      const last = bays.at(-1)
      if (last?.to === start) last.to = end
      else bays.push({ edge, from: start, to: end, kind: 'bay' })
    }
    return bays
  })
}

/** `isWayIn`: through these openings one comes into it. */
export function shellOf(floor: Floor, room: Room, isWayIn: (id: string) => boolean): Shell | undefined {
  const outline = dedupeOutline(room.outline)
  const rect = largestIn(outline)
  if (!rect) return undefined
  const holes = baysOf(outline, rect)
  // One bay that goes around a corner of the rectangle is no part of either side.
  if (holes.some((bay) => !around(outline, rect, bay).length)) return undefined
  const depth: Shell['depth'] = [0, 0, 0, 0]
  for (const wall of floor.walls) {
    const middle: P2 = [(wall.from[0] + wall.to[0]) / 2, (wall.from[1] + wall.to[1]) / 2]
    const isAcross = near(wall.from[0], wall.to[0])
    const ends = [wall.from, wall.to].map((p) => p[isAcross ? 1 : 0])
    const [low, high] = [Math.min(...ends), Math.max(...ends)]
    for (const edge of EDGES) {
      const [from, to] = spanOf(rect, edge)
      const isThere = isAcross === (edge % 2 === 0) && near(middle[edge % 2 ? 1 : 0], rect[edge])
      if (!isThere || Math.min(high, to) - Math.max(low, from) < 0.3) continue
      depth[edge] = Math.max(depth[edge], wall.thickness / 2)
      // Beside another room, if the wall between them is one.
      const beside = floor.rooms.find(
        (one) =>
          one !== room &&
          !one.open &&
          pointInPolygon(beyond(rect, edge, [Math.max(low, from), Math.min(high, to)]), one.outline),
      )
      if (beside && !wall.exterior)
        holes.push({ edge, from: Math.max(low, from), to: Math.min(high, to), kind: 'room' })
    }
    for (const opening of wall.openings) {
      if (!openingRooms(floor, wall, opening).includes(room)) continue
      const at = wallPoint(wall, opening.at)
      const kind = opening.type === 'window' ? 'window' : 'door'
      const more = {
        ...(kind === 'door' && isWayIn(opening.id) && { isWayIn: true as const }),
        ...(opening.type === 'glassdoor' && { isGlass: true as const }),
      }
      const edge = edgeAt(rect, at)
      if (edge === undefined) {
        // In a bay: that has it.
        const bay = holes.find((one) => {
          const [along, off] = one.edge % 2 ? at : [at[1], at[0]]
          const isBeyond = one.edge < 2 ? off < rect[one.edge] : off > rect[one.edge]
          return one.kind === 'bay' && isBeyond && along > one.from - 0.06 && along < one.to + 0.06
        })
        if (bay) Object.assign(bay, more)
        continue
      }
      const along = at[edge % 2 ? 0 : 1]
      holes.push({ edge, from: along - opening.width / 2, to: along + opening.width / 2, kind, ...more })
    }
  }
  return { rect, depth, holes }
}

const beyond = (rect: Rect, edge: Edge, [from, to]: [number, number]): P2 => {
  const [along, off] = [(from + to) / 2, rect[edge] + (edge < 2 ? -0.3 : 0.3)]
  return edge % 2 ? [along, off] : [off, along]
}

/** Part of the rectangle as an outline, with the bays that lie at it. */
export function outlineOf(part: Rect, { rect, holes }: Shell, whole: P2[]): P2[] {
  const [w, s, e, n] = part
  const corners: P2[] = [[w, s], [e, s], [e, n], [w, n]] // prettier-ignore
  const outline = dedupeOutline(whole)
  return dedupeOutline(
    ([1, 2, 3, 0] as const).flatMap((edge, i): P2[] => {
      const [from, to] = spanOf(part, edge)
      const isForth = edge === 1 || edge === 2
      const bays = holes
        .filter((one) => one.kind === 'bay' && one.edge === edge && near(part[edge], rect[edge], 0.01))
        .filter((one) => one.from > from - 0.01 && one.to < to + 0.01)
        .sort((a, b) => (isForth ? a.from - b.from : b.from - a.from))
      return [corners[i]!, ...bays.flatMap((bay) => around(outline, rect, bay))]
    }),
  )
}

const isSame = (p: P2, q: P2) => near(p[0], q[0], 0.01) && near(p[1], q[1], 0.01)

/** The corners of an outline from one end of a bay to the other; none when the bay doesn't end at the outline. */
function around(outline: P2[], rect: Rect, { edge, from, to }: Hole): P2[] {
  const at = (along: number): P2 => (edge % 2 ? [along, rect[edge]] : [rect[edge], along])
  const isForth = edge === 1 || edge === 2
  const ends = isForth ? [at(from), at(to)] : [at(to), at(from)]
  // An end may lie in the middle of a side: then that goes on from the rectangle to the bay.
  const all = outline.flatMap((p, i) => {
    const q = outline[(i + 1) % outline.length]!
    const isOn = (one: P2) =>
      ([0, 1] as const).every((k) => one[k] > Math.min(p[k], q[k]) - 0.01 && one[k] < Math.max(p[k], q[k]) + 0.01)
    const far = (one: P2) => Math.abs(one[0] - p[0]) + Math.abs(one[1] - p[1])
    const more = ends.filter((one) => isOn(one) && !isSame(one, p) && !isSame(one, q))
    return [p, ...more.sort((a, b) => far(a) - far(b))]
  })
  const [start, end] = ends.map((one) => all.findIndex((p) => isSame(p, one)))
  if (start! < 0 || end! < 0) return []
  return end! > start! ? all.slice(start, end! + 1) : [...all.slice(start), ...all.slice(0, end! + 1)]
}

// ---------------------------------------------------------------- the same, turned

/** A quarter to the left, so many times. */
export const turnedPoint = ([x, y]: P2, quarters: number): P2 =>
  quarters <= 0 ? [x, y] : turnedPoint([0 - y, x], quarters - 1)
export const turnedRect = ([w, s, e, n]: Rect, quarters: number): Rect =>
  bounds([turnedPoint([w, s], quarters), turnedPoint([e, n], quarters)])

export function turnedShell(shell: Shell, quarters: number): Shell {
  if (quarters <= 0) return shell
  const [w, s, e, n] = shell.depth
  return turnedShell(
    {
      rect: turnedRect(shell.rect, 1),
      depth: [n, w, s, e],
      holes: shell.holes.map((hole) => ({
        ...hole,
        edge: ((hole.edge + 1) % 4) as Edge,
        // What went to the north goes to the west now.
        ...(hole.edge % 2 ? {} : { from: 0 - hole.to, to: 0 - hole.from }),
      })),
    },
    quarters - 1,
  )
}
