/** Trees where nothing else is: in groups on the hills, one by one between the houses, and an old one on the square. */
import type { P2 } from '../house/schema.js'
import { farFrom, onPlan } from './box.js'
import { bumps, chance, cm, mm, pick, reach, within } from './dice.js'
import { nearestOn, SQUARE } from './ground.js'
import type { Box, Tree, Way } from './schema.js'

/** From the middle of a tree to a plot with a house, at least; of a large one more. */
const CLEAR = 2.4
/** So many spots are tried for each tree. */
const TRIES = 60

/**
 * Spot after spot is tried, always the same ones: where a new house takes a tree away, the others stay and one more
 * comes at the end. `taken` are the plots with a house. There may be fewer than asked for where there is no room.
 */
export function treesOf(
  seed: number,
  size: number,
  count: number,
  ways: readonly Way[],
  plots: readonly Box[],
  taken: readonly Box[],
): Tree[] {
  const trees: Tree[] = []
  if (!count) return trees
  trees.push({ at: [2.5, 1.5], kind: 'linden', size: 1.2, rotation: cm(360 * chance(seed, 'linden')) })
  const thick = bumps(34, seed, 'woods')
  const firs = bumps(60, seed, 'firs')
  for (let i = 0; trees.length < count && i < count * TRIES; i++) {
    let at = [0, 1].map((k) => mm((chance(seed, 'tree', i, k) - 0.5) * (size - 8))) as P2
    // One in eight tries is in the garden behind a house, or beside one; the others in woods, and a few anywhere.
    const garden = plots.length > 0 && i % 8 === 0
    if (garden) {
      const plot = pick(plots, seed, 'tree', i, 'garden')
      const [w, d] = plot.half
      at = onPlan(plot, [w * 2.4 * (chance(seed, 'tree', i, 0) - 0.5), d + 2 + 11 * chance(seed, 'tree', i, 1)]).map(
        mm,
      ) as P2
    }
    if (Math.max(Math.abs(at[0]), Math.abs(at[1])) > size / 2 - 3) continue
    const far = reach(...at)
    if (!garden && thick(...at) < 0.7 && chance(seed, 'tree', i, 'here') > 0.02) continue
    const large = within([0.7, 1.35], seed, 'tree', i, 'size')
    if (far < SQUARE + 4 || ways.some(({ line, wide }) => nearestOn(line, at).far < wide / 2 + 2.2)) continue
    if (taken.some((plot) => farFrom(plot, at) < CLEAR * large)) continue
    if (trees.some((tree) => reach(tree.at[0] - at[0], tree.at[1] - at[1]) < 2.6 * (tree.size + large))) continue
    const kind = !garden && far > 60 && firs(...at) > 0.55 ? 'fir' : 'round'
    trees.push({ at, kind, size: large, rotation: cm(360 * chance(seed, 'tree', i, 'turn')) })
  }
  return trees
}
