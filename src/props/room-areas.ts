import type { Place } from '../house/place.js'
import type { Rect, Side } from '../house/schema.js'
import { fail } from '../sandbox/code.js'
import type { RoomWhere } from './room.js'

export interface Strips {
  front: number
  back: number
  side: number
  group: number
  aisle: number
}

interface Strip {
  rect: Rect
  length: number
  place: Place
  windows: string[]
}

export interface Areas {
  front: Strip
  back: Strip
  edges: Strip[]
  middle: Rect[]
  wings: Rect[]
  turn: number
}

/** Join the two halves of a long room again, leaving the other arms of an L alone. */
function hall({ zones }: RoomWhere) {
  const [first, ...others] = zones.map((z) => z.rect)
  const [x, y, e, n] = first!
  const i = others.findIndex(
    ([a, b, c, d]) => (a === x && c === e && (d === y || b === n)) || (b === y && d === n && (c === x || a === e)),
  )
  if (i < 0) return { rect: first!, wings: others }
  const [a, b, c, d] = others.splice(i, 1)[0]!
  return { rect: [Math.min(x, a), Math.min(y, b), Math.max(e, c), Math.max(n, d)] as Rect, wings: others }
}

/** Reserve both ends, then the sides that fit, then a way through the middle.
 * Coordinates run across the short side and along the long one. */
export function roomAreas(where: RoomWhere, given: unknown): Areas {
  const keys = ['front', 'back', 'side', 'aisle', 'group']
  if (typeof given !== 'object' || !given || Object.keys(given).some((key) => !keys.includes(key)))
    throw fail('roomAreas takes settings with ' + keys.join(', '))
  const { front, back, side, aisle, group } = given as Strips
  if (![front, back, side, aisle, group].every((n) => Number.isFinite(n) && n > 0))
    throw fail('roomAreas needs front, back, side, aisle and group in metres, all positive')
  const {
    rect: [x, y, e, n],
    wings,
  } = hall(where)
  const across = e - x > n - y
  const [w, d] = across ? [n - y, e - x] : [e - x, n - y]
  const part = (u: number, v: number, r: number, t: number): Rect =>
    across ? [x + v, y + u, x + t, y + r] : [x + u, y + v, x + r, y + t]
  const entry = where.doors[0]?.at
  const near = !entry || (across ? entry[0] - x : entry[1] - y) < d / 2
  const strip = (rect: Rect, against: Side, length: number): Strip => {
    const [a, b, c, f] = rect
    const windows = where.windows.filter(
      ({ at: [u, v] }) => u >= a - 0.2 && u <= c + 0.2 && v >= b - 0.2 && v <= f + 0.2,
    )
    return { rect, place: { within: rect, against }, length, windows: windows.map((o) => o.id) }
  }
  const scale = Math.min(1, (d * 0.68) / (front + back))
  const lo = scale * (near ? front : back)
  const hi = d - scale * (near ? back : front)
  const start = strip(part(0, 0, w, lo), across ? 'west' : 'south', w)
  const end = strip(part(0, hi, w, d), across ? 'east' : 'north', w)
  const left = strip(part(0, lo, side, hi), across ? 'south' : 'west', hi - lo)
  const edges = [left, strip(part(w - side, lo, w, hi), across ? 'north' : 'east', hi - lo)].sort(
    (a, b) => b.windows.length - a.windows.length,
  )
  const count = Math.max(0, Math.min(2, Math.floor((w - group - aisle) / side)))
  const l = count === 2 || (count === 1 && edges[0] === left) ? side : 0
  const r = w - count * side + l
  const mid = (l + r) / 2
  const middle =
    r - l >= 2 * group + aisle
      ? [part(l, lo, mid - aisle / 2, hi), part(mid + aisle / 2, lo, r, hi)]
      : [part(l, lo, r, hi)]
  return {
    front: near ? start : end,
    back: near ? end : start,
    edges: edges.slice(0, count),
    middle,
    wings,
    turn: across ? 90 : 0,
  }
}
