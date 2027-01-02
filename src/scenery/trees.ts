/** Trees where nothing else is: in groups on the hills, one by one between the houses, and an old one on the square. */
import { bounds, innerPoint, pointInPolygon } from '../house/plan.js'
import type { P2 } from '../house/schema.js'
import { farFrom, onPlan } from './box.js'
import { bumps, chance, cm, mm, pick, point, reach, within } from './dice.js'
import { planting, type Climate } from './climate.js'
import { MOST_TREES, type TreesSaid } from './foliage.js'
import { nearestOn } from './ground.js'
import { type GroundKind, KINDS } from './kinds.js'
import { grovesIn } from './layouts/planting.js'
import { isGreen } from './layouts/sites.js'
import { nearGround } from './regions.js'
import type { Layout } from './layout.js'
import { pavingAt, type Paving } from './paved.js'
import type { Tree } from './schema.js'

/** From the middle of a tree to a plot with a house, at least; of a large one more. */
const CLEAR = 2.4
/** A shrub needs so much of the room of a tree. */
const LOW = 0.35
const roomOf = ({ kind, size }: Tree) => (kind === 'shrub' ? size * LOW : size)
/** So many spots are tried for each tree. */
const TRIES = 60

/** Small groups along the walks. Leave clearings between them. */
function onCommons({ streets, size, seed, ways }: Layout): P2[] {
  const trees: P2[] = []
  for (const { is, outline } of streets?.open ?? []) {
    if (is !== 'green') continue
    const [west, south, east, north] = bounds(outline)
    for (let x = west + 4; x < east - 1; x += 8)
      for (let y = south + 4; y < north - 1; y += 9) {
        if (chance(seed, 'clearing', x, y) < 0.38) continue
        const at = point(chance(seed, 'copse', x, y) * 360, 2.6, [x, y])
        if (Math.max(...at.map(Math.abs)) >= size / 2 - 2 || !pointInPolygon(at, outline)) continue
        if (ways.every(({ line, wide }) => nearestOn(line, at).far > wide / 2 + 2)) trees.push(at)
        if (trees.length >= 100) return trees
      }
  }
  return trees
}

/**
 * Spot after spot is tried, always the same ones: where a new house takes a tree away, the others stay and one more
 * comes at the end. There may be fewer than asked for where there is no room. The ground says what they are.
 */
