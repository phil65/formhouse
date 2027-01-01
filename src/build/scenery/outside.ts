/** What is around the houses: the things on the square and along the ways, gardens and fields. */
import * as THREE from 'three'
import { blankHouse } from '../../house/blank.js'
import { bounds } from '../../house/plan.js'
import type { HouseObject, P2, Surface } from '../../house/schema.js'
import { corners, onPlan } from '../../scenery/box.js'
import { chance } from '../../scenery/dice.js'
import { isGraded } from '../../scenery/grades.js'
import { PAVED, SQUARE } from '../../scenery/stand.js'
import { cutsOf, heightAt } from '../../scenery/ground.js'
import { groundSurfaces } from '../../scenery/kinds.js'
import { footOf } from '../../scenery/outside/foot.js'
import type { Box, Field, Garden, Grown } from '../../scenery/schema.js'
import type { Steps } from '../../steps.js'
import { Builder, clipAll, edges, type V3 } from '../geometry.js'
import { buildObject } from '../objects.js'
import type { Materials } from '../types.js'
import { cutSurfaces } from './cut.js'
import { terraces } from './terraces.js'
import { isWinter } from './winter.js'

const SNOW = '#f7fafd'
/** So deep things reach into the ground, which is a little lower beside a way than one walks. */
const DEEP = 0.4

/** All things, with what makes one and where it stands: those with the same key are alike. */
export function thingsOf(
  grown: Grown,
  lib: Materials,
): { id: string; key: string; build: (rough?: number) => THREE.Group; at: THREE.Matrix4 }[] {
  const { pieces = {}, things = [] } = grown.outside ?? {}
  const { scene } = blankHouse('Place', { floor: 'Ground floor', room: 'Room' })
  const season = isWinter(grown) ? 'winter' : 'summer'
  return things.flatMap(({ id, piece, at, rotation, height }) => {
    const own = Object.hasOwn(pieces, piece) ? pieces[piece] : undefined
    if (!own) return []
    const object: HouseObject = { id: piece, type: 'custom', position: [0, 0], rotation: 0, parts: own.parts }
    const turn = new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(rotation))
    return [
      {
        id,
        key: JSON.stringify([own.parts, season]),
        build: (rough = 0) => buildObject(object, lib, { ...scene, season }, { shut: true, rough }),
        at: turn.setPosition(at[0], height, -at[1]),
      },
    ]
  })
}

/** What follows the ground, with what it needs to know of it. */
export interface Site {
  b: Builder
  lib: Materials
  grown: Grown
  winter: boolean
  /** Where the ground is cut, both ways. */
  cuts: readonly number[]
  high: (p: P2) => number
}

export const siteOf = (b: Builder, grown: Grown, lib: Materials): Site => ({
  b,
  lib,
  grown,
  winter: isWinter(grown),
  cuts: cutsOf(grown.ground),
  high: (p) => heightAt(grown, p),
})

/** Where the ground is cut between two numbers, with both cells these are in. */
const cutsIn = (cuts: readonly number[], from: number, to: number): number[] =>
  cuts.filter((cut, i) => (cuts[i + 1] ?? Infinity) > from && (cuts[i - 1] ?? -Infinity) < to)

/** How high the ground is under all of an outline, or nothing where that isn't the same everywhere. */
function levelOf(
  { high }: Site,
  xs: readonly number[],
  ys: readonly number[],
  outline: readonly P2[],
): number | undefined {
  const level = high(outline[0]!)
  const isSame = (p: P2) => Math.abs(high(p) - level) < 1e-6
  return outline.every(isSame) && xs.every((x) => ys.every((y) => isSame([x, y]))) ? level : undefined
}

