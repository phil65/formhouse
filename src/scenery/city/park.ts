/** A path from pavement to pavement and, when asked for, one plot clear of the bend. */
import type { P2 } from '../../house/schema.js'
import { aheadOf, corners, farFrom, meet, onPlan } from '../box.js'
import { chance, mm } from '../dice.js'
import type { Lie, RoomOf } from '../layout.js'
import { idIn } from '../layouts/sites.js'
import { isOnLand } from '../plots.js'
import type { Block, Box, City, Plot, Scenery, Way } from '../schema.js'
import { ROOM } from '../style.js'
import { SHIPPED } from '../styles/index.js'

export const PATH = 2.2
const PIECES = 14

export function parkPath({ id, at, half, walk }: Block, seed: number): P2[] {
  const [w, d] = [half[0] - walk, half[1] - walk]
  const side = chance(seed, id!, 'path') < 0.5 ? 1 : -1
  const aside = (t: number) => side * d * 0.55 * Math.round(1e6 * Math.sin(Math.PI * t)) * 1e-6
  return Array.from({ length: PIECES + 1 }, (_, i): P2 => {
    const t = (i / PIECES) * 2 - 1
    return [mm(at[0] + t * w), mm(at[1] + aside(t))]
  })
}

/** More depth than this no landmark needs. */
const DEEP = 15
/** Metres along the street from the middle of a plot: beside a bend of the path there is more room. */
const SLIDES = [0, 3, -3, 6, -6, 9, -9]

/**
 * A park still has its unused plots. One that is large enough for the landmark and clear of the path keeps its size, height and position,
 * so that the ground stays as it was. Else a site of the size this building needs is laid out from the front of one of them.
 * `plots`: all there are then, with it.
 */
export function parkSite(
  city: City,
  plots: Plot[],
  ways: Way[],
  seed: number,
  { landmark, changes }: Pick<Scenery, 'landmark' | 'changes'>,
  roomOf: RoomOf,
  size: number,
  lie: Lie,
): { mark: Plot; plots: Plot[] } | undefined {
  if (landmark === undefined) return undefined
  const id = idIn(ways, 'green')
  const change = changes?.[id]
  const style = typeof change === 'object' && change.from !== undefined ? change.from : landmark
  const room = roomOf(style) ?? SHIPPED[style]?.room ?? ROOM
  const [wide, deep] = [room.wide[0] / 2, Math.min(DEEP, room.deep) / 2]
  const isLarge = ({ half: [w, d] }: Box) => w >= wide && d >= deep
  const markOf = ({ way, height, ...plot }: Plot, half: P2, aside = 0): Plot => {
    const at = onPlan(plot, [aside, half[1] - plot.half[1]]).map(mm) as P2
    return { id, site: 'green', at, rotation: plot.rotation, half, way, height }
  }
  const parks = city.blocks.flatMap((block) => {
    if (block.is !== 'park') return []
    const line = parkPath(block, seed)
    const inner: Box = { ...block, rotation: 0, half: [block.half[0] - block.walk, block.half[1] - block.walk] }
    const free = (box: Box) => {
      const [w, d] = box.half
      const gap = PATH / 2 + 0.5
      return line.slice(1).every(([x, y], i) => {
        const a = line[i]!
        const hit = aheadOf({ ...box, half: [w + gap, d + gap] }, a, [x - a[0], y - a[1]])
        return hit === undefined || hit > 1
      })
    }
    const area = ({ half }: Plot) => half[0] * half[1]
    const own = plots.filter((p) => p.block === block.id)
    const spare = own.filter((p) => !changes?.[p.id]).sort((a, b) => area(b) - area(a))
    const laid = SLIDES.flatMap((aside) => spare.map((plot) => markOf(plot, [wide, deep], aside))).find(
      (mark) =>
        free(mark) &&
        isOnLand(mark, size, lie) &&
        corners(mark).every((p) => farFrom(inner, p) < 0.01) &&
        own.every((plot) => spare.includes(plot) || !meet(plot, mark, 0.5)),
    )
    return [{ whole: spare.find(free), laid }]
  })
  const whole = parks.flatMap((park) => park.whole ?? [])
  const plot = whole.find(isLarge)
  const mark = plot ? markOf(plot, plot.half) : parks.flatMap((park) => park.laid ?? [])[0]
  const found = mark ?? (whole[0] && markOf(whole[0], whole[0].half))
  if (!found) return undefined
  // In the list it stands in the place of the first plot that it lies on.
  const taken = plots.filter((one) => meet(one, found, -0.01))
  return {
    mark: found,
    plots: taken.length
      ? plots.flatMap((one) => (one === taken[0] ? [found] : taken.includes(one) ? [] : [one]))
      : [...plots, found],
  }
}
