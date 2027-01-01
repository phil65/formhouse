/**
 * What buildings are for. The place says it to a plot, the style makes the front for it, the inside its rooms: one word, only
 * handed down. See docs/levels.md.
 */
import type { P2, Room } from '../house/schema.js'
import { isRecord } from '../house/shapes.js'
import { chance } from './dice.js'
import type { StylePlot } from './style.js'

export interface Use {
  /** What its room at the street is called, and what furnishes that. */
  name: string
  room: Pick<Room, 'from' | 'options'>
  /** Metres along the street and into the house: less has no room for what it needs, and that much looks furnished. */
  least: P2
  usual: P2
  /** The room behind it, where the house is deep enough. */
  back: { id: string } & Pick<Room, 'name' | 'from' | 'options'>
  /** How many of them there are, beside the others, where nobody says a word about that. */
  often: number
}

const behind = (id: string, name: string, serves: string) => ({ id, name, from: 'backroom', options: { serves } })
const STOCK = behind('stockroom', 'Stockroom', 'stock')
const GALLEY = behind('galley', 'Kitchen', 'galley')
const shop = (name: string, goods: string, often: number, back: Use['back'] = STOCK): Use => ({
  name,
  room: { from: 'shop', options: { goods } },
  least: [3, 3],
  usual: [4, 4.5],
  back,
  often,
})
const trade = (name: string, from: string, least: P2, usual: P2, often: number): Use => ({
  name,
  room: { from },
  least,
  usual,
  back: STOCK,
  often,
})

export const USES = {
  cafe: { name: 'Café', room: { from: 'cafe' }, least: [3, 3], usual: [6.5, 7], back: GALLEY, often: 6 },
  tavern: { name: 'Tavern', room: { from: 'tavern' }, least: [5, 6], usual: [7, 8], back: GALLEY, often: 4 },
  bakery: shop('Bakery', 'bread', 4, behind('bakehouse', 'Bakehouse', 'bakehouse')),
  grocery: shop('Grocery', 'groceries', 5),
  bookshop: shop('Bookshop', 'books', 3),
  florist: shop('Florist', 'flowers', 2),
  records: shop('Record shop', 'records', 1),
  hardware: shop('Hardware shop', 'hardware', 2),
  lamps: shop('Lamp shop', 'lamps', 1),
  barber: trade('Barber', 'barber', [2.5, 3], [4.5, 4.5], 3),
  laundry: trade('Laundry', 'laundry', [2.5, 3], [4, 4], 2),
  pharmacy: trade('Pharmacy', 'pharmacy', [2.5, 3], [4, 4], 2),
  tailor: trade('Tailor', 'tailor', [3, 3.5], [5, 5], 2),
  gallery: trade('Gallery', 'gallery', [3.5, 3.5], [3.5, 4], 1),
  workshop: trade('Workshop', 'workshop', [2.5, 2.5], [3.5, 4], 1),
} satisfies Record<string, Use>

export type UseName = keyof typeof USES
export const USE_NAMES = Object.keys(USES) as UseName[]
/** Where one lives: what a plot without any other is. */
export const HOME = 'home'
export type Used = UseName | typeof HOME

/** How often each is there beside the others, `mixed`: as usual, or compiled site-conditioned `UsePriors`. */
export type UsesSaid = 'mixed' | Partial<Record<UseName, number>> | UsePriors

/** Site contexts derived purely from a plot's geometry and surroundings (`StylePlot`). */
export const PLOT_CONTEXTS = ['square', 'water', 'corner', 'main', 'lane', 'edge'] as const
export type PlotContext = (typeof PLOT_CONTEXTS)[number]

/** Relative weights and optional commercial activity rate for one plot context. */
export interface ContextUsePrior {
  /** Probability (0..1) that a plot in this site context has a shop, cafe, or trade instead of only homes. */
  busy?: number
  /** Relative weights over building uses for this context, e.g. `{ cafe: 45, bakery: 25 }`. */
  uses: Partial<Record<UseName, number>>
}

/** Plain serializable spatial-use prior table: save, edit by hand, and assign to `scenery.uses` or pass to `usesAt`. */
export interface UsePriors {
  /** Weights and commercial rates conditioned on plot site context. */
  contexts: Partial<Record<PlotContext, ContextUsePrior>>
  /** Fallback weights used when a plot's context has no entry. */
  fallback?: Partial<Record<UseName, number>>
}

export const isUse = (name: unknown): name is UseName => typeof name === 'string' && Object.hasOwn(USES, name)