/** The triangles of the ground under a convex outline, so far above it: nothing of the ground comes through. Gives back whether it is level. */
export function drape(site: Site, outline: P2[], up: number, material: THREE.Material): boolean {
  const { b, cuts, high } = site
  const [west, south, east, north] = bounds(outline)
  const [xs, ys] = [cutsIn(cuts, west, east), cutsIn(cuts, south, north)]
  const level = levelOf(site, xs, ys, outline)
  if (level !== undefined) {
    b.level(outline, level + up, material)
    return true
  }
  const inside = edges(outline)
  for (const [i, x] of xs.slice(0, -1).entries())
    for (const [j, y] of ys.slice(0, -1).entries()) {
      const [right, back] = [xs[i + 1]!, ys[j + 1]!]
      const [sw, se, ne, nw]: P2[] = [[x, y], [right, y], [right, back], [x, back]] // prettier-ignore
      // Cut from the north-west to the south-east, as the ground is.
      for (const three of [
        [sw!, se!, nw!],
        [se!, ne!, nw!],
      ]) {
        const own = clipAll(three, inside)
        if (own.length > 2)
          b.face(
            own.map((p) => [p[0], p[1], high(p) + up]),
            own,
            material,
            [0, 0, 1],
          )
      }
    }
  return false
}

/** From one point to the next in pieces no longer than `most`, with the length up to there. */
export function* stretches(line: readonly P2[], most: number): Generator<{ a: P2; b: P2; run: number }> {
  let run = 0
  for (const [i, end] of line.entries()) {
    const start = line[i - 1]
    if (!start) continue
    const long = Math.hypot(end[0] - start[0], end[1] - start[1])
    const count = Math.max(1, Math.ceil(long / most - 0.01))
    const at = (k: number): P2 => [
      start[0] + ((end[0] - start[0]) * k) / count,
      start[1] + ((end[1] - start[1]) * k) / count,
    ]
    for (let k = 0; k < count; k++) yield { a: at(k), b: at(k + 1), run: run + (long * k) / count }
    run += long
  }
}

/** The direction from one point to another, and the one to its left. */
function ahead(a: P2, b: P2): { to: P2; left: P2; angle: number } {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  const to: P2 = [(b[0] - a[0]) / long, (b[1] - a[1]) / long]
  return { to, left: [-to[1], to[0]], angle: Math.atan2(to[1], to[0]) }
}
const off = ([x, y]: P2, [dx, dy]: P2, by: number): P2 => [x + dx * by, y + dy * by]

/** A slab on the ground: its top, and its edges down into the ground. */
export function slab(site: Site, outline: P2[], up: number, surface: Surface): void {
  const { b, lib, high } = site
  const material = lib.get(surface)
  const isLevel = drape(site, outline, up, material)
  for (const { a, b: c } of stretches([...outline, outline[0]!], isLevel ? Infinity : 2)) {
    const { left } = ahead(a, c)
    b.strip(a, c, (p) => high(p) - DEEP, (p) => high(p) + up, material, [-left[0], -left[1]]) // prettier-ignore
  }
}

/** An upright post with a flat top; `to`: the direction its width goes. */
function post({ b, lib }: Site, at: P2, to: P2, [wide, deep]: P2, [low, top]: P2, color: string): void {
  const side: P2 = [-to[1], to[0]]
  const foot = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([i, j]) => off(off(at, to, (i! * wide) / 2), side, (j! * deep) / 2))
  const material = lib.get(color)
  for (const [i, p] of foot.entries()) {
    const q = foot[(i + 1) % 4]!
    b.strip(p, q, low, top, material, [q[1] - p[1], p[0] - q[0]])
  }
  b.level(foot, top, material)
}

