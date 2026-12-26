import example from './example.json' with { type: 'json' }
import type { House } from './house/schema.js'

/** A small house to begin with. */
export const exampleHouse = (): House => structuredClone(example as unknown as House)

/** A copy of a house with other names for its things. */
export function renamed(from: House, names: Record<string, string>): House {
  const house = structuredClone(from)
  const named = (thing: { name?: string }) => {
    if (thing.name) thing.name = names[thing.name] ?? thing.name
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
