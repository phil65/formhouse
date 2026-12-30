/** A new house from the rooms it needs. No style and no files, the room programs run when the host fills it. */
import { checkHouse } from '../../house/check.js'
import { openingRooms, roomArea } from '../../house/place.js'
import { clearSize } from '../../house/plan.js'
import { type Fault, type Problem, problemsIn } from '../../house/problem.js'
import { findWay, shutRooms } from '../../house/route.js'
import type { House } from '../../house/schema.js'
import { cm } from '../dice.js'
import { kindOf, KINDS } from '../homes/kinds.js'
import { KITCHEN, LIVING, STORE } from '../insides/purpose.js'
import { type Drawn, otherPlan, type Strength, STRENGTHS } from './choices.js'
import { draw } from './draw.js'
import { atSide, type Choice, joins, overlap, search, type Sums, total } from './search.js'
import { briefOf, type Brief, CannotPlan, type PlanWishes } from './wishes.js'

export type { PlanWishes }

export interface PlanGrowth {
  house?: House
  /** In the wishes. With errors there is no plan. */
  problems: Problem[]
}

/** One lives or sleeps there. */
function needsLight(id: string): boolean {
  const kind = kindOf(id)
  return kind !== undefined && KINDS[kind].part !== undefined
}

/** Everything from the front door in one search, then walk all the flights to the top. */
function trouble(house: House, wishes: PlanWishes): string | undefined {
  const fault = checkHouse(house)[0]
  if (fault) return fault.message
  if (
    wishes.shape === 'courtyard' &&
    !house.floors[0]!.walls.some((w) => w.openings.some((o) => o.id === 'court-door'))
  )
    return 'no room for a door from the hall into the court'
  const to = house.floors.at(-1)!.rooms[1]!
  const way = findWay(house, 'front-door', to.id)
  if ('why' in way) return way.why
  const shut = shutRooms(house, 'front-door')[0]
  if (shut) return 'no way into ' + shut.id + ' from the front door'
  for (const floor of house.floors) {
    const lit = new Set(
      floor.walls.flatMap((wall) =>
        wall.openings.flatMap((o) => (o.type === 'window' ? openingRooms(floor, wall, o) : [])),
      ),
    )
    for (const room of floor.rooms) if (needsLight(room.id) && !lit.has(room)) return room.id + ' has no window'
  }
}

function remarks(brief: Brief, { floors, shell }: Choice, house: House): Problem[] {
  const w = brief.wishes
  const faults: Fault[] = []
  const note = (key: keyof PlanWishes, message: string) => faults.push({ item: w, key, message, kind: 'plan' })
  if (w.type === 'corridor' && shell.cut)
    note('type', 'the wing interrupts the corridor. Choose a long rectangle for a continuous aisle')
  if (w.size && (w.shape === 'long' || w.type === 'shotgun') && shell.depth < 1.35 * shell.width)
    note('size', 'the dimensions leave a short row. Give more depth than width for a long plan')
  if (w.size && w.shape === 'compact' && Math.max(...w.size) > 1.5 * Math.min(...w.size))
    note('shape', 'the given size takes priority over compact. Give sides closer in length')
  let total = 0,
    hall = 0
  for (const [j, { order, layout }] of floors.entries()) {
    const floor = house.floors[j]!
    const entry = roomArea(house, floor, floor.rooms[0]!)
    total += entry
    hall += entry
    for (const [i, n] of order.entries()) {
      const room = floor.rooms[i + 1]!
      const actual = roomArea(house, floor, room)
      const [x, y] = clearSize(floor, room)
      const bay = layout.bays[i]!
      total += actual
      const below = floors[j - 1]
      if (
        n.wet &&
        below &&
        !below.order.some((other, k) => other.wet && overlap(bay.box, below.layout.rooms[k]!) > 0.2)
      )
        note('rooms', `${n.id} has no wet room directly below. Try another seed to shorten the pipe run`)
      if (w.sizes?.[n.id] !== undefined && (actual < n.low - 0.005 || actual > n.high + 0.005))
        note(
          'sizes',
          `${n.id} has ${cm(actual)} m² between its walls, wanted ${cm(n.low)} to ${cm(n.high)} m². Give it more space or loosen the range`,
        )
      else if (actual < n.low - 0.05 && n.purpose !== STORE)
        note('rooms', `${n.id} has only ${cm(actual)} m², below the usual ${n.low}. Try more area or fewer rooms`)
      if (Math.max(x, y) > 2 * Math.min(x, y) + 0.01)
        note('shape', `${n.id} is long at ${cm(x)} by ${cm(y)} m. Try other proportions or another seed`)
      if (n.purpose === KITCHEN && brief.kitchen !== undefined && !atSide(bay, shell, brief.kitchen))
        note(
          'kitchen',
          `no place for the kitchen at the ${w.kitchen} with a window and a way to it in this plan. Try another seed or type`,
        )
      if (n.purpose === LIVING)
        for (const key of ['garden', 'sun'] as const)
          if (w[key] && !bay.faces.includes(brief[key]))
            note(key, `the living room has no wall facing ${w[key]} here. Try another seed or street side`)
    }
  }
  if (w.area && Math.abs(total - w.area) > w.area * 0.05)
    note('area', `${cm(total)} m² remain between the walls instead of ${w.area}. Try another shape or seed`)
  if (hall >= 0.12 * total)
    note(
      'type',
      `hall and landings take ${cm((hall / total) * 100)}% including stairs. Try more area or a different type`,
    )
  const nextTo = (a: string, b: string, wide = true) =>
    floors.some(({ layout, order }) => {
      const i = order.findIndex((n) => n.id === a),
        j = order.findIndex((n) => n.id === b)
      return i >= 0 && j >= 0 && (wide ? layout.links : layout.borders).some((s) => joins(s, i, j))
    })
  const storeyOf = (id: string) => floors.findIndex(({ order }) => order.some((n) => n.id === id))
  for (const key of ['near', 'away'] as const)
    for (const [a, b] of w[key] ?? []) {
      if (key === 'near' && storeyOf(a) !== storeyOf(b))
        note(
          key,
          `${a} and ${b} are on two storeys, and another seed won't change that. Living room, kitchen and dining room are always downstairs. Leave the pair out, give more area or plan one storey`,
        )
      else if (nextTo(a, b, key === 'near') !== (key === 'near'))
        note(
          key,
          `${a} and ${b} ${key === 'near' ? 'have no common wall wide enough for a door' : 'share a wall'} in this division. Try another seed or type`,
        )
    }
  if (floors[0]!.order.some((n) => n.id === 'dining') && !nextTo('dining', 'kitchen'))
    note('rooms', 'dining and kitchen have no common doorway here. Try another seed')
  return problemsIn(w, faults, 'warning')
}

