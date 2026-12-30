/** What somebody wants of the rooms of a house: how much room each storey needs for it, and what came of it. */
import { bounds, pointInPolygon } from '../../house/plan.js'
import type { Floor, House, Room } from '../../house/schema.js'
import { SLEEPING } from '../homes/kinds.js'
import type { Wishes } from '../schema.js'
import { isBusiness } from './business.js'
import type { Edge } from './shell.js'

/** As one sees the house from the street. */
export const SIDES: Record<NonNullable<Wishes['kitchen']>, Edge> = { left: 0, front: 1, right: 2, back: 3 }

export { SLEEPING }
/** So far from the middle of a storey a room lies at one of its sides. */
export const ASIDE = 0.2
/** What is there without anybody saying so. */
const ALWAYS: readonly string[] = ['living', 'kitchen']

const kindOf = ({ id, from }: Room, kinds: readonly string[]): string | undefined => {
  const name = id.replace(/-\d+$/, '')
  return kinds.includes(name) ? name : from
}
const isClosed = (room: Room) => !room.open && room.outline.length > 2

/** Whether a room lies at a side of its storey: at an outer wall there, and in that half. */
export function liesAt({ rooms }: Floor, room: Room, side: Edge): boolean {
  const all = rooms.filter(isClosed)
  const whole = bounds(all.flatMap(({ outline }) => outline))
  const middle = ([w, s, e, n]: readonly number[]) => (side % 2 ? s! + n! : w! + e!) / 2
  const out = side < 2 ? -1 : 1
  if ((middle(bounds(room.outline)) - middle(whole)) * out <= ASIDE) return false
  return room.outline.some((p, i) => {
    const q = room.outline[(i + 1) % room.outline.length]!
    const [along, off] = side % 2 ? ([0, 1] as const) : ([1, 0] as const)
    if (Math.abs(p[off] - q[off]) > 0.02 || Math.abs(p[along] - q[along]) < 1) return false
    const beyond = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as [number, number]
    beyond[off] += out * 0.3
    return !all.some(({ outline }) => pointInPolygon(beyond, outline))
  })
}

const some = (count: number, one: string) => `${count || 'no'} ${one}${count === 1 ? '' : 's'}`

/**
 * What of the wishes hasn't come true, by its field: what was wished, what there is, and why. `isOwn`: the inside was there
 * before; `larger`: what else makes this house larger.
 */
export function unmet(
  house: House,
  wishes: Wishes,
  isOwn: boolean,
  larger = '',
): { key: keyof Wishes; message: string }[] {
  const { bedrooms, baths, rooms = [], kitchen } = wishes
  const kinds = [...ALWAYS, ...SLEEPING, 'bath', 'dining', 'study', 'sitting', 'storeroom']
  const all = house.floors.flatMap((floor) =>
    floor.rooms
      .filter((room) => isClosed(room) && !isBusiness(room))
      .flatMap((room) => {
        const kind = kindOf(room, kinds)
        return kind === undefined || !kinds.includes(kind) ? [] : [{ floor, room, kind }]
      }),
  )
  const storeys = new Set(all.map(({ floor }) => floor)).size
  const list = all.map(({ room }) => room.id).join(', ')
  const why = isOwn
    ? 'the inside of the house was there already and stays as it is'
    : `it has room for ${some(all.length, 'room')} on ${some(storeys, 'storey')}${list && `: ${list}`}. More may come with ${larger}another seed or other options of the style`
  const found: { key: keyof Wishes; message: string }[] = []
  const count = (key: 'bedrooms' | 'baths', of: readonly string[], one: string, wished: number | undefined) => {
    const there = all.filter(({ kind }) => of.includes(kind)).length
    if (wished === undefined || there === wished) return
    found.push({ key, message: `${some(wished, one)} wished, but the house has ${there || 'none'}: ${why}` })
  }
  count('bedrooms', SLEEPING, 'bedroom', bedrooms)
  count('baths', ['bath'], 'bath', baths)
  const missing = rooms.filter((id) => !all.some(({ kind }) => kind === id))
  if (missing.length)
    found.push({ key: 'rooms', message: `${missing.join(', ')} wished, but the house has none: ${why}` })
  if (kitchen === undefined) return found
  const own = all.filter(({ kind }) => kind === 'kitchen')
  if (own.some(({ floor, room }) => liesAt(floor, room, SIDES[kitchen]))) return found
  const [first] = own
  const lies = Object.entries(SIDES).flatMap(([name, side]) =>
    first && liesAt(first.floor, first.room, side) ? [name] : [],
  )
  const there = !first ? 'the house has none' : lies.length ? `it lies ${lies.join(' and ')}` : 'it lies in the middle'
  const because = isOwn || !first ? why : 'around the stairs and the front door there was no place for one on that side'
  found.push({ key: 'kitchen', message: `a kitchen ${kitchen} wished, but ${there}: ${because}` })
  return found
}
