/** What all things of the house on a plot are rolled by, and how they look: outside and inside. */
import { wrongInLook } from '../house/files.js'
import { lookIn } from '../house/look.js'
import type { Fault } from '../house/problem.js'
import type { Look } from '../house/schema.js'
import type { Text } from '../props/fill.js'
import type { PlotChange, Scenery } from './schema.js'

export const seedAt = (seed: number, id: string, change: Pick<PlotChange, 'seed'> | undefined): string =>
  `${change?.seed === undefined ? seed : `own ${change.seed}`}|${id}`

/** The plot of a house by itself, which is told about without one. No way and no square has a plot of this name. */
export const ALONE = 'house-1'
/** What is wrong with a change to a house, as its file says it: `what` begins with the id of the thing, or is a sentence. */
export function inChanges(plot: string, what: string): string {
  const isThing = what.startsWith('"')
  if (plot === ALONE) return `changes${isThing ? '' : ':'} ${what}`
  return `changes "${plot}"${isThing ? ',' : ':'} ${what}`
}

/** The look a scenery or a change names, as far as it is right; `found`: gets what is wrong with it. */
export async function looksAt(
  item: Pick<Scenery, 'look'>,
  textOf: (name: string) => Promise<Text>,
  where = '',
  found: Fault[] = [],
): Promise<Look[]> {
  const { look } = item
  if (look === undefined) return []
  if (typeof look !== 'string') return [look]
  const file = await textOf(look)
  for (const message of wrongInLook(look, file)) found.push({ message: `${where}look: ${message}`, item, key: 'look' })
  return file.text === undefined ? [] : [lookIn(file.text).look]
}
