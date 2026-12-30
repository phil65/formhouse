/** A plan is drawn looking in from the street. Only the finished house is turned. */
import type { Rect } from '../../house/schema.js'
import { chance, cm } from '../dice.js'
import type { Brief, PlanWishes } from './wishes.js'

type Pattern = NonNullable<PlanWishes['type']>
export interface Shell {
  width: number
  depth: number
  type: Pattern
  roofs: Rect[]
  /** A corner left out or the court, always in the back part. */
  cut?: Rect
  /** The left edge of the flight. */
  stairs?: number
  entry: number
  front: number
}

export interface Division {
  hall: Rect[]
  rooms: Rect[]
}
export const STAIR = 2.12
export const RUN = 2.48
const AISLE = 1.26
export const ENTRY = 1.36
const width = ([x, , u]: Rect) => u - x
const depth = ([, y, , v]: Rect) => v - y
type Roll = (name: string) => number

function envelope(w: number, d: number, shape: PlanWishes['shape'], roll: Roll): Pick<Shell, 'roofs' | 'cut'> {
  if (shape === 'L') {
    const a = cm(w * (0.34 + 0.1 * roll('elbow')))
    const b = cm(d * (0.66 + 0.11 * roll('wing')))
    const left = roll('side') < 0.5
    return {
      cut: left ? [0, b, a, d] : [cm(w - a), b, w, d],
      roofs: [[0, 0, w, b], left ? [a, b, w, d] : [0, b, cm(w - a), d]],
    }
  }
  if (shape === 'courtyard') {
    const a = cm(w * (0.33 + 0.06 * roll('west')))
    const b = cm(d * (0.34 + 0.055 * roll('south')))
    const c = cm(w * (0.61 + 0.06 * roll('east')))
    const e = cm(d * (0.62 + 0.06 * roll('north')))
    return {
      cut: [a, b, c, e],
      roofs: [
        [0, 0, w, b],
        [0, b, a, e],
        [c, b, w, e],
        [0, e, w, d],
      ],
    }
  }
  return { roofs: [[0, 0, w, d]] }
}

export function shellOf({ wishes: w, levels, area, seed }: Brief, i: number): Shell {
  const roll = (key: string) => chance(seed, i, key)
  const many = levels.length > 1
  const type = w.type ?? (w.shape === 'long' ? 'corridor' : !many && roll('open') < 0.35 ? 'open' : 'hall')
  const long = w.shape === 'long' || (!w.shape && type === 'corridor')
  // Allow for walls and stair openings before taking a corner or a court away.
  const gross =
    (((area + 4.3 * (levels.length - 1)) / levels.length) * 1.115) /
    (w.shape === 'L' ? 0.89 : w.shape === 'courtyard' ? 0.92 : 1)
  const aspect =
    type === 'shotgun'
      ? (17 + 10 * roll('width')) / gross
      : long
        ? 0.48 + 0.24 * roll('ratio')
        : 0.93 + 0.48 * roll('ratio')
  const wide = w.size ? cm(w.size[0]) : cm(Math.sqrt(gross * aspect))
  const deep = w.size ? cm(w.size[1]) : cm(gross / wide)
  const shape = envelope(wide, deep, w.shape, roll)
  const passage = type === 'corridor' && !shape.cut
  const fraction = passage
    ? 0.61 + 0.17 * roll('strip')
    : type === 'open' && !many
      ? 0.25 + 0.15 * roll('foyer')
      : 0.4 + 0.15 * roll('front')
  const front =
    shape.cut && w.shape === 'courtyard' ? shape.cut[1] : cm(Math.max(many ? RUN + AISLE : 2.1, deep * fraction))
  const rest = wide - (ENTRY + (many ? STAIR : 0))
  const corner = shape.cut && w.shape === 'L' ? shape.cut[0] || shape.cut[2] : undefined
  let off = rest * (0.35 + 0.3 * roll('axis'))
  if (many && passage) off = 0
  else if (many && corner && corner - STAIR / 2 < rest - 1.6 && corner > STAIR / 2 + 1.6) off = cm(corner - STAIR / 2)
  else if (rest < 3.65 || roll('edge') < 0.13) off = roll('left') < 0.5 ? 0 : rest
  const entry = type === 'shotgun' ? 0 : cm(off + (many ? STAIR : 0))
  return { width: wide, depth: deep, type, ...shape, front, entry, ...(many && { stairs: cm(off) }) }
}

