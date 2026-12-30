/** Why no building takes the rooms that are wished, and what would: only shapes that are built when somebody asks for them. */
import { CannotPlan } from '../plans/wishes.js'
import { fitting, hallsOf, isFull, LONGEST, type Offer, type Plan } from './offers.js'
import { endsOf, SHAPE_NAMES, type Shape } from './skeleton.js'
import type { Brief } from './wishes.js'

const a = (shape: Shape) => (shape === 'L' ? 'an L' : `a ${shape}`)
const or = (shapes: Shape[]) => shapes.map(a).join(' or ')

/** The plan of each shape that comes nearest to the room there is. */
function nearest(shapes: Shape[], plans: Plan[], [wide, deep]: [number, number]): string[] {
  const over = ({ size: [w, d] }: Plan) => Math.max(0, w - wide) + Math.max(0, d - deep)
  return shapes.flatMap((shape) => {
    const own = plans.filter(({ frame }) => frame.shape === shape)
    if (!own.length) return []
    const best = own.reduce((best, plan) => (over(plan) < over(best) ? plan : best))
    return [`${best.size[0]} by ${best.size[1]} m as ${a(shape)}`]
  })
}

export function refusal(brief: Brief, offers: Offer[]): CannotPlan {
  const { size, shape } = brief.wishes
  const tried = offers.map((offer) => offer.shape)
  const found = offers.flatMap(({ plans }) => plans)
  const other = () => SHAPE_NAMES.find((one) => !tried.includes(one) && fitting(one, brief).length > 0)
  const choose = (then: string, one = other()) => (one ? `choose shape: "${one}", ${then}` : '')
  const halls = hallsOf(brief)
  const ends = Math.max(...tried.map(endsOf))
  if (halls > ends) {
    const more = other()
    const has = shape ? `${a(shape)} has ${ends}` : `no shape has more than ${ends}`
    return new CannotPlan(
      'rooms',
      `${halls} halls each need the end of a corridor, and ${has}: ask for ${ends} at most${more ? `, or choose shape: "${more}"` : ''}`,
    )
  }
  const full = found.filter(isFull)
  if (found.length && !full.length) {
    const empty = 'most of its rows would be storerooms'
    if (shape)
      return new CannotPlan(
        'shape',
        `too few rooms for ${a(shape)}, ${empty}: ask for more rooms${other() ? ', or leave out shape' : ''}`,
      )
    const left = tried.filter((one) => found.some(({ frame }) => frame.shape === one))
    return new CannotPlan(
      'rooms',
      `${halls} halls need ${or(left)}, and there are too few rooms for one, ${empty}: ask for more rooms, or for fewer halls`,
    )
  }
  const near = full.filter((plan) => Math.max(...plan.size) <= LONGEST)
  if (!size || !near.length) {
    const limit = `no side may be longer than ${LONGEST} m`
    if (!shape) return new CannotPlan('rooms', `too many rooms for one storey, ${limit}: ask for fewer`)
    const long = Math.min(...full.map((plan) => Math.max(...plan.size)))
    const needs = full.length ? `it would be ${long} m long and ${limit}` : limit
    return new CannotPlan('rooms', `too many rooms for ${a(shape)}, ${needs}: ${choose('or ')}ask for fewer`)
  }
  return new CannotPlan(
    'size',
    `these rooms need ${nearest(tried, near, size).join(', or ')}, and size is ${size[0]} by ${size[1]}: ${choose('')}give more room, or ask for fewer rooms`,
  )
}
