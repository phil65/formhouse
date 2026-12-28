/** The place without its houses and trees: ways, plots, and which of these get a house. */
import type { P2 } from '../house/schema.js'
import { FACHWERK } from './fachwerk/index.js'
import { type Heights, hillsOf } from './ground.js'
import { paving, plotsOf } from './plots.js'
import { type Plot, type Setting, USUAL, type Way } from './schema.js'
import type { Style } from './style.js'
import { waysOf } from './ways.js'

export const STYLES: Record<Setting['style'], Style> = { fachwerk: FACHWERK }

export interface Layout {
  seed: number
  size: number
  style: Style
  hills: Heights
  square: P2[]
  ways: Way[]
  /** In the order in which they get their houses. */
  plots: Plot[]
  /** Those with a house. */
  used: Plot[]
  /** The one that gets the next house. */
  next: Plot | undefined
}

/** Of a setting whose fields are all right. */
export function layoutOf({
  seed = USUAL.seed,
  style: name,
  ground = {},
  village,
  plots: wishes = {},
}: Setting): Layout {
  const { size = USUAL.size, hills: high = USUAL.hills } = ground
  const style = STYLES[name]
  const hills = hillsOf(seed, size, high)
  const ways = waysOf(seed, size, village.ways ?? USUAL.ways)
  const plots = plotsOf(seed, size, ways, hills, style)
  const open = plots.filter(({ id }) => wishes[id] !== 'empty')
  const [used, next] = [open.slice(0, village.houses), open[village.houses]]
  return { seed, size, style, hills, square: paving(seed), ways, plots, used, next }
}
