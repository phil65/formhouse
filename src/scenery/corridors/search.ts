/** All the buildings that take what is wished, in the order of the seed: the smallest of a shape first, larger ones where those don't fit. */
import { chance } from '../dice.js'
import { fitting, goes, type Offer, offerOf, type Plan } from './offers.js'
import { refusal } from './refusal.js'
import type { Shape } from './skeleton.js'
import type { Brief } from './wishes.js'

/** Without a wish for one: a bar with a wing where there are rooms enough for that. */
const TIERS: Shape[][] = [['L', 'T'], ['bar'], ['U', 'comb']]

const inOrder = (plans: Plan[], seed: number): Plan[] =>
  plans
    .map((plan, i) => ({ plan, at: chance(seed, 'plan', i) }))
    .sort((a, b) => a.at - b.at)
    .map(({ plan }) => plan)

/**
 * The buildings to try. The smallest of each shape come first: a bar that fits is better than an L with more bays than
 * the rooms need. What can't be is refused with what would go.
 */
export function search(brief: Brief): Plan[] {
  const { shape } = brief.wishes
  const tried: Offer[][] = []
  for (const tier of shape ? [[shape]] : TIERS) {
    const offers = tier.map((one) => offerOf(one, brief))
    tried.push(offers)
    const good = offers.flatMap(({ plans }) => plans.filter(goes(brief)))
    if (good.length) return inOrder(good, brief.seed)
  }
  for (const offers of tried) {
    const good = offers.flatMap(({ shape, pairs }) => fitting(shape, brief, pairs))
    if (good.length) return inOrder(good, brief.seed)
  }
  throw refusal(brief, tried.flat())
}
