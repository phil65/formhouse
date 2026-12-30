/** Which walls meet, which outlines run along them, and what outline the walls around a point make. */
import { area, dedupeOutline, pointInPolygon, wallDirection, wallLength } from './plan.js'
import type { Floor, P2, Wall } from './schema.js'

/** Between the faces of two walls that were meant to meet, in metres. */
export const GAP = 0.25
/** Closer than this they do. */
export const JOINT = 0.03

export const minus = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]]
/** From a point so many metres in a direction. */
export const go = (from: P2, dir: P2, metres: number): P2 => [from[0] + dir[0] * metres, from[1] + dir[1] * metres]
export const dot = (a: P2, b: P2): number => a[0] * b[0] + a[1] * b[1]
export const cross = (a: P2, b: P2): number => a[0] * b[1] - a[1] * b[0]
/** Tenths of a millimetre: what is computed has no more digits than what is written. */
export const tidy = (p: P2): P2 => [Math.round(p[0] * 1e4) / 1e4 + 0, Math.round(p[1] * 1e4) / 1e4 + 0]

/** From a point to the middle of a wall. */
export function distance(point: P2, wall: Wall): number {
  const dir = wallDirection(wall)
  const along = Math.min(wallLength(wall), Math.max(0, dot(minus(point, wall.from), dir)))
  return Math.hypot(...minus(go(wall.from, dir, along), point))
}

/** How far it is from a point in a direction to the line of a wall; undefined when they run side by side. */
export function untilLine(from: P2, dir: P2, wall: Wall): number | undefined {
  const other = wallDirection(wall)
  const turn = cross(dir, other)
  return Math.abs(turn) < 0.1 ? undefined : cross(minus(wall.from, from), other) / turn
}

// ---------------------------------------------------------------- outlines

/** A stretch of an edge, in metres from its first point, and how it is moved. */
export interface Shift {
  start: number
  end: number
  by: P2
  /** Where its two ends go when that is known, along a slanted wall for example: they are as far off as `by`, not beside it. */
  ends?: [P2 | undefined, P2 | undefined]
}

/** An edge left shorter than this is none any more. */
const LEAST = 0.3

/**
 * An outline with stretches of its edges moved: the edges beside them get longer or shorter, and where only a part of an
 * edge moves there is a step. Undefined when an edge would vanish.
 */
export function shifted(outline: P2[], shiftsOf: (from: P2, to: P2) => Shift[]): P2[] | undefined {
  const points = dedupeOutline(outline)
  let isMoved = false
  const pieces = points.flatMap((from, edge) => {
    const to = points[(edge + 1) % points.length]!
    const length = Math.hypot(...minus(to, from))
    const dir: P2 = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
    const moved = shiftsOf(from, to).sort((a, b) => a.start - b.start)
    const all: Shift[] = []
    let at = 0
    for (const one of moved) {
      const start = Math.max(at, one.start)
      if (one.end - start < 1e-6) continue
      isMoved = true
      if (start - at > 1e-6) all.push({ start: at, end: start, by: [0, 0] })
      all.push({ ...one, start })
      at = one.end
    }
    if (length - at > 1e-6) all.push({ start: at, end: length, by: [0, 0] })
    return all.map(({ start, end, by, ends = [undefined, undefined] }) => {
      const [a, b] = [go(from, dir, start), go(from, dir, end)]
      const known: [boolean, boolean] = [ends[0] !== undefined, ends[1] !== undefined]
      return { edge, dir, length: end - start, a: go(a, ends[0] ?? by, 1), b: go(b, ends[1] ?? by, 1), known, was: b }
    })
  })
  if (!isMoved) return outline
  /** Where one piece goes over into the next: one point, or the two of a step. */
  const joints = pieces.map((piece, i) => {
    const next = pieces[(i + 1) % pieces.length]!
    const turn = cross(piece.dir, next.dir)
    if (piece.edge === next.edge || Math.abs(turn) < 0.05) return [piece.b, next.a]
    const meet = go(piece.a, piece.dir, cross(minus(next.a, piece.a), next.dir) / turn)
    const isAt = (p: P2) => Math.hypot(...minus(p, meet)) < 0.02
    // The wall beside it goes on in another direction than this one ends: from there it is back to the old corner.
    if (piece.known[1] && !isAt(piece.b)) return [piece.b, piece.was]
    if (next.known[0] && !isAt(next.a)) return [piece.was, next.a]
    return [meet]
  })
  const isThere = pieces.every(({ dir, length }, i) => {
    const [start, end] = [joints.at(i - 1)!.at(-1)!, joints[i]![0]!]
    return dot(minus(end, start), dir) > Math.min(LEAST, length / 2)
  })
  // It begins where it did.
  return isThere ? dedupeOutline([joints.at(-1)!, ...joints.slice(0, -1)].flat().map(tidy)) : undefined
}

