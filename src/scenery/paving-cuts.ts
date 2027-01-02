/** What takes land away from the roads and pavements, and what stops a ray towards a house. */
import { clipAll, counterClockwise, edges, type Half, subtractEach } from '../house/clipping.js'
import { convexPieces, cross2 } from '../house/convex.js'
import { area, bounds, convexHull2D } from '../house/plan.js'
import type { P2, Rect } from '../house/schema.js'
import { corners, onPlan } from './box.js'
import { reach, towards } from './dice.js'
import { heightAt } from './ground.js'
import { type Paved, outside, visitCells } from './paved.js'
import { apart, groundOf } from './regions.js'
import type { Grown, Region } from './schema.js'
import { between } from './water/canals.js'
import { QUAY } from './water/body.js'

interface Cut {
  box: Rect
  planes: Half[]
  outline: P2[]
  piece?: Paved
  kind: 'house' | 'square' | 'both' | 'walk' | 'road' | 'laid'
  way?: string
  leg?: number
}

/** The tangent fan on this road is part of the junction. It already cuts the pavement at the kerb. */
export function localRoad(cut: Cut, way: string, leg?: number) {
  return cut.way === way && (cut.leg === undefined || cut.leg === leg)
}

/** The two rays bounding a strip need not be parallel at a bend. Continue each
 * point of an obstacle along its own ray to the outer edge of the walk. */
function shadow(part: P2[], a: P2, b: P2, c: P2, d: P2, across: P2) {
  // At a folded strip the rays cross before the outer edge. Use their mean direction there.
  const folded = cross2(a, b, d) * cross2(a, b, c) <= 0 || cross2(c, d, a) * cross2(c, d, b) <= 0
  const projected = part.map((p): P2 => {
    if (folded) return [p[0] + across[0], p[1] + across[1]]
    const left = cross2(a, b, p),
      right = cross2(c, d, p)
    return between(b, c, Math.min(1, Math.max(0, left / (left + right))))
  })
  return edges(convexHull2D([...part, ...projected]))
}

export class Cuts {
  readonly blocks: { a: P2; b: P2; square?: string }[] = []
  readonly #cells = new Map<number, Cut[]>()

  add(outline: P2[], kind: Cut['kind'], way?: string, piece?: Paved, leg?: number) {
    const cut = { outline, box: bounds(outline), planes: edges(outline), kind, way, piece, leg }

    visitCells(cut.box, (key) => {
      const there = this.#cells.get(key)
      if (there) there.push(cut)
      else this.#cells.set(key, [cut])
    })
  }

  /** Once the strips are cut the neighbours are the surviving pieces, down to the last edge. */
  index(pieces: Paved[]) {
    for (const [key, list] of this.#cells)
      this.#cells.set(
        key,
        list.filter((c) => c.kind !== 'road' && c.kind !== 'laid'),
      )
    for (const piece of pieces) this.add(piece.outline, 'laid', piece.way, piece)
  }

