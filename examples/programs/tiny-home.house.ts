import type { Dice, OptionsOf } from 'formhouse/home'

export const meta = {
  about: 'A small home that grows with the family: more bedrooms, more room, a study',
  roles: ['house'],
  tags: ['contemporary', 'wood'],
} as const

export const options = {
  bedrooms: { type: 'integer', minimum: 1, maximum: 4, default: 2, description: 'Rooms to sleep in' },
  area: { type: 'integer', minimum: 60, maximum: 140, multipleOf: 5, default: 80, description: 'm² to live on' },
  study: { type: 'boolean', default: false, description: 'A room to work in, in the east' },
  walls: { type: 'string', format: 'color', default: '#e9e2d3', description: 'Outside' },
} as const

export default function tinyHome({ bedrooms, area, study, walls }: OptionsOf<typeof options>, dice: Dice) {
  // Never less than its rooms need
  const least = 40 + bedrooms * 12
  growPlan({ people: bedrooms + 1, area: Math.max(area, least), storeys: 1, seed: dice.whole('plan', 1, 999) })
  if (study) addStudy()
  set(
    house.walls.filter((wall) => wall.exterior),
    { surface: `plaster:${walls}` },
  )
  // A tree on either side of the way to the door, where nothing else is
  const door = house.openings.find((one) => one.type === 'door' && one.rooms.includes('outside'))!
  for (const side of [-2.4, 2.4]) {
    const at = [door.x + side, door.south - 3]
    if (!check('tree', { at }).length) add('tree', { at })
  }
}

/** At the first room that has a place for it on its outer side: what can't be done throws, and says why. */
function addStudy() {
  for (const room of house.rooms.toSorted((a, b) => b.area - a.area))
    for (const side of ['east', 'west', 'north'] as const)
      try {
        return addRoom({ beside: room.id, side, size: [3.4, 3.4], name: 'Study', from: 'study' })
      } catch {}
}