/** The first of the plans of a search that passes as a house. */
function bestOf<Plan extends Choice>(brief: Brief, plans: Plan[]): { plan: Plan; house: House } {
  const { wishes } = brief
  let why: string | undefined
  for (const plan of plans) {
    const house = draw(brief, plan)
    why = trouble(house, wishes)
    if (!why) return { plan, house }
  }
  const rooms = brief.levels.map((list) => list.map((n) => n.id).join(', ')).join(' / ')
  throw new CannotPlan(
    wishes.size ? 'size' : 'rooms',
    `could not fit ${rooms} with daylight and doors clear of the stairs${why ? ' (' + why + ')' : ''}. Try more space, fewer rooms or another shape`,
  )
}

function refused(wishes: PlanWishes, error: unknown): Problem[] {
  if (!(error instanceof CannotPlan)) throw error
  return problemsIn(wishes ?? {}, [{ item: wishes ?? {}, key: error.field, message: error.message }], 'error')
}

export function growPlan(wishes: PlanWishes = {}): PlanGrowth {
  try {
    const brief = briefOf(wishes)
    const { plan, house } = bestOf(brief, search(brief))
    return { house, problems: remarks(brief, plan, house) }
  } catch (error) {
    return { problems: refused(wishes, error) }
  }
}

export interface PlanChoice {
  house: House
  /** In the wishes, as `growPlan` has them: what this plan leaves open. */
  problems: Problem[]
  /** What the search for it went by: all costs as they are, or light or ways counting three times. */
  best: 'overall' | Strength
  /** All points of cost as the search added them up, less is better. Not rounded: plans are compared by it. */
  cost: number
  /** The same points by what they are about: what this plan gives up for what, beside the others. */
  sums: Sums
}

export interface PlanChoices {
  /** The house of `growPlan` first, then one that looks different and has really lower costs for light, and one for ways. Often fewer. */
  plans: PlanChoice[]
  /** With errors in the wishes there is no plan. */
  problems: Problem[]
}

/**
 * Up to three plans from the same wishes, to choose from by looking. Only those that differ, so it is mostly one: a trial for
 * `scripts/plans.ts --three`, in no entry of the package. `docs/reading.md` says what it showed and what has to come first.
 */
export function growPlans(wishes: PlanWishes = {}): PlanChoices {
  try {
    const brief = briefOf(wishes)
    const told = ({ plan, house }: Drawn, best: PlanChoice['best']): PlanChoice => {
      const { cost, sums } = plan
      return { house, problems: remarks(brief, plan, house), best, cost, sums }
    }
    const passes = (plan: Choice) => {
      const house = draw(brief, plan)
      return trouble(house, wishes) ? undefined : house
    }
    const first = bestOf(brief, search(brief, total))
    const chosen = [first.plan]
    const plans = [told(first, 'overall')]
    for (const at of STRENGTHS) {
      const other = otherPlan(brief, at, chosen, passes)
      if (!other) continue
      chosen.push(other.plan)
      plans.push(told(other, at))
    }
    return { plans, problems: [] }
  } catch (error) {
    return { plans: [], problems: refused(wishes, error) }
  }
}
