/** Once walls, gates and fields are known, move some of the plants into their shelter and into rows. */
import type { P2 } from '../../house/schema.js'
import { farFrom, onPlan } from '../box.js'
import { chance, mm, within } from '../dice.js'
import type { Outside, Tree } from '../schema.js'
import { HABITS, type Species } from '../species.js'
import type { Site } from './site.js'

/** Given a prevailing wind from the west, the wall facing most nearly east gives shelter. */
export function shelter(site: Site, trees: Tree[], { gardens, fields, things }: Outside): void {
  const low = trees.filter((tree) => tree.kind === 'shrub')
  const { seed } = site.layout
  let left = Math.ceil(low.length / 2)
  for (const {
    plot,
    walls: [w, s, e, n],
    toPlan,
  } of site.arounds) {
    if (!left) break
    const sides: P2[] = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ]
    const [dx, dy] = sides.sort((a, b) => onPlan(plot, b)[0] - onPlan(plot, a)[0])[0]!
    for (let k = 0; k < 3 && left; k++) {
      const t = chance(seed, 'shelter', plot.id, k)
      const x = dx ? (dx > 0 ? e + 1 : w - 1) : w + (e - w) * t
      const y = dy ? (dy > 0 ? n + 1 : s - 1) : s + (n - s) * t
      const at = toPlan([x, y]).map(mm) as P2
      if (farFrom(plot, at) > 0 || site.onStreet(at) || site.isPaved(at) || !site.isFree(at, 0.55, 0.15)) continue
      if (
        gardens.some(({ bed }) => bed && farFrom(bed, at) < 0.6) ||
        [...fields, ...things].some((box) => farFrom(box, at) < 0.7)
      )
        continue
      const shrub = low[--left]!
      trees[trees.indexOf(shrub)] = { ...shrub, at, size: 0.7 }
      site.take(at, 0.65)
    }
  }
}

/** Use part of the tree count in the first field. Leave room to work between the rows. */
export function plantedRows(site: Site, trees: Tree[], { fields }: Outside, species: Species): void {
  const field = fields[0]
  if (!field || trees.length < 16) return
  const [w, d] = field.half
  const { seed } = site.layout
  const step = 5
  const columns = Math.min(Math.floor((2 * w) / step), Math.floor(Math.sqrt(trees.length / 4)))
  const rows = Math.min(Math.floor((2 * d) / step), Math.floor(trees.length / (4 * columns)))
  if (columns < 2 || rows < 2) return
  const size = Math.min(0.82, 2 / HABITS[species].radius)
  field.strips = [{ surface: 'grass:#a4a45f', high: 0.07 }]
  for (let i = 0; i < columns; i++)
    for (let j = 0; j < rows; j++) {
      const at = onPlan(field, [(i - (columns - 1) / 2) * step, (j - (rows - 1) / 2) * step]).map(mm) as P2
      trees[trees.length - 1 - i * rows - j] = {
        at,
        kind: 'round',
        field: field.id,
        species,
        size: mm(size * within([0.85, 1.08], seed, 'orchard', i, j)),
        rotation: within([0, 360], seed, 'orchard', i, j, 'turn'),
      }
    }
}
