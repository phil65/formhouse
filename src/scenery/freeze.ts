/** Houses of a place that stay as they are. */
import { entries } from '../house/find.js'
import { isFurnished } from '../house/rooms.js'
import { atOnce } from '../steps.js'
import { lastOf, styleOnSite, toldOf } from './districts.js'
import { seedAt } from './household.js'
import { isWithin } from './insides/changes.js'
import { hasInside, withInside } from './insides/index.js'
import type { Grown, Scenery } from './schema.js'

/**
 * The scenery with houses that have grown from it in the place of what made them, all or those on some plots (`ids`):
 * changes by hand and pieces are in them, and no other style, look or seed changes what they are. The same place grows from
 * it. Of houses with their insides (`growInsides`) those are kept, too; of one without, the inside still follows from the file.
 * A plain house that stands in for one that couldn't be made is none to keep. Ways, hills and trees still
 * follow from the file.
 */
export function freezeScenery(scenery: Scenery, grown: Grown, ids?: readonly string[]): Scenery {
  const kept = grown.houses.filter(({ id, plain }) => !plain && (!ids || ids.includes(id)))
  if (!kept.length) return scenery
  const made = kept.map(({ id, house, inPlot }) => {
    const change = scenery.changes?.[id]
    const { changes = {} } = typeof change === 'object' ? change : {}
    // A frozen house stands by itself: nothing of its way and its block counts for it any more.
    const plot = grown.plots.find((one) => one.id === id)
    const told = plot ? toldOf(scenery, plot) : []
    const [wishes, garden, seed] = [lastOf(told, 'wishes'), lastOf(told, 'garden'), lastOf(told, 'seed')]
    const hasIts = hasInside(house)
    const all = Object.entries(changes)
    // Those for an inside that isn't there yet stay, too.
    const known = new Set(entries(house).map((one) => one.id))
    const isOpen = hasIts && !house.floors.some(({ rooms }) => rooms.some(isFurnished))
    const others = isOpen ? [] : all.filter(([one]) => !known.has(one))
    const whole = others.length ? atOnce(withInside(house, seedAt(grown.seed, id, { seed }), wishes)) : house
    const later = others.filter(([one]) => isWithin(whole, one, changes))
    return [
      id,
      {
        house: structuredClone(house),
        ...(inPlot && { inPlot }),
        // Its inside will be made of these.
        ...(wishes && !hasIts && { wishes }),
        ...(seed !== undefined && !hasIts && { seed }),
        ...(garden && { garden }),
        ...(later.length && { changes: Object.fromEntries(later) }),
      },
    ] as const
  })
  // Where the site of a village or a city is goes by the building, which a finished house doesn't name.
  const mark = grown.plots.find(({ site, id }) => site && kept.some((one) => one.id === id))
  const { landmark } = scenery
  return {
    ...scenery,
    ...(mark &&
      landmark !== undefined &&
      !scenery.layout && { landmark: styleOnSite(landmark, scenery.changes?.[mark.id]) }),
    changes: { ...scenery.changes, ...Object.fromEntries(made) },
  }
}
