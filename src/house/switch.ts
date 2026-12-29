/** What people do to a house without changing it: lamps and fires on and off, doors open and shut. */
import type { Op } from './edit.js'
import { find } from './find.js'
import { isOpen, jointsOf } from './joints.js'
import { wallPoint } from './plan.js'
import type { House, HouseObject, Opening, P2, Wall } from './schema.js'

/** Burn or shine by day too. */
const ALWAYS = new Set(['fireplace', 'tiledstove', 'candles', 'christmastree', 'wreath', 'reindeer'])
const LAMPS = new Set([...ALWAYS, 'floorlamp', 'pendant', 'streetlamp', 'tv', 'car', 'pickup', 'gardenshed'])

/** The type of a thing, and of what from the catalog is a part of it. */
const typesIn = (o: HouseObject) => [o.type, ...(o.parts ?? []).flatMap((p) => p.piece ?? [])]
const canShine = (o: HouseObject) => typesIn(o).some((type) => LAMPS.has(type)) || Boolean(o.parts?.some((p) => p.glow))
const burns = (o: HouseObject) => typesIn(o).some((type) => ALWAYS.has(type))
const canOpen = (o: Opening) => ['door', 'glassdoor', 'garage'].includes(o.type)

/** Whether a thing has doors, drawers or lids that open; of one from a file only a filled house knows. */
export const canBeOpen = (object: HouseObject): boolean => jointsOf(object).length > 0

/** Whether a thing is on, or open: any of its doors. A lamp with doors is a lamp; undefined when it can't be either. */
export function switched(house: House, id: string): { kind: 'lamp' | 'door'; on: boolean } | undefined {
  const found = find(house, id)
  if (found?.kind === 'object' && canShine(found.item)) {
    return { kind: 'lamp', on: found.item.on ?? (burns(found.item) || house.scene.time !== 'day') }
  }
  if (found?.kind === 'object' && canBeOpen(found.item)) {
    const { item } = found
    // A name that nothing on it has opens nothing.
    return { kind: 'door', on: jointsOf(item).some(({ name }) => isOpen(item, name)) }
  }
  if (found?.kind === 'opening' && canOpen(found.item)) {
    const { open } = found.item
    // Doors between rooms stand ajar: the first tap opens them wide.
    return { kind: 'door', on: open ?? false }
  }
  return undefined
}

/** How far an inner door turns when it is wide open, in radians. */
export const INNER_TURN = 1.5

/** How far a door stands ajar (radians): always the same for the same door. */
function ajar(id: string): number {
  let hash = 7
  for (const c of id) hash = (hash * 31 + c.codePointAt(0)!) % 997
  return ((25 + (hash % 40)) * Math.PI) / 180
}

/** How far a door stands open in the house, from 0 to 1: those between rooms are ajar where it doesn't say. */
export const usuallyOpen = (wall: Wall, { id, type, open }: Opening): number =>
  open === undefined && type === 'door' && !wall.exterior ? ajar(id) / INNER_TURN : Number(open ?? false)

/** Whether a point outside is in front of a door that stands open. */
export function onOpenDoor(house: House, [x, y]: P2): boolean {
  return house.floors.some((floor) =>
    floor.walls.some((wall) =>
      wall.openings.some((o) => {
        if (!o.open || !wall.exterior || o.type === 'garage') return false
        const [a, b] = wallPoint(wall, o.at)
        return Math.hypot(x - a, y - b) < Math.max(o.width, wall.thickness * 2) / 2
      }),
    ),
  )
}

/** The other way round. */
export function switchOps(house: House, id: string): Op[] {
  const now = switched(house, id)
  if (!now) return []
  return [{ op: 'set', id, item: { [now.kind === 'lamp' ? 'on' : 'open']: !now.on } }]
}
