import { refuseFilled, type WrittenHouse } from './props.js'
import type { House } from './schema.js'

/** A copy of a house with other names for its things: from a list, or from what gives the new one for each. */
export function renamed(from: WrittenHouse, names: Record<string, string> | ((name: string) => string)): House {
  const nameOf =
    typeof names === 'function' ? names : (name: string) => (Object.hasOwn(names, name) ? names[name]! : name)
  refuseFilled(from)
  const house: House = structuredClone(from)
  const named = (thing: { name?: string }) => {
    if (thing.name) thing.name = nameOf(thing.name)
  }
  named(house)
  for (const zone of house.scene.zones ?? []) named(zone)
  for (const floor of house.floors) {
    named(floor)
    floor.rooms.forEach(named)
  }
  house.objects.forEach(named)
  return house
}
