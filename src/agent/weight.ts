/** Says when a house gets heavy to draw, before the person's view stutters. */
import type { House } from '../house/schema.js'
import type { Weight, Weights } from './tools.js'

/**
 * The example house, all furnished, takes 344 calls and 199,000 triangles, its heaviest thing 13 and 12,000. A single thing
 * may be as heavy as such a house; a stand with a thousand rounded seats is.
 */
const HEAVY_THING: Weight = { meshes: 150, triangles: 200_000 }
/** A whole city takes some 100 calls and 600,000 triangles and turns smoothly. A thousand chairs, 2000 and 1,300,000, are too much. */
const HEAVY_HOUSE: Weight = { meshes: 1500, triangles: 1_000_000 }
/** Told again when it has got so much heavier. */
const MORE = 1.5

/** How heavy something is: over 1 is too much. */
const share = (weight: Weight, limit: Weight) =>
  Math.max(weight.meshes / limit.meshes, weight.triangles / limit.triangles)
const many = (value: number) => Math.round(value).toLocaleString('en')
const text = ({ meshes, triangles }: Weight) => `${many(meshes)} meshes, ${many(triangles)} triangles`

/** Things of the catalog count together: of a thousand chairs none is heavy. */
function heaviest(house: House, { things }: Weights): string {
  const kinds = new Map<string, { count: number; weight: Weight }>()
  for (const { id, type } of house.objects) {
    const own = things.get(id)
    if (!own) continue
    const name = type === 'custom' ? id : type
    const { count, weight } = kinds.get(name) ?? { count: 0, weight: { meshes: 0, triangles: 0 } }
    const sum = { meshes: weight.meshes + own.meshes, triangles: weight.triangles + own.triangles }
    kinds.set(name, { count: count + 1, weight: sum })
  }
  return [...kinds]
    .toSorted(([, a], [, b]) => share(b.weight, HEAVY_HOUSE) - share(a.weight, HEAVY_HOUSE))
    .slice(0, 3)
    .map(([name, { count, weight }]) => `${count > 1 ? `${many(count)} x ` : ''}${name} (${text(weight)})`)
    .join(', ')
}

/** Remembers what it has said: the same is not told after every change. */
export function weigher(): (house: House, weights: Weights, ids: string[]) => string | undefined {
  const told = new Map<string, number>()
  /** Whether that is news: it wasn't too heavy before, or by far not as heavy. */
  const isNews = (id: string, now: number) => {
    const before = told.get(id)
    if (now <= 1) told.delete(id)
    return now > 1 && (before === undefined || now > before * MORE)
  }
  return (house, weights, ids) => {
    const heavy = ids.flatMap((id) => {
      const weight = weights.things.get(id)
      const now = weight ? share(weight, HEAVY_THING) : 0
      return weight && isNews(id, now) ? [{ id, weight, now }] : []
    })
    if (heavy.length) {
      for (const { id, now } of heavy) told.set(id, now)
      const most = heavy.toSorted((a, b) => b.now - a.now).slice(0, 3)
      const calls = most.some(({ weight }) => weight.meshes > HEAVY_THING.meshes)
      const instead = calls
        ? 'each finished `piece` and each surface in it is drawn by itself; use plain parts of few surfaces, or a pattern for what repeats'
        : 'use a pattern for what repeats, and fewer round, smooth or bent parts'
      return `Heavy to draw: ${most.map(({ id, weight }) => `${id} (${text(weight)})`).join(', ')}: ${instead}.`
    }
    const now = share(weights.house, HEAVY_HOUSE)
    if (!isNews('house', now)) return undefined
    told.set('house', now)
    return `The house is heavy to draw (${text(weights.house)}), most of it ${heaviest(house, weights)}: one custom thing of plain parts in one surface, or a pattern, instead of many things.`
  }
}
