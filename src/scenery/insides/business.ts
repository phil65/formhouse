/** The rooms of a shop, a café, a workshop: one at the street, and one behind it where the house is deep enough. */
import { bounds, clearOutline } from '../../house/plan.js'
import type { Floor, Rect, Room } from '../../house/schema.js'
import { cm, mm } from '../dice.js'
import { HOME, isUse, USES, type Use, type UseName } from '../uses.js'
import { isFree, THIN } from './layout.js'
import type { Shell } from './shell.js'

/** Whether a room belongs to a shop: one for living in is none, whatever way that is said. */
export const isBusiness = ({ use }: Room): boolean => use !== undefined && use !== HOME
/** Whether it is still as its style has made it: nothing says what is in it. */
export const isUnmade = (room: Room): boolean =>
  isBusiness(room) && !(isUse(room.use) && [room.use, USES[room.use].back.id].includes(room.id.replace(/-\d+$/, '')))

/** Metres a room behind has at least, and the share of the depth that is at the street where there is more than enough. */
const BEHIND = 2.6
const BEFORE = 0.62

/** A front a little too narrow still does: what has no room is left out. */
const NEARLY = 0.75

/** Whether that has room there, the metres between its walls. */
export function hasRoomFor(name: UseName, { rect: [w, s, e, n], depth }: Shell): boolean {
  const { least }: Use = USES[name]
  const [wide, deep] = [e - w - depth[0] - depth[2], n - s - depth[1] - depth[3]]
  return wide >= least[0] * NEARLY && deep >= least[1] * NEARLY
}

/** In a round room the least rectangle must fit in the middle, on the inside of every wall. */
export function fitsInMiddle(name: UseName, floor: Floor, room: Room): boolean {
  const outline = clearOutline(floor, room)
  const [w, s, e, n] = bounds(outline)
  const [wide, deep] = USES[name].least
  const x = (w + e) / 2
  const y = (s + n) / 2
  return (
    outline.length >= 3 &&
    outline.every(([a, b], i) => {
      const [c, d] = outline[(i + 1) % outline.length]!
      const dx = c - a
      const dy = d - b
      return dx * (y - b) - dy * (x - a) >= (Math.abs(dx) * deep + Math.abs(dy) * wide) / 2
    })
  )
}

/** The room at the street and the one behind it, or only one. Its front is in the south, as that of every house in its plot. */
export function shopParts(name: UseName, shell: Shell): [Rect] | [Rect, Rect] {
  const { least, usual }: Use = USES[name]
  const [w, s, e, n] = shell.rect
  const [front, back] = [s + shell.depth[1], n - shell.depth[3]]
  const wide = e - w - shell.depth[0] - shell.depth[2]
  const deep = Math.max((usual[0] * usual[1]) / wide, (back - front) * BEFORE)
  const last = back - BEHIND - THIN / 2
  const first = front + least[1] + THIN / 2
  if (last < first) return [shell.rect]
  const wanted = Math.max(first, Math.min(last, front + deep))
  // A wall ends in no window: the nearest place for it.
  const at = Array.from({ length: 41 }, (_, i) => wanted + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.1)
    .map(cm)
    .find((y) => y >= cm(first) && y <= cm(last) && isFree(shell, 0, y) && isFree(shell, 2, y))
  if (at === undefined) return [shell.rect]
  return [
    [w, s, e, mm(at)],
    [w, mm(at), e, n],
  ]
}