function isUseWeightTable(value: unknown): value is Partial<Record<UseName, number>> {
  if (!isRecord(value)) return false
  return Object.entries(value).every(
    ([name, weight]) =>
      isUse(name) && (weight === undefined || (typeof weight === 'number' && Number.isFinite(weight) && weight >= 0)),
  )
}

export function isUsePriors(value: unknown): value is UsePriors {
  if (!isRecord(value) || !isRecord(value.contexts)) return false
  for (const key of Object.keys(value)) {
    if (key !== 'contexts' && key !== 'fallback') return false
  }
  if (value.fallback !== undefined && !isUseWeightTable(value.fallback)) return false
  for (const [ctx, entry] of Object.entries(value.contexts)) {
    if (!(PLOT_CONTEXTS as readonly string[]).includes(ctx)) return false
    if (entry === undefined) continue
    if (!isRecord(entry)) return false
    for (const key of Object.keys(entry)) {
      if (key !== 'busy' && key !== 'uses') return false
    }
    if (
      entry.busy !== undefined &&
      (typeof entry.busy !== 'number' || !Number.isFinite(entry.busy) || entry.busy < 0 || entry.busy > 1)
    )
      return false
    if (!isUseWeightTable(entry.uses)) return false
  }
  return true
}

/** Classify a `StylePlot` into its spatial context without looking at any neighbouring house. */
export function plotContext({ at, edges, central }: StylePlot): PlotContext {
  if (at === 'square') return 'square'
  if (edges.left === 'water' || edges.right === 'water' || edges.back === 'water') return 'water'
  if (edges.left === 'street' || edges.left === 'square' || edges.right === 'street' || edges.right === 'square')
    return 'corner'
  if (central >= 0.6) return 'main'
  if (central >= 0.3) return 'lane'
  return 'edge'
}

/** So many fronts one plot may have for them: a row of narrow houses. */
export const MOST_USES = 3
/** Of a circle: after one, two and three steps of that size one is far from where one began, so neighbours differ. */
const STEP = 0.4142135624
/** What the walls of a house take from its plot. */
const WALLS = 1

/** How likely it is that somebody has a shop there: at the square, at a corner, where many come by. */
function busy({ at, central, edges }: StylePlot): number {
  if (at === 'square') return 0.95
  const isCorner = [edges.left, edges.right].some((edge) => edge === 'street' || edge === 'square')
  return Math.min(0.95, 1.7 * central - 0.65 + (isCorner && central > 0.3 ? 0.25 : 0))
}

function hasPositiveWeights(table: Partial<Record<UseName, number>> | undefined): boolean {
  return isRecord(table) && USE_NAMES.some((name) => typeof table[name] === 'number' && table[name]! > 0)
}

/**
 * What the houses on a plot are for, along the street; empty where people only live. A style takes as many as it has fronts.
 * It goes by the plot alone, so one more house or another one next door changes nothing here. When `said` is a compiled
 * `UsePriors` table, commercial activity and use weights are conditioned on `plotContext(plot)`.
 */
export function usesAt(said: UsesSaid, plot: StylePlot, seed: number): UseName[] {
  const priors = isUsePriors(said) ? said : undefined
  const ctx = priors ? priors.contexts[plotContext(plot)] : undefined
  const active = ctx?.busy !== undefined ? Math.max(0, Math.min(1, ctx.busy)) : busy(plot)
  if (chance(seed, plot.id, 'busy') >= active) return []
  const priorTable = priors
    ? hasPositiveWeights(ctx?.uses)
      ? ctx!.uses
      : hasPositiveWeights(priors.fallback)
        ? priors.fallback
        : undefined
    : undefined
  const often = (name: UseName) => {
    if (priors) return priorTable ? (priorTable[name] ?? 0) : USES[name].often
    return said === 'mixed' ? USES[name].often : ((said as Partial<Record<UseName, number>>)[name] ?? 0)
  }
  const fits = ({ least: [wide, deep] }: Use) => plot.wide >= wide + WALLS && plot.deep >= deep + WALLS
  const all = USE_NAMES.filter((name) => often(name) > 0 && fits(USES[name]))
  const sum = all.reduce((total, name) => total + often(name), 0)
  if (!sum) return []
  // Of its side of the way: the numbers go on there, and each takes the next step around the circle.
  const side = plot.id.replace(/\d+$/, '')
  return Array.from({ length: MOST_USES }, (_, k) => k)
    .filter((k) => !k || chance(seed, plot.id, 'busy', k) < (ctx?.busy !== undefined ? active : plot.central))
    .map((k) => {
      let at = ((chance(seed, side, 'uses') + (plot.number * MOST_USES + k) * STEP) % 1) * sum
      return all.find((name) => (at -= often(name)) < 0) ?? all.at(-1)!
    })
}