/** A board that lies from one point to another, both given with their height; one never sees it from below. */
function rail({ b, lib }: Site, from: V3, to: V3, thick: number, high: number, color: string): void {
  const { left } = ahead([from[0], from[1]], [to[0], to[1]])
  const material = lib.get(color)
  const at = ([x, y, z]: V3, side: number, up: number): V3 => [x + (left[0] * side * thick) / 2, y + (left[1] * side * thick) / 2, z + up] // prettier-ignore
  const flat: P2[] = [[0, 0], [1, 0], [1, 1], [0, 1]] // prettier-ignore
  for (const side of [1, -1])
    b.face([at(from, side, 0), at(to, side, 0), at(to, side, high), at(from, side, high)], flat, material, [left[0] * side, left[1] * side, 0]) // prettier-ignore
  b.face([at(from, -1, high), at(to, -1, high), at(to, 1, high), at(from, 1, high)], flat, material, [0, 0, 1])
}

const FENCE = { high: 0.95, post: 1.05, posts: 2.1, picket: 0.075, gap: 0.17 }
/** Boards with a point, one thin face each. */
function pickets({ b, lib }: Site, from: V3, to: V3, count: number, high: number, color: string): void {
  const { to: along, left } = ahead([from[0], from[1]], [to[0], to[1]])
  const half = FENCE.picket / 2
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count
    const [x, y, z] = [0, 1, 2].map((k) => from[k]! + (to[k]! - from[k]!) * t) as V3
    const shape: P2[] = [[-half, 0.06], [half, 0.06], [half, high - 0.06], [0, high], [-half, high - 0.06]] // prettier-ignore
    b.face(
      shape.map(([u, v]) => [x + along[0] * u + left[0] * 0.03, y + along[1] * u + left[1] * 0.03, z + v]),
      shape,
      lib.get(color),
      [left[0], left[1], 0],
    )
  }
}

/** With pickets, or where it is wilder with three rails. */
function fence(site: Site, line: P2[], color: string): void {
  const { high, winter, grown } = site
  const isWild = winter || grown.ground.kind === 'heath'
  const stand = (at: P2, to: P2) => {
    post(site, at, to, [0.09, 0.09], [high(at) - DEEP, high(at) + FENCE.post], color)
    if (winter) post(site, at, to, [0.12, 0.12], [high(at) + FENCE.post - 0.01, high(at) + FENCE.post + 0.05], SNOW)
  }
  let last: { at: P2; to: P2 } | undefined
  for (const { a, b } of stretches(line, FENCE.posts)) {
    const { to } = ahead(a, b)
    const [from, end]: V3[] = [
      [...a, high(a)],
      [...b, high(b)],
    ]
    stand(a, to)
    for (const up of isWild ? [0.28, 0.56, 0.84] : [0.24, 0.68]) {
      const lifted = [from!, end!].map(([x, y, z]): V3 => [x, y, z + up])
      rail(site, lifted[0]!, lifted[1]!, isWild ? 0.05 : 0.035, isWild ? 0.1 : 0.07, color)
      if (winter && up > 0.8) rail(site, [...a, high(a) + up + 0.1], [...b, high(b) + up + 0.1], 0.07, 0.035, SNOW)
    }
    const long = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (!isWild) pickets(site, from!, end!, Math.max(1, Math.round(long / FENCE.gap)), FENCE.high, color)
    last = { at: b, to }
  }
  if (last) stand(last.at, last.to)
}

/** A hedge, a fence or a wall as a plain bar: for many of them that are seen from some way off. */
export function solid(
  site: Site,
  line: P2[],
  { surface, wide, high: up }: { surface: Surface; wide: number; high: number },
): void {
  const { b, lib, high, winter } = site
  const material = lib.get(surface)
  const isLevel = [...stretches(line, 2)].every(({ b: p }) => Math.abs(high(p) - high(line[0]!)) < 1e-6)
  for (const { a, b: c } of stretches(line, isLevel ? Infinity : 2)) {
    const { to, left } = ahead(a, c)
    const [from, end] = [off(a, to, -wide / 2), off(c, to, wide / 2)]
    const foot = [off(from, left, -wide / 2), off(end, left, -wide / 2), off(end, left, wide / 2), off(from, left, wide / 2)] // prettier-ignore
    for (const [i, p] of foot.entries()) {
      const q = foot[(i + 1) % 4]!
      b.strip(p, q, (one) => high(one) - DEEP, (one) => high(one) + up, material, [q[1] - p[1], p[0] - q[0]]) // prettier-ignore
    }
    b.level(foot, (one) => high(one) + up, winter ? lib.get(SNOW) : material)
  }
}