/** A wall ends sooner than an outline that runs along the faces of others, or later: up to here it is the same corner. */
export const CORNER = 0.2

/** The stretch of an edge along a wall, up to so far from the wall's middle; undefined when there is none. */
export function along(wall: Wall, from: P2, to: P2, reach: number): { start: number; end: number } | undefined {
  const length = Math.hypot(...minus(to, from))
  const dir: P2 = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
  const line = wallDirection(wall)
  if (Math.abs(cross(dir, line)) > 0.02) return undefined
  if (Math.abs(cross(minus(from, wall.from), line)) > reach || Math.abs(cross(minus(to, wall.from), line)) > reach)
    return undefined
  const [a, b] = [dot(minus(wall.from, from), dir), dot(minus(wall.to, from), dir)]
  const [start, end] = [Math.max(0, Math.min(a, b)), Math.min(length, Math.max(a, b))]
  if (end - start < 0.1) return undefined
  // A short edge has no room for both corners.
  const corner = Math.min(CORNER, length / 3)
  return { start: start < corner ? 0 : start, end: length - end < corner ? length : end }
}

/** An outline that was drawn along the faces of its walls, now along their middles: else its doorways have no floor. */
export function toMiddles({ walls }: Floor, outline: P2[]): P2[] {
  const moved = shifted(outline, (from, to) => {
    const length = Math.hypot(...minus(to, from))
    const right: P2 = [(to[1] - from[1]) / length, (from[0] - to[0]) / length]
    // Along the middle of one already: another one lies beside it.
    if (walls.some((wall) => along(wall, from, to, JOINT))) return []
    for (const wall of walls) {
      const off = dot(minus(wall.from, from), right)
      if (Math.abs(off - wall.thickness / 2) > JOINT) continue
      const stretch = along(wall, from, to, wall.thickness / 2 + JOINT)
      if (stretch && stretch.end - stretch.start > length * 0.6)
        return [{ start: 0, end: length, by: go([0, 0], right, off) }]
    }
    return []
  })
  return moved ?? outline
}

// ---------------------------------------------------------------- gaps

/**
 * How much longer a wall has to be at one end (0 `from`, 1 `to`) to meet another one, and which: undefined when it meets
 * one already or none is near. Negative: it goes too far, which `past` allows.
 */
export function shortOf(
  floor: Floor,
  wall: Wall,
  end: 0 | 1,
  { past = 0, slack = () => GAP }: { past?: number; slack?: (other: Wall) => number } = {},
): { other: Wall; metres: number; gap: number } | undefined {
  const point = end ? wall.to : wall.from
  const out = go([0, 0], wallDirection(wall), end ? 1 : -1)
  const others = floor.walls.filter((other) => other !== wall)
  let best: { other: Wall; metres: number; gap: number } | undefined
  for (const other of others) {
    const line = wallDirection(other)
    const metres = untilLine(point, out, other)
    if (metres === undefined) {
      // One that goes on in the same line: up to where it begins.
      for (const begin of [other.from, other.to]) {
        const [off, aside] = [dot(minus(begin, point), out), Math.abs(cross(minus(begin, point), out))]
        if (aside < 0.06 && off > 0 && off <= GAP && (!best || off < Math.abs(best.metres)))
          best = { other, metres: off, gap: off }
      }
      continue
    }
    if (metres < -past) continue
    const gap = metres - other.thickness / 2 / Math.abs(cross(out, line))
    if (gap > GAP) continue
    const at = dot(minus(go(point, out, metres), other.from), line)
    // At a corner the other one may be short as well.
    const more = wall.thickness / 2 + slack(other)
    if (at < -more || at > wallLength(other) + more) continue
    if (!best || Math.abs(metres) < Math.abs(best.metres)) best = { other, metres, gap }
  }
  return best
}

