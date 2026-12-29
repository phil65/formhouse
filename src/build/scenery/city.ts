/** What a city has on the ground besides its ways: pavements with their kerbs, crossings and the lines on the asphalt. */
import type * as THREE from 'three'
import type { P2, Surface } from '../../house/schema.js'
import { farFrom, onPlan } from '../../scenery/box.js'
import { groundSurfaces } from '../../scenery/kinds.js'
import type { Block, Box, Grown, Way } from '../../scenery/schema.js'
import { WAY, wayUp } from '../../scenery/stand.js'
import type { Steps } from '../../steps.js'
import { Builder, rect, type V3 } from '../geometry.js'
import type { Materials } from '../types.js'
import { type Site, siteOf, slab, stretches } from './outside.js'

/** Lines lie so far over the asphalt: from some way off they would flicker else. */
const OVER = 0.025
/** Stripes one walks over: how wide, and from one to the next. */
const STRIPE = { wide: 0.5, step: 1 }
/** Lines: how wide, how long a dash and the gap after it are, and from the last one to a crossing. */
const LINE = { wide: 0.12, dash: 2.6, gap: 3.6, off: 1.1 }
/** Before a crossing drivers wait at this one. */
const STOP = 0.4
/** A way as wide as this has two lanes on each side. */
const BROAD = 10

/** A flat piece on a way, along a direction. */
function stripe(site: Site, from: P2, to: P2, wide: number, surface: Surface): void {
  const { b, lib, grown, high } = site
  const material = lib.get(surface)
  const on = (p: P2) => high(p) + wayUp(grown, p) + OVER
  const pieces = [...stretches([from, to], 2)]
  const isLevel = pieces.every(({ a }) => Math.abs(on(a) - on(to)) < 1e-6)
  for (const { a, b: c } of isLevel ? stretches([from, to], Infinity) : pieces) {
    const long = Math.hypot(c[0] - a[0], c[1] - a[1])
    const [nx, ny] = [((a[1] - c[1]) / long) * (wide / 2), ((c[0] - a[0]) / long) * (wide / 2)]
    const flat: P2[] = [
      [a[0] - nx, a[1] - ny],
      [c[0] - nx, c[1] - ny],
      [c[0] + nx, c[1] + ny],
      [a[0] + nx, a[1] + ny],
    ]
    b.face(flat.map((p): V3 => [p[0], p[1], on(p)]), flat, material, [0, 0, 1]) // prettier-ignore
  }
}

/** The pavement of a block: a frame around it, or all of a strip. */
function pavement(site: Site, { at: [x, y], half: [w, d], walk }: Block, surface: Surface): void {
  const [west, east, south, north] = [x - w, x + w, y - d, y + d]
  if (Math.min(w, d) <= walk) return slab(site, rect(west, south, east, north), WAY, surface)
  slab(site, rect(west, south, east, south + walk), WAY, surface)
  slab(site, rect(west, north - walk, east, north), WAY, surface)
  slab(site, rect(west, south + walk, west + walk, north - walk), WAY, surface)
  slab(site, rect(east - walk, south + walk, east, north - walk), WAY, surface)
}

/** Across a way, with its stripes along it. */
function crossing(site: Site, box: Box, surface: Surface): void {
  const [w, d] = box.half
  const count = Math.floor((2 * w - 0.4) / STRIPE.step)
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * STRIPE.step
    stripe(site, onPlan(box, [x, -d]), onPlan(box, [x, d]), STRIPE.wide, surface)
  }
}

/** The lines of a way from one crossing to the next, and out to the edge: in the middle, and between two lanes. */
function lines(
  site: Site,
  { id, line, wide, through, until }: Way,
  [middle, others]: readonly [Surface, Surface],
): void {
  const { grown } = site
  const [first, last] = [line[0]!, line.at(-1)!]
  const isAvenue = Math.abs(last[0] - first[0]) < Math.abs(last[1] - first[1])
  const k = isAvenue ? 1 : 0
  const at = (ahead: number, aside: number): P2 => (isAvenue ? [first[0] + aside, ahead] : [ahead, first[1] + aside])
  const { bounds, outskirts } = grown.city!
  /** Where the way goes on beyond the edge of the ground, at least to where the last houses are. */
  const endAt = (p: P2, goesOn: boolean) => {
    if (!goesOn || !outskirts) return p[k]
    return p[k] < 0 ? Math.min(p[k], bounds[k] - outskirts.wide) : Math.max(p[k], bounds[k + 2]! + outskirts.wide)
  }
  const [low, high] = [endAt(first, through === true), endAt(last, !until)].sort((a, b) => a - b) as P2
  // Where one crosses this way, seen along it.
  const zebras = grown.city!.crossings.filter(({ at: p, rotation }) => Math.abs(p[1 - k]! - first[1 - k]!) < 0.1 && (rotation === 0) === isAvenue) // prettier-ignore
  const own = zebras
    .map(({ at: p, half }): [number, number] => [p[k] - half[1], p[k] + half[1]])
    .sort((a, b) => a[0] - b[0])
  // Two crossings are at each way that is crossed: between those there are no lines.
  const stops = own.flatMap(([from, to], i) => (i % 2 ? [to] : [from]))
  const ends = [low, ...stops, high]
  const decks = (grown.water?.bridges ?? []).filter((deck) => deck.way === id)
  const isOnBridge = (p: P2) => decks.some((deck) => farFrom(deck, p) < 1)
  const lay = (from: number, to: number, aside: number, thick: number, surface: Surface) => {
    if (to - from > 0.3 && !isOnBridge(at(from, aside)) && !isOnBridge(at(to, aside)))
      stripe(site, at(from, aside), at(to, aside), thick, surface)
  }
  for (let i = 0; i + 1 < ends.length; i += 2) {
    const [isFirst, isLast] = [i === 0, i + 2 >= ends.length]
    const [from, to] = [ends[i]! + (isFirst ? 0 : LINE.off), ends[i + 1]! - (isLast ? 0 : LINE.off)]
    const quarter = wide / 4 - 0.1
    for (let run = from; run < to; run += LINE.dash + LINE.gap) {
      const end = Math.min(to, run + LINE.dash)
      if (wide > BROAD) for (const side of [-1, 1]) lay(run, end, side * quarter, LINE.wide, others)
      else lay(run, end, 0, LINE.wide, middle)
    }
    if (wide > BROAD)
      for (let run = from; run < to; run += LINE.dash)
        for (const side of [-1, 1]) lay(run, Math.min(to, run + LINE.dash), side * 0.14, LINE.wide, middle)
    // One drives on the right.
    const lane = (wide * 0.48) / 2
    const right = isAvenue ? 1 : -1
    const wait = (ahead: number, side: number) => {
      const [a, b] = [at(ahead, side * 0.3), at(ahead, side * (2 * lane - 0.3))]
      stripe(site, a, b, STOP, others)
    }
    if (!isLast) wait(to + LINE.off - 0.7, right)
    if (!isFirst) wait(from - LINE.off + 0.7, -right)
  }
}

export function* pavementsOf(grown: Grown, lib: Materials): Steps<THREE.Mesh[]> {
  const { city, ground, ways } = grown
  if (!city) return []
  const { walk, middle, lines: white } = groundSurfaces(ground, city)
  const site = siteOf(new Builder(), grown, lib)
  for (const block of city.blocks) {
    pavement(site, block, walk!)
    yield
  }
  for (const box of city.crossings) crossing(site, box, white!)
  yield
  for (const way of ways) lines(site, way, [middle!, white!])
  return site.b.meshes()
}
