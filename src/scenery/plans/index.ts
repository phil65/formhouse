/** A new house from the rooms it needs. No style and no files, the room programs run when the host fills it. */
import { checkHouse } from '../../house/check.js'
import { openingRooms } from '../../house/place.js'
import { type Problem, problemsIn } from '../../house/problem.js'
import { shutRooms } from '../../house/route.js'
import type { House } from '../../house/schema.js'
import { draw } from './draw.js'
import { remarks } from './remarks.js'
import { search } from './search.js'
import { briefOf, CannotPlan, needsLight, type PlanWishes } from './wishes.js'

export type { PlanWishes }
export { remarks }
export {
  checkLayout,
  drawPlan,
  type PlanAssignment,
  type PlanDoor,
  type PlanFloor,
  type PlanLayout,
  planLayout,
  type PlanOptions,
  type PlanRoom,
  planRooms,
  type PlanScore,
  type PlanSpace,
  scorePlan,
} from './steps.js'

export interface PlanGrowth {
  house?: House
  /** In the wishes. With errors there is no plan. */
  problems: Problem[]
}

/** Cheap layout checks first, then building checks and one walkability search from the front door. */
function trouble(house: House, wishes: PlanWishes): string | undefined {
  if (
    wishes.shape === 'courtyard' &&
    !house.floors[0]!.walls.some((w) => w.openings.some((o) => o.id === 'court-door'))
  )
    return 'no room for a door from the hall into the court'
  for (const floor of house.floors) {
    const lit = new Set(
      floor.walls.flatMap((wall) =>
        wall.openings.flatMap((o) => (o.type === 'window' ? openingRooms(floor, wall, o) : [])),
      ),
    )
    for (const room of floor.rooms) if (needsLight(room.id) && !lit.has(room)) return room.id + ' has no window'
  }
  const fault = checkHouse(house)[0]
  if (fault) return fault.message
  const shut = shutRooms(house, 'front-door')[0]
  if (shut) return 'no way into ' + shut.id + ' from the front door'
}

export function growPlan(wishes: PlanWishes = {}): PlanGrowth {
  try {
    const brief = briefOf(wishes)
    let why: string | undefined
    for (const plan of search(brief)) {
      const house = draw(brief, plan)
      why = trouble(house, wishes)
      if (!why) return { house, problems: remarks(brief, plan, house) }
    }
    const rooms = brief.levels.map((list) => list.map((n) => n.id).join(', ')).join(' / ')
    throw new CannotPlan(
      wishes.size ? 'size' : 'rooms',
      `could not fit ${rooms} with daylight and doors clear of the stairs${why ? ' (' + why + ')' : ''}. Try more space, fewer rooms or another shape`,
    )
  } catch (error) {
    if (!(error instanceof CannotPlan)) throw error
    return {
      problems: problemsIn(wishes ?? {}, [{ item: wishes ?? {}, key: error.field, message: error.message }], 'error'),
    }
  }
}