const HEDGE = { high: 1.15, wide: 0.62, piece: 0.5 }
const LEAVES = '#7d9f5c'

/** Leaves cut to a hedge: a rounded bank with an uneven skin. */
function hedge({ b, lib, high, winter }: Site, line: P2[], color = LEAVES): void {
  const leaves = lib.get(`grass:${color}`)
  const [half, top] = [HEDGE.wide / 2, HEDGE.high]
  // Across it, from its left foot over the top to its right foot.
  const skin: P2[] = [[-half, -DEEP], [-half * 1.08, top * 0.45], [-half * 0.86, top * 0.88], [0, top], [half * 0.86, top * 0.88], [half * 1.08, top * 0.45], [half, -DEEP]] // prettier-ignore
  const around = skin.reduce<number[]>((sum, [x, y], k) => [...sum, k ? sum[k - 1]! + Math.hypot(x - skin[k - 1]![0], y - skin[k - 1]![1]) : 0], []) // prettier-ignore
  const pieces = [...stretches(line, HEDGE.piece)]
  const directions = pieces.map(({ a, b: c }) => ahead(a, c).left)
  const ring = (i: number): V3[] => {
    const at = pieces[i]?.a ?? pieces.at(-1)!.b
    const [one, other] = [directions[i - 1] ?? directions[i]!, directions[i] ?? directions[i - 1]!]
    // At a corner wider, so that it keeps its thickness.
    const middle: P2 = [one[0] + other[0], one[1] + other[1]]
    const by = 2 / Math.max(1, middle[0] * middle[0] + middle[1] * middle[1])
    return skin.map(([aside, up], k) => {
      const rough = (name: string) => chance('hedge', Math.round(at[0] * 100), Math.round(at[1] * 100), k, name) - 0.5
      const p = off(at, middle, -aside * by * (1 + 0.18 * rough('aside')))
      return [p[0], p[1], high(at) + up + (k && k < skin.length - 1 ? 0.12 * rough('up') : 0)]
    })
  }
  const rings = Array.from({ length: pieces.length + 1 }, (_, i) => ring(i))
  for (const [i, { a, b: c, run }] of pieces.entries()) {
    const [from, to, left] = [rings[i]!, rings[i + 1]!, directions[i]!]
    const end = run + Math.hypot(c[0] - a[0], c[1] - a[1])
    for (let k = 1; k < skin.length; k++) {
      const isTop = k === 3 || k === 4
      const uvs: P2[] = [[run, around[k - 1]!], [end, around[k - 1]!], [end, around[k]!], [run, around[k]!]] // prettier-ignore
      const side = k < 4 ? 1 : -1
      b.face([from[k - 1]!, to[k - 1]!, to[k]!, from[k]!], uvs, winter && isTop ? lib.get(SNOW) : leaves, [left[0] * side, left[1] * side, isTop ? 2 : 0.2]) // prettier-ignore
    }
  }
  for (const [end, { a, b: c }, by] of [
    [rings[0]!, pieces[0]!, -1],
    [rings.at(-1)!, pieces.at(-1)!, 1],
  ] as const) {
    const { to } = ahead(a, c)
    b.face(end, skin, leaves, [to[0] * by, to[1] * by, 0])
  }
}

const WALL = { high: 0.78, wide: 0.36, cap: 0.62 }
const STONES = ['#a39a88', '#b3aa97', '#8f8778', '#a8a192']