/** Draws walls that stop just short of another one up to its middle. What was done, in words. */
export function closeGaps(floor: Floor, ids: Iterable<string>): string[] {
  const only = new Set(ids)
  return floor.walls.flatMap((wall) => {
    if (!only.has(wall.id)) return []
    return ([0, 1] as const).flatMap((end) => {
      const point = end ? wall.to : wall.from
      if (floor.walls.some((other) => other !== wall && distance(point, other) < other.thickness / 2 + JOINT)) return []
      // One that is there already isn't made longer, so it has to reach that far itself.
      const short = shortOf(floor, wall, end, { slack: (other) => (only.has(other.id) ? GAP : JOINT) })
      if (!short || short.gap < JOINT) return []
      lengthen(wall, end, go([0, 0], wallDirection(wall), end ? short.metres : -short.metres))
      return [
        `wall ${wall.id} stopped ${Math.round(short.gap * 100)} cm short of ${short.other.id}: it goes up to it now`,
      ]
    })
  })
}

/** Moves one end of a wall; its openings stay where they are. */
export function lengthen(wall: Wall, end: 0 | 1, by: P2): void {
  const dir = wallDirection(wall)
  if (end) wall.to = tidy(go(wall.to, by, 1))
  else {
    wall.from = tidy(go(wall.from, by, 1))
    for (const opening of wall.openings) opening.at = Math.round((opening.at - dot(by, dir)) * 1e4) / 1e4
  }
}

// ---------------------------------------------------------------- the outline around a point

type Segment = { id: string; a: P2; b: P2 }

/** The outline the walls around a point make, along their middles; throws what is open. */
export function outlineAround(floor: Floor, point: P2): P2[] {
  const segments = floor.walls.map((wall): Segment => {
    const ends = ([0, 1] as const).map((end) => {
      const at = end ? wall.to : wall.from
      const short = shortOf(floor, wall, end, { past: wall.thickness / 2 + GAP })
      return short ? go(at, wallDirection(wall), end ? short.metres : -short.metres) : at
    })
    return { id: wall.id, a: ends[0]!, b: ends[1]! }
  })
  const { nodes, next, loose } = graphOf(segments)
  /** Whether no wall leads from a corner to those of the outline. */
  const isApart = (corner: P2): boolean => {
    const seen = new Set([nodes.indexOf(corner)])
    for (const i of seen) for (const to of next.get(i) ?? []) seen.add(to)
    return ![...seen].some((i) => best!.includes(nodes[i]!))
  }
  let best: P2[] | undefined
  const rings: P2[][] = []
  const walked = new Set<string>()
  for (const [from, tos] of next)
    for (const to of tos) {
      const ring: number[] = []
      let [u, v] = [from, to]
      while (!walked.has(`${u} ${v}`)) {
        walked.add(`${u} ${v}`)
        ring.push(u)
        // The first one to the left of where one came from, seen from above: so the inside stays on the left.
        const around = next.get(v)!
        ;[u, v] = [v, around[(around.indexOf(u) + around.length - 1) % around.length]!]
      }
      const outline = ring.map((i) => nodes[i]!)
      if (ring.length < 3 || area(outline) < 0.01) continue
      rings.push(outline)
      if (!pointInPolygon(point, outline)) continue
      if (!best || area(outline) < area(best)) best = outline
    }
  if (best) {
    const [around, corners] = [best, new Set(best)]
    // A closed one that hangs together with none of its walls. A shaft of a square metre may be a column.
    const inside = rings.find(
      (ring) => area(ring) > 1 && ring.every((p) => !corners.has(p) && pointInPolygon(p, around)) && isApart(ring[0]!),
    )
    if (inside)
      throw new Error(
        `the room around [${point.join(', ')}] would go all around another one, at [${tidy(inside[0]!).join(', ')}]: an outline has no holes, so connect the two with a wall or give an outline`,
      )
    return straight(best).map(tidy)
  }
  const off = ({ at }: { at: P2 }) => Math.hypot(...minus(at, point))
  const open = loose
    .sort((a, b) => off(a) - off(b))
    .slice(0, 3)
    .map(({ id, at }) => `${id} at [${tidy(at).join(', ')}]`)
  throw new Error(
    `the walls around [${point.join(', ')}] don't close${open.length ? `: no other wall is at the end of ${open.join(', ')}` : ''}; add what is missing, or give an outline`,
  )
}

