/**
 * A large building from the rooms it needs: a school of twelve classrooms and a gym. The corridors come first, as streets do, and
 * the rooms go beside them in rows, as houses on plots. No style and no files, the room programs run when the host fills it.
 */
import { checkHouse } from '../../house/check.js'
import { openingRooms } from '../../house/place.js'
import { type Problem, problemsIn } from '../../house/problem.js'
import { shutRooms } from '../../house/route.js'
import type { House } from '../../house/schema.js'
import { CannotPlan } from '../plans/wishes.js'
import { draw } from './draw.js'
import { type Plan, search } from './search.js'
import { briefOf, type Brief, type CorridorWishes } from './wishes.js'

export type { CorridorWishes }
export { BUILDINGS, type BuildingKind, type BuildingName, type RoomKind } from './kinds.js'
export { SHAPES, type Shape } from './skeleton.js'

export interface CorridorGrowth {
  house?: House
  /** In the wishes. With errors there is no building. */
  problems: Problem[]
}

/** So many plans are drawn and walked through before it gives up: each takes about a second. */
const TRIES = 6

/** What a building must not have: a fault, a room nobody gets into from the front door, a room to stay in without a window. */
function trouble(house: House, { building }: Brief, { rooms }: Plan): string | undefined {
  const fault = checkHouse(house)[0]
  if (fault) return fault.message
  const shut = shutRooms(house, 'front-door')[0]
  if (shut) return 'no way into ' + shut.id + ' from the front door'
  const floor = house.floors[0]!
  const lit = new Set(
    floor.walls.flatMap((wall) =>
      wall.openings.flatMap((o) => (o.type === 'window' ? openingRooms(floor, wall, o) : [])),
    ),
  )
  const dark = rooms.find(
    ({ id, kind }) => building.rooms[kind]!.light && !lit.has(floor.rooms.find((r) => r.id === id)),
  )
  if (dark) return dark.id + ' has no window'
}

function remarks({ wishes, building }: Brief, { spare }: Plan): Problem[] {
  if (spare < 2) return []
  const { name } = building.rooms[building.spare]!
  const message = `${spare} ${name.toLowerCase()}s nobody asked for fill what the rows had left: ask for more rooms, or choose another shape`
  return problemsIn(wishes, [{ item: wishes, key: 'rooms', message, kind: 'plan' }], 'warning')
}

export function growCorridors(wishes: CorridorWishes = {}): CorridorGrowth {
  try {
    const brief = briefOf(wishes)
    let why: string | undefined
    for (const plan of search(brief).slice(0, TRIES)) {
      const house = draw(brief, plan)
      why = trouble(house, brief, plan)
      if (!why) return { house, problems: remarks(brief, plan) }
    }
    throw new CannotPlan(
      'rooms',
      `could not draw these rooms with a door and daylight for each (${why}). Try another seed or shape`,
    )
  } catch (error) {
    if (!(error instanceof CannotPlan)) throw error
    return {
      problems: problemsIn(wishes ?? {}, [{ item: wishes ?? {}, key: error.field, message: error.message }], 'error'),
    }
  }
}
