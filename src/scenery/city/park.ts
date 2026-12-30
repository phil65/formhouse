/** A path from pavement to pavement and, when asked for, one plot clear of the bend. */
import type { P2 } from '../../house/schema.js'
import { aheadOf } from '../box.js'
import { chance, mm } from '../dice.js'
import type { Block, City, Plot, Scenery, Way } from '../schema.js'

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

/** A park still has its unused plots. Keep the size, height and position of one so that the ground stays as it was. */
export function parkSite(city: City, plots: Plot[], ways: Way[], seed: number, changes: Scenery['changes']) {
  let id = 'green'
  for (let n = 2; ways.some((way) => way.id === id); n++) id = 'green-' + n
  for (const block of city.blocks) {
    if (block.is !== 'park') continue
    const line = parkPath(block, seed)
    const free = (plot: Plot) => {
      const [w, d] = plot.half
      const gap = PATH / 2 + 0.5
      return line.slice(1).every(([x, y], i) => {
        const a = line[i]!
        const hit = aheadOf({ ...plot, half: [w + gap, d + gap] }, a, [x - a[0], y - a[1]])
        return hit === undefined || hit > 1
      })
    }
    const area = ({ half }: Plot) => half[0] * half[1]
    const plot = plots
      .filter((p) => p.block === block.id && !changes?.[p.id] && free(p))
      .sort((a, b) => area(b) - area(a))[0]
    if (plot) {
      const { at, rotation, half, way, height } = plot
      const mark: Plot = { id, site: 'green', at, rotation, half, way, height }
      return { plot, mark }
    }
  }
}