/** Stones on each other without mortar, with large flat ones on top. */
function wall(site: Site, line: P2[], color: string | undefined): void {
  const { b, lib, high, winter } = site
  const stone = lib.get(color ? `stone:${color}` : 'stone')
  const pieces = [...stretches(line, WALL.cap)]
  for (const [i, { a, b: c, run }] of pieces.entries()) {
    const { to, left } = ahead(a, c)
    const long = Math.hypot(c[0] - a[0], c[1] - a[1])
    for (const side of [1, -1]) {
      const [p, q] = [a, c].map((one) => off(one, left, (side * WALL.wide) / 2)) as [P2, P2]
      const points: V3[] = [[...p, high(a) - DEEP], [...q, high(c) - DEEP], [...q, high(c) + WALL.high], [...p, high(a) + WALL.high]] // prettier-ignore
      const uvs: P2[] = [[run, -DEEP], [run + long, -DEEP], [run + long, WALL.high], [run, WALL.high]] // prettier-ignore
      b.face(points, uvs, stone, [left[0] * side, left[1] * side, 0])
    }
    const roll = (name: string) => chance('stone', Math.round(a[0] * 100), Math.round(a[1] * 100), name)
    const middle: P2 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]
    const ends = i === 0 || i === pieces.length - 1 ? 0.04 : 0
    post(site, middle, to, [long - 0.02 + ends, WALL.wide + 0.06 + 0.07 * roll('wide')], [high(middle) + WALL.high - 0.04, high(middle) + WALL.high + 0.06 + 0.07 * roll('high')], winter ? SNOW : STONES[Math.floor(roll('color') * STONES.length)]!) // prettier-ignore
  }
  for (const [at, one] of [
    [line[0]!, pieces[0]!],
    [line.at(-1)!, pieces.at(-1)!],
  ] as const) {
    const { to } = ahead(one.a, one.b)
    post(site, at, to, [0.06, WALL.wide], [high(at) - DEEP, high(at) + WALL.high], STONES[0]!)
  }
}

/** Between two posts, half open to the house. */
function gate(site: Site, { at, rotation, half }: Box, color: string): void {
  const { high } = site
  const turn = (rotation * Math.PI) / 180
  const to: P2 = [Math.cos(turn), Math.sin(turn)]
  const ends = [-1, 1].map((side) => off(at, to, side * (half[0] + 0.05)))
  for (const end of ends) post(site, end, to, [0.12, 0.12], [high(end) - DEEP, high(end) + 1.2], color)
  const opened = turn + 1.2
  const [hinge, leaf]: [P2, P2] = [off(at, to, -half[0]), [Math.cos(opened), Math.sin(opened)]]
  const tip = off(hinge, leaf, 2 * half[0] - 0.06)
  const [from, end]: V3[] = [
    [...hinge, high(hinge) + 0.02],
    [...tip, high(hinge) + 0.02],
  ]
  for (const up of [0.24, 0.68])
    rail(site, [from![0], from![1], from![2] + up], [end![0], end![1], end![2] + up], 0.035, 0.07, color)
  pickets(site, from!, end!, Math.round((2 * half[0]) / 0.15), 0.9, color)
}

/** Strips side by side, each as high as what grows on it. */
export function land(site: Site, field: Pick<Field, 'strips' | keyof Box>): void {
  const [w, d] = field.half
  const wide = (2 * w) / field.strips.length
  for (const [i, { surface, high }] of field.strips.entries()) {
    const x = -w + (i + 0.5) * wide
    const strip = { at: onPlan(field, [x, 0]), rotation: field.rotation, half: [wide / 2, d] as P2 }
    slab(site, corners(strip), high, surface)
  }
}

/** A path in a soft bend, through a park. */
function winding(site: Site, line: P2[], wide: number): void {
  const edge = line.map((p, i): [P2, P2] => {
    const { left } = ahead(line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!)
    return [off(p, left, wide / 2), off(p, left, -wide / 2)]
  })
  const { path } = groundSurfaces(site.grown.ground)
  for (const [i, [left, right]] of edge.entries()) {
    const last = edge[i - 1]
    if (last) slab(site, [last[1], right, left, last[0]], 0.05, path)
  }
}

