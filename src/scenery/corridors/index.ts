/**
 * A large building from the rooms it needs: a school of twelve classrooms and a gym. The corridors come first, as streets do, and
 * the rooms go beside them in rows, as houses on plots. No style and no files, the room programs run when the host fills it.
 */
import { checkHouse } from '../../house/check.js'
import { openingRooms } from '../../house/place.js'
import { type Problem, problemsIn } from '../../house/problem.js'
import type { House } from '../../house/schema.js'
import { CannotPlan } from '../plans/wishes.js'
import { behindNoDoor } from './doors.js'
import { draw } from './draw.js'
import type { Plan } from './offers.js'
import { search } from './search.js'
import { briefOf, type Brief, type CorridorWishes } from './wishes.js'

export type { CorridorWishes }

export interface CorridorGrowth {
  house?: House
  /** In the wishes. With errors there is no building. */
  problems: Problem[]
}

/** So many plans are drawn and checked before it gives up. So far the first one has always been good. */
const TRIES = 6

/** What a building must not have: a fault, a room no door leads to from the front door, a room to stay in without a window. */
function trouble(house: House, { building }: Brief, { rooms }: Plan): string | undefined {
  const fault = checkHouse(house)[0]
  if (fault) return fault.message
  const floor = house.floors[0]!
  const shut = behindNoDoor(floor, 'front-door')[0]
  if (shut) return 'no way into ' + shut.id + ' from the front door'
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

/** Storerooms beside the toilets where a wing leaves are usual: only those beyond them are said. */
function remarks({ wishes, building }: Brief, { unasked }: Plan): Problem[] {
  if (unasked < 2) return []
  const { name } = building.rooms[building.spare]!
  const message = `${unasked} ${name.toLowerCase()}s nobody asked for fill what the rows had left: ask for more rooms, or choose another shape`
  return problemsIn(wishes, [{ item: wishes, key: 'rooms', message, kind: 'plan' }], 'warning')
}

/**
 * A trial: one storey of a school, only in `formhouse/scenery`. The wishes will change when a second storey and a second kind
 * of building come.
 */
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