export function treesOf(
  layout: Layout,
  ground: GroundKind,
  said: TreesSaid,
  climate?: Climate,
  paving?: Paving,
): Tree[] {
  if (said.count === 0) return []
  const { seed, size, square, ways, water, isPaved, streets } = layout
  const plots = layout.plots.filter((plot) => !plot.free)
  const used = layout.used.filter((plot) => !plot.free)
  const taken = (at: P2, margin: number) =>
    nearGround(layout.free?.regions, at, margin) || used.some((plot) => farFrom(plot, at) < margin)
  // Parks have trees of their own on top of what suits the ground.
  const verge = streets?.frontage === 'garden'
  const groves = streets ? [...(verge ? onCommons(layout) : []), ...grovesIn(layout)] : layout.groves
  const local = planting(climate, ground, said)
  const kinds = KINDS[ground].trees
  const usual = (local.count ?? kinds.count) + groves.length + (verge ? used.length : 0)
  const explicit = streets?.trees ?? []
  const count =
    explicit.length > 0
      ? (said.count ?? explicit.length)
      : (said.count ?? (streets || climate ? Math.min(MOST_TREES, usual) : usual))
  const shrubs = local.shrubs ?? kinds.shrubs
  const single = local.single ?? kinds.single
  const byWater = (at: P2) => !!climate && !!water && water.off(at) < 10
  // A rise of 60 cm in four metres, in the direction of steepest ascent.
  const steep = ([x, y]: P2) => {
    const dx = layout.hills([x + 2, y]) - layout.hills([x - 2, y])
    const dy = layout.hills([x, y + 2]) - layout.hills([x, y - 2])
    return reach(dx, dy) > 0.6
  }
  const trees: Tree[] = []
  if (explicit.length > 0) {
    for (const [i, item] of explicit.entries()) {
      const at: P2 = [mm(item.at[0]), mm(item.at[1])]
      if (water && water.off(at) < 0) continue
      if (taken(at, 0.4)) continue
      const treeSize =
        item.size !== undefined
          ? cm(Math.min(2, Math.max(0.4, item.size)))
          : within([0.8, 1.2], seed, 'placed-tree', i, 'size')
      const species = item.species ?? local.choose(seed, ...at, byWater(at), !!climate && steep(at))
      const kind: Tree['kind'] = species ? 'round' : kinds.garden
      const rotation = cm(360 * chance(seed, 'placed-tree', i, 'turn'))
      trees.push({
        at,
        kind,
        size: treeSize,
        rotation,
        ...(species && { species }),
      })
    }
    if (said.count === undefined) return trees
  }
  const originInPaving = !streets || pointInPolygon([0, 0], layout.paving)
  const squareAnchor: P2 = originInPaving ? [0, 0] : (innerPoint(layout.paving).map(mm) as P2)
  const lindenAt: P2 = originInPaving ? [2.5, 1.5] : [mm(squareAnchor[0] + 2.5), mm(squareAnchor[1] + 1.5)]
  if (
    explicit.length === 0 &&
    local.square !== 'none' &&
    !nearGround(layout.free?.regions, lindenAt, 2) &&
    (!streets ||
      (isPaved(lindenAt) &&
        ways.every(({ line, wide }) => nearestOn(line, lindenAt).far > wide / 2 + 1) &&
        !(streets.rails ?? []).some(
          (r) => r.kind !== 'tram' && nearestOn(r.line, lindenAt).far < (r.gauge ?? 1.435) / 2 + 1.2,
        )))
  ) {
    const species = local.square ?? local.choose(seed, ...lindenAt)
    trees.push({
      at: lindenAt,
      kind: kinds.old,
      size: 1.2,
      rotation: cm(360 * chance(seed, 'linden')),
      ...(species && { species }),
    })
  }
  function plant(at: P2, size: number, rotation: number, shape: Tree['kind'], low = false) {
    const species = low ? undefined : local.choose(seed, ...at, byWater(at), !!climate && steep(at))
    const kind = low ? 'shrub' : species ? 'round' : shape
    trees.push({
      at,
      kind,
      size,
      rotation,
      ...(species && { species }),
      ...(low && local.brush && { brush: local.brush }),
    })
  }
  const isFree = (at: P2, room: number, grove = false) =>
    !pavingAt(paving, at) &&
    !streets?.sites?.some((site) => !(grove && isGreen(site.is)) && farFrom(site, at) < CLEAR * room) &&
    !(water && water.off(at) < 0) &&
    !ways.some(({ line, wide }) => nearestOn(line, at).far < wide / 2 + 0.5) &&
    !(streets?.rails ?? []).some(
      (r) => r.kind !== 'tram' && nearestOn(r.line, at).far < (r.gauge ?? 1.435) / 2 + 1.2 + room,
    ) &&
    !taken(at, CLEAR * room) &&
    !trees.some((tree) => reach(tree.at[0] - at[0], tree.at[1] - at[1]) < 2.6 * (roomOf(tree) + room))
  for (const [i, at] of groves.entries()) {
    const large = within([0.8, 1.2], seed, 'grove', i, 'size')
    if (trees.length < count && isFree(at, large, true))
      plant(at, large, cm(360 * chance(seed, 'grove', i, 'turn')), kinds.garden)
  }
  const thick = bumps(34, seed, 'woods')
  const firs = bumps(60, seed, 'firs')
  for (let i = 0; trees.length < count && i < count * TRIES; i++) {
    let at = [0, 1].map((k) => mm((chance(seed, 'tree', i, k) - 0.5) * (size - 8))) as P2
    // Prefer the ground behind the houses in a suburb. Elsewhere most trees stand in woods.
    const garden = plots.length > 0 && i % (verge ? 2 : 8) === 0
    if (garden) {
      const plot = pick(plots, seed, 'tree', i, 'garden')
      const [w, d] = plot.half
      // On a bend, look in the wedge beside a back garden as well.
      const spot: P2 =
        verge && i % 4 === 0
          ? [
              pick([-1, 1], seed, 'side', i) * (w + within([2.6, 6], seed, 'edge', i)),
              d - within([0, 8], seed, 'corner', i),
            ]
          : [w * 2.4 * (chance(seed, 'tree', i, 0) - 0.5), d + 2 + 11 * chance(seed, 'tree', i, 1)]
      at = onPlan(plot, spot).map(mm) as P2
    }
    if (Math.max(Math.abs(at[0]), Math.abs(at[1])) > size / 2 - 3) continue
    const far = reach(...at)
    if (!garden && thick(...at) < 0.7 && chance(seed, 'tree', i, 'here') > single && !byWater(at)) continue
    const large = within([0.7, 1.35], seed, 'tree', i, 'size')
    const isShrub = shrubs > 0 && chance(seed, 'tree', i, 'shrub') < shrubs
    const room = isShrub ? large * LOW : large
    if (square.off(at) < 4 || isPaved(at) || ways.some(({ line, wide }) => nearestOn(line, at).far < wide / 2 + 2.2))
      continue
    if (!isFree(at, room)) continue
    const tall = garden ? kinds.garden : far > 60 && firs(...at) > 0.55 ? kinds.far : kinds.wood
    plant(at, large, cm(360 * chance(seed, 'tree', i, 'turn')), tall, isShrub)
  }
  return trees
}