/** The points where walls meet and between which they run, each with its neighbours against the clock; `loose` ends are left out. */
function graphOf(segments: Segment[]) {
  const nodes: P2[] = []
  const nodeAt = (p: P2): number => {
    const known = nodes.findIndex((one) => Math.hypot(...minus(one, p)) < 0.06)
    return known < 0 ? nodes.push(p) - 1 : known
  }
  const next = new Map<number, number[]>()
  const link = (a: number, b: number) => {
    const list = next.get(a) ?? []
    if (!list.includes(b)) next.set(a, [...list, b])
  }
  for (const { a, b } of segments) for (const p of [a, b]) nodeAt(p)
  for (const [i, one] of segments.entries())
    for (const other of segments.slice(i + 1)) {
      const [d, e] = [minus(one.b, one.a), minus(other.b, other.a)]
      const turn = cross(d, e)
      if (Math.abs(turn) < 1e-9) continue
      const t = cross(minus(other.a, one.a), e) / turn
      const s = cross(minus(other.a, one.a), d) / turn
      if (t > -1e-6 && t < 1 + 1e-6 && s > -1e-6 && s < 1 + 1e-6) nodeAt(go(one.a, d, t))
    }
  for (const { a, b } of segments) {
    const length = Math.hypot(...minus(b, a))
    if (length < 1e-6) continue
    const dir: P2 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
    const on = nodes
      .map((p, i) => ({ i, t: dot(minus(p, a), dir), off: Math.abs(cross(minus(p, a), dir)) }))
      .filter(({ t, off }) => off < 0.06 && t > -0.06 && t < length + 0.06)
      .sort((p, q) => p.t - q.t)
    for (const [k, { i }] of on.slice(1).entries()) {
      link(on[k]!.i, i)
      link(i, on[k]!.i)
    }
  }
  const loose: { id: string; at: P2 }[] = []
  // A wall that ends in the room is no side of it, nor is one that hangs on that one.
  const ends = [...next].filter(([, to]) => to.length === 1).map(([i]) => i)
  for (const i of ends) {
    const at = nodes[i]!
    const id = segments.find(({ a, b }) => [a, b].some((p) => Math.hypot(...minus(p, at)) < 0.06))?.id
    if (id) loose.push({ id, at })
  }
  while (ends.length) {
    const i = ends.pop()!
    const to = next.get(i)?.[0]
    next.delete(i)
    if (to === undefined) continue
    const left = next.get(to)?.filter((one) => one !== i)
    if (!left) continue
    next.set(to, left)
    if (left.length === 1) ends.push(to)
  }
  for (const [i, list] of next) {
    const angle = (to: number) => Math.atan2(...(minus(nodes[to]!, nodes[i]!).reverse() as P2))
    list.sort((a, b) => angle(a) - angle(b))
  }
  return { nodes, next, loose }
}

/** Without the points at which an outline goes straight on. */
export const straight = (outline: P2[]): P2[] =>
  outline.filter((p, i) => {
    const [a, b] = [outline.at(i - 1)!, outline[(i + 1) % outline.length]!]
    const [u, v] = [minus(p, a), minus(b, p)]
    return Math.abs(cross(u, v)) > 1e-3 * Math.hypot(...u) * Math.hypot(...v)
  })
