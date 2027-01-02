/** What takes land away from the roads and pavements, and what stops a ray towards a house. */
import { counterClockwise, edges, type Half, subtractEach } from '../house/clipping.js'
import { convexPieces } from '../house/convex.js'
import { area, bounds } from '../house/plan.js'
import type { P2, Rect } from '../house/schema.js'
import { corners, onPlan } from './box.js'
import { reach, towards } from './dice.js'
import { heightAt } from './ground.js'
import { type Paved, outside, visitCells } from './paved.js'
import { apart, groundOf } from './regions.js'
import type { Grown, Region } from './schema.js'
import { QUAY } from './water/body.js'

interface Cut {
  box: Rect
  planes: Half[]
  outline: P2[]
  piece?: Paved
  kind: 'house' | 'square' | 'both' | 'walk' | 'road' | 'laid'
  way?: string
}

export class Cuts {
  readonly blocks: { a: P2; b: P2; square?: string }[] = []
  readonly #cells = new Map<number, Cut[]>()

  add(outline: P2[], kind: Cut['kind'], way?: string, piece?: Paved) {
    const cut = { outline, box: bounds(outline), planes: edges(outline), kind, way, piece }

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

  free(outline: P2[], walk: boolean) {
    let rest = [outline]
    for (const cut of this.near(bounds(outline))) {
      if (!walk && cut.kind === 'walk') continue
      if (outside(outline, cut.planes)) continue
      rest = subtractEach(rest, cut.planes)
      if (!rest.length) break
    }
    return rest.filter((one) => area(one) >= 0.001)
  }

  /** Distances along the ray to a wall and to the first obstacle other than a house. */
  distances(p: P2, dir: P2, way: string) {
    const end: P2 = [p[0] + 16 * dir[0], p[1] + 16 * dir[1]]
    let wall = Infinity,
      stop = Infinity
    for (const cut of this.near(bounds([p, end]))) {
      if (cut.way === way || cut.kind === 'laid') continue
      let from = 0,
        to = 16
      for (const inside of cut.planes) {
        const a = inside(p),
          b = inside(end)
        if (a < 0 && b < 0) {
          to = -1
          break
        }
        if (a < 0) from = Math.max(from, (16 * a) / (a - b))
        if (b < 0) to = Math.min(to, (16 * a) / (a - b))
        if (to < from) break
      }
      if (to < from) continue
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