/** Divide a bay along its longer side first. A cut facing the end of the hall can put a door on either side. */
function divide(rooms: Rect[], count: number, roll: Roll, centre: number) {
  while (rooms.length < count && rooms.length) {
    const value = (r: Rect) => Math.max(width(r), depth(r))
    const r = rooms.reduce((best, next) => (value(next) > value(best) ? next : best))
    const axis = width(r) > depth(r) ? 0 : 1
    const end = axis + 2
    const k = rooms.length
    const span = r[end]! - r[axis]
    const cut =
      axis === 0 && Math.abs(centre - r[0] - span / 2) < span * 0.18 && roll('pair' + k) < 0.55
        ? centre
        : cm(r[axis] + span * (0.38 + 0.24 * roll('ratio' + k)))
    const other: Rect = [...r]
    r[end] = cut
    other[axis] = cut
    rooms.push(other)
  }
}

function row(w: number, d: number, count: number, roll: Roll): Division | undefined {
  // In a wider row there is room for a bath beside the last bedroom.
  const pair = w >= 4.7 && count >= 4
  const f = cm(d * (pair ? 0.23 + 0.05 * roll('porch') : 0.16 + 0.06 * roll('porch')))
  const hall: Rect[] = [[0, 0, ENTRY, f]]
  const rooms: Rect[] = [[ENTRY, 0, w, f]]
  const end = pair ? cm(d - 3.8) : d
  if (end - f < 1.6 || f < 1.6) return
  const rows = Math.min(count - (pair ? 3 : 1), Math.max(1, Math.round((end - f) / w)))
  for (let i = 0; i < rows; i++)
    rooms.push([0, cm(f + ((end - f) * i) / rows), w, cm(f + ((end - f) * (i + 1)) / rows)])
  if (pair) rooms.push([0, end, 2, d], [2, end, w, d])
  divide(rooms, count, roll, w / 2)
  return { rooms, hall }
}

export function divideFloor(shell: Shell, count: number, level: number, seed: number, i: number): Division | undefined {
  const { width: w, depth: d, type, cut, entry, stairs, front: f } = shell
  const roll = (key: string) => chance(seed, i, level, key)
  if (type === 'shotgun') return row(w, d, count, roll)
  if (stairs !== undefined && w < STAIR + ENTRY) return
  const hall: Rect[] = []
  const rooms: Rect[] = []
  const add = (...box: Rect) => {
    if (width(box) > 0.001 && depth(box) > 0.001) rooms.push(box)
  }
  const a = stairs ?? entry
  const b = level ? entry : cm(entry + ENTRY)
  const corridor = type === 'corridor' && !cut
  const court = cut && cut[0] > 0 && cut[2] < w
  const strip = cm(f - AISLE)
  if (stairs !== undefined) hall.push([a, 0, entry, RUN])
  if (!level) hall.push([entry, 0, b, stairs === undefined ? f : RUN])
  if (corridor && stairs !== undefined) {
    // At the head of the stairs one turns into the aisle. Keep the whole width of the flight clear.
    const head = cm(RUN + AISLE)
    const aisle = cm(entry + ENTRY)
    hall.push([0, RUN, entry, head], [entry, RUN, aisle, f])
    add(0, head, entry, f)
    if (level) {
      add(entry, 0, w, RUN)
      add(aisle, RUN, w, f)
    } else add(aisle, 0, w, f)
  } else {
    if (stairs !== undefined) hall.push([a, RUN, b, f])
    // A cross passage takes the inner end of the bay, leaving a room at the outside wall.
    const flank = (x: number, u: number, left: boolean) => {
      const span = u - x
      if (span < 0.001) return
      const across =
        !corridor &&
        strip >= 1.8 &&
        span > 2.9 &&
        count >= 5 &&
        roll(left ? 'extend left' : 'extend right') < (court ? 0.88 : 0.5)
      if (!across) {
        add(x, 0, u, f)
        return
      }
      const extend = span > 4.5 ? cm(span * (0.42 + 0.18 * roll('reach'))) : span
      const l = left ? cm(u - extend) : x
      const r = left ? u : cm(x + extend)
      hall.push([l, strip, r, f])
      add(l, 0, r, strip)
      if (left) add(x, 0, l, f)
      else add(r, 0, u, f)
    }
    flank(0, a, true)
    flank(b, w, false)
  }

  if (cut) {
    const [x, y, u, v] = cut
    if (court) {
      add(0, y, x, v)
      add(u, y, w, v)
      add(0, v, w, d)
    } else {
      if (y - f < 1.6) return
      add(x, f, u, y)
      if (x === 0) add(u, f, w, d)
      else add(0, f, x, d)
    }
  } else add(0, f, w, d)
  if (
    hall.some((r) => width(r) <= 0 || depth(r) <= 0) ||
    rooms.length > count ||
    f > d - 1.6 ||
    (stairs !== undefined && f < RUN + AISLE - 0.001)
  )
    return
  divide(rooms, count, roll, cm((a + b) / 2))
  if (rooms.some((r) => Math.min(width(r), depth(r)) < 1.38)) return
  return { hall, rooms }
}
