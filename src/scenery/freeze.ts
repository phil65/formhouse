/** Houses of a place that stay as they are. */
import type { Grown, Scenery } from './schema.js'

/**
 * The scenery with houses that have grown from it in the place of what made them, all or those on some plots (`ids`):
 * changes by hand and pieces are in them, and no other style, look or seed changes them any more. The same place grows from
 * it. A plain house that stands in for one that couldn't be made is none to keep. Ways, hills and trees still
 * follow from the file.
 */
export function freezeScenery(scenery: Scenery, { houses }: Grown, ids?: readonly string[]): Scenery {
  const kept = houses.filter(({ id, plain }) => !plain && (!ids || ids.includes(id)))
  if (!kept.length) return scenery
  const made = kept.map(({ id, house, inPlot }) => {
    return [id, { house: structuredClone(house), ...(inPlot && { inPlot }) }] as const
  })
  return { ...scenery, changes: { ...scenery.changes, ...Object.fromEntries(made) } }
}