  near(box: Rect) {
    const found = new Set<Cut>()
    visitCells(box, (key) => {
      for (const cut of this.#cells.get(key) ?? []) if (!apart(box, cut.box)) found.add(cut)
    })
    return found
  }

  /** Take away a blocker and everything behind it, including on the other triangle of a strip.
   * For a very wide walk try the near blocks first. Stop once none of the far edge can be reached. */
  shadows(a: P2, b: P2, c: P2, d: P2, way: string, leg: number) {
    const across: P2 = [b[0] - a[0] + c[0] - d[0], b[1] - a[1] + c[1] - d[1]]
    const length = reach(...across)
    const strip = convexHull2D([a, b, c, d])
    const result: Half[][] = []
    const seen = new Set<Cut>()
    const step = 32 / length
    for (let t = Math.min(1, step); ; t = Math.min(1, t + step)) {
      const end = between(a, b, t),
        far = between(d, c, t)
      for (const cut of this.near(bounds([a, end, far, d]))) {
        if (
          cut.kind === 'laid' ||
          (cut.kind === 'road' && (cut.leg === undefined || (cut.way === way && cut.leg === leg))) ||
          seen.has(cut)
        )
          continue
        seen.add(cut)
        if (outside(strip, cut.planes)) continue
        const part = clipAll(strip, cut.planes)
        if (part.length) result.push(shadow(part, a, b, c, d, across))
      }
      if (t === 1) break
      if (result.length) {
        let rest = [strip]
        for (const planes of result) rest = subtractEach(rest, planes)
        const beyond = ([x, y]: P2) => (x - end[0]) * across[0] + (y - end[1]) * across[1] > 1e-6
        if (!rest.some((part) => part.some(beyond))) break
      }
    }
    return result
  }

  free(outline: P2[], walk: boolean, shadows?: Half[][]) {
    let rest = [outline]
    for (const planes of shadows ?? []) rest = subtractEach(rest, planes)
    if (!rest.length) return []
    for (const cut of this.near(bounds(shadows ? rest.flat() : outline))) {
      if (!walk && cut.kind === 'walk') continue
      if (outside(outline, cut.planes)) continue
      rest = subtractEach(rest, cut.planes)
      if (!rest.length) break
    }
    return rest.filter((one) => area(one) >= 0.001)
  }

  /** Distances along the ray to a wall and to the first obstacle other than a house. */
  distances(p: P2, dir: P2, way: string, leg?: number) {
    const limit = 16
    const end: P2 = [p[0] + limit * dir[0], p[1] + limit * dir[1]]
    let wall = Infinity,
      stop = Infinity
    for (const cut of this.near(bounds([p, end]))) {
      if (localRoad(cut, way, leg) || cut.kind === 'laid') continue
      let from = 0,
        to = limit
      for (const inside of cut.planes) {
        const a = inside(p),
          b = inside(end)
        if (a < 0 && b < 0) {
          to = -1
          break
        }
        if (a < 0) from = Math.max(from, (limit * a) / (a - b))
        if (b < 0) to = Math.min(to, (limit * a) / (a - b))
        if (to < from) break
      }
      if (to < from || (cut.way === way && from < 1e-6)) continue
      if (cut.kind === 'house') wall = Math.min(wall, from)
      else stop = Math.min(stop, from)
    }
    return { wall, stop }
  }
}

/** A house made to stand at the front can have its own origin far from the corner of the plot. */
function occupied(grown: Grown): Region[] {
  const regions = [...(grown.regions ?? [])]
  for (const one of grown.houses) {
    const plot = grown.plots.find((p) => p.id === one.id)
    if (!plot || plot.free) continue
    const [w, s, e, n] = one.walls
    const at = onPlan(one, [plot.half[0] - (w + e) / 2, plot.half[1] - (s + n) / 2])
    const region = groundOf(one.inPlot ? plot : { ...plot, at }, one.house)
    if (region) regions.push(region)
  }
  return regions
}

function band(a: P2, b: P2, r: number): P2[] {
  const dx = b[0] - a[0],
    dy = b[1] - a[1]
  const k = r / (reach(dx, dy) || 1)
  const at = ([x, y]: P2, side: number): P2 => [x + side * dy * k, y - side * dx * k]
  return [at(a, 1), at(b, 1), at(b, -1), at(a, -1)]
}

export function cutsOfStreets(grown: Grown) {
  const cuts = new Cuts()
  for (const region of occupied(grown)) {
    for (const piece of region.pieces) cuts.add(piece, 'house')
    for (const [a, b] of region.edges) cuts.blocks.push({ a, b })
  }
  const polygon = (outline: P2[], kind: Cut['kind'], square?: string) => {
    const ring = counterClockwise(outline)
    for (const part of convexPieces(ring)) cuts.add(part, kind)
    if (kind === 'square')
      for (const [i, a] of ring.entries()) cuts.blocks.push({ a, b: ring[(i + 1) % ring.length]!, square })
  }
  if (!grown.layout && grown.square.length) polygon(grown.square, 'square', 'square')
  for (const place of grown.layout?.open ?? [])
    polygon(place.outline, place.is === 'green' ? 'walk' : 'square', place.id)
  for (const box of [...(grown.layout?.sites ?? []), ...(grown.water?.bridges ?? []), ...(grown.water?.jetties ?? [])])
    cuts.add(corners(box), 'both')
  for (const water of grown.water?.waters ?? []) {
    polygon(water.outline, 'both')
    if (water.kind === 'canal')
      for (const [i, p] of water.outline.entries()) {
        const q = water.outline[(i + 1) % water.outline.length]!
        cuts.add(band(p, q, QUAY.wide), 'both')
        // standAt measures to the nearest point, including the end of each quay.
        const radius = QUAY.wide / towards(180 / 32)[0]
        cuts.add(
          Array.from({ length: 32 }, (_, k): P2 => {
            const [x, y] = towards(((k + 0.5) * 360) / 32)
            return [p[0] + radius * x, p[1] + radius * y]
          }),
          'both',
        )
      }
  }
  for (const rail of grown.rails ?? []) {
    if (rail.kind === 'tram') continue
    const high = (i: number) => (rail.levels?.[i] ?? 0) - heightAt(grown, rail.line[i]!) >= 4
    for (let i = 1; i < rail.line.length; i++) {
      if (high(i - 1) && high(i)) continue
      cuts.add(band(rail.line[i - 1]!, rail.line[i]!, 1 + (rail.gauge ?? 1.435) / 2), 'walk')
    }
  }
  return cuts
}
