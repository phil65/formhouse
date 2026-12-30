/** Trees where nothing else is: in groups on the hills, one by one between the houses, and an old one on the square. */
import type { P2 } from '../house/schema.js'
import { farFrom, onPlan } from './box.js'
import { bumps, chance, cm, mm, pick, reach, within } from './dice.js'
import { nearestOn } from './ground.js'
import { type GroundKind, KINDS } from './kinds.js'
import type { Layout } from './layout.js'
import type { Tree } from './schema.js'

/** From the middle of a tree to a plot with a house, at least; of a large one more. */
const CLEAR = 2.4
/** A shrub needs so much of the room of a tree. */
const LOW = 0.35
const roomOf = ({ kind, size }: Tree) => (kind === 'shrub' ? size * LOW : size)
/** So many spots are tried for each tree. */
const TRIES = 60

/**
 * Spot after spot is tried, always the same ones: where a new house takes a tree away, the others stay and one more
 * comes at the end. There may be fewer than asked for where there is no room. The ground says what they are.
 */
export function treesOf(
  { seed, size, square, ways, plots, used, water, groves, isPaved, streets }: Layout,
  ground: GroundKind,
  said?: number,
): Tree[] {
  // Parks have trees of their own on top of what suits the ground.
  const count = said ?? KINDS[ground].trees.count + groves.length
  const kinds = KINDS[ground].trees
  const trees: Tree[] = []
  if (!count) return trees
  if (
    !streets ||
    (isPaved([2.5, 1.5]) && ways.every(({ line, wide }) => nearestOn(line, [2.5, 1.5]).far > wide / 2 + 1))
  )
    trees.push({ at: [2.5, 1.5], kind: kinds.old, size: 1.2, rotation: cm(360 * chance(seed, 'linden')) })
  const isFree = (at: P2, room: number) =>
    !streets?.sites?.some((site) => farFrom(site, at) < CLEAR * room) &&
    !(water && water.off(at) < 0) &&
    !used.some((plot) => farFrom(plot, at) < CLEAR * room) &&
    !trees.some((tree) => reach(tree.at[0] - at[0], tree.at[1] - at[1]) < 2.6 * (roomOf(tree) + room))
  for (const [i, at] of groves.entries()) {
    const large = within([0.8, 1.2], seed, 'grove', i, 'size')
    if (trees.length < count && isFree(at, large))
      trees.push({ at, kind: kinds.garden, size: large, rotation: cm(360 * chance(seed, 'grove', i, 'turn')) })
  }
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
    if (!garden && thick(...at) < 0.7 && chance(seed, 'tree', i, 'here') > kinds.single) continue
    const large = within([0.7, 1.35], seed, 'tree', i, 'size')
    const isShrub = kinds.shrubs > 0 && chance(seed, 'tree', i, 'shrub') < kinds.shrubs
    const room = isShrub ? large * LOW : large
    if (square.off(at) < 4 || isPaved(at) || ways.some(({ line, wide }) => nearestOn(line, at).far < wide / 2 + 2.2))
      continue
    if (!isFree(at, room)) continue
    const tall = garden ? kinds.garden : far > 60 && firs(...at) > 0.55 ? kinds.far : kinds.wood
    const kind = isShrub ? 'shrub' : tall
    trees.push({ at, kind, size: large, rotation: cm(360 * chance(seed, 'tree', i, 'turn')) })
  }
  return trees
}