/** Wood of a gate where the border itself has none. */
const GATE = '#efe9dc'
function garden(site: Site, { path, border, gate: own, bed }: Garden): void {
  if (path) {
    const { line, wide } = path
    if (line.length > 3) winding(site, line, wide)
    else
      for (const [i, b] of line.entries()) {
        const a = line[i - 1]
        if (!a) continue
        const { to, left } = ahead(a, b)
        // At a corner the second piece begins where the first one is as wide.
        const start = i > 1 ? off(a, to, -wide / 2) : a
        const end = i < line.length - 1 ? off(b, to, -wide / 2) : b
        if (Math.hypot(end[0] - start[0], end[1] - start[1]) < 0.05) continue
        slab(site, [off(start, left, -wide / 2), off(end, left, -wide / 2), off(end, left, wide / 2), off(start, left, wide / 2)], 0.05, groundSurfaces(site.grown.ground).path) // prettier-ignore
      }
  }
  for (const line of border?.lines ?? []) {
    if (border!.kind === 'hedge') hedge(site, line, border!.color)
    else if (border!.kind === 'wall') wall(site, line, border!.color)
    else fence(site, line, border!.color ?? GATE)
  }
  if (own) gate(site, own, border?.kind === 'fence' && border.color ? border.color : GATE)
  if (bed) land(site, bed)
}

/** Stones on which lamps and posts beside a way stand: the ground is a little lower there. */
function footings(site: Site): void {
  const { grown, high } = site
  const { pieces, things } = grown.outside!
  for (const { at: middle, piece, height, rotation } of things) {
    const [west, south, east, north] = footOf((Object.hasOwn(pieces, piece) && pieces[piece]?.parts) || [])
    const small = Math.max(east - west, north - south) / 2 + 0.05
    const at = onPlan({ at: middle, rotation }, [(west + east) / 2, (south + north) / 2])
    // What stands on the paving needs none.
    if (small > 0.4 || height - high(at) > 0.05) continue
    const turn = (rotation * Math.PI) / 180
    post(site, at, [Math.cos(turn), Math.sin(turn)], [2 * small, 2 * small], [height - DEEP, height + 0.03], '#a7a093')
  }
}

/** All that follows the ground, as it lies in the place. */
export function* gardensAndFields(grown: Grown, lib: Materials): Steps<THREE.Group> {
  const { outside, regions } = grown
  if (regions) grown = { ...grown, regions: undefined }
  const b = new Builder()
  const site = siteOf(b, grown, lib)
  if (isGraded(grown.ways)) terraces(b, grown, lib)
  for (const { outline, is } of grown.layout?.open ?? []) {
    if (is === 'green') continue
    const material = lib.get(groundSurfaces(grown.ground).square)
    const triangles = THREE.ShapeUtils.triangulateShape(
      outline.map(([x, y]) => new THREE.Vector2(x, y)),
      [],
    )
    for (const triangle of triangles)
      drape(
        site,
        triangle.map((i) => outline[i]!),
        SQUARE,
        material,
      )
  }
  for (const front of grown.fronts ?? [])
    if (!front.levels) slab(site, corners(front), PAVED, groundSurfaces(grown.ground).square)
  if (outside) footings(site)
  for (const one of outside?.gardens ?? []) {
    garden(site, one)
    yield
  }
  for (const one of outside?.fields ?? []) {
    land(site, one)
    for (const line of one.hedges ?? []) hedge(site, line)
    yield
  }
  const group = b.group('outside', 'outside')
  if (regions || grown.paving)
    yield* cutSurfaces(
      regions ?? [],
      (group.children as THREE.Mesh[]).map((m) => m.geometry),
      grown.paving,
    )
  return group
}
