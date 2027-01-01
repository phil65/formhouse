/** The grass of a place: where it grows between ways, houses and gardens, its blades, and what of it grows over the edges of ways. */
import * as THREE from 'three'
import type { P2 } from '../../house/schema.js'
import { splitSurface } from '../../house/surface.js'
import { corners, onPlan } from '../../scenery/box.js'
import { isRoad } from '../../scenery/paved.js'
import { isGraded } from '../../scenery/grades.js'
import { BEYOND, heightAt } from '../../scenery/ground.js'
import { groundSurfaces, patchesOf } from '../../scenery/kinds.js'
import type { Block, Box, Grown, GrownHouse } from '../../scenery/schema.js'
import { drawnLine, drawnWidth, laneBoxes, SQUARE } from '../../scenery/stand.js'
import type { Steps } from '../../steps.js'
import { texelSteps } from '../blades.js'
import { bladesOf, deepAt, GrassField, Hem, hemOf, isGrass, JOINT, standing, type Stitch, WALL } from '../lawn.js'
import type { Materials } from '../types.js'
import { cutSurfaces } from './cut.js'
import { ACROSS, coverOf, lieOf, pavedIn, rowsOf } from './land.js'
import { housesOf, isWinter } from './winter.js'
import { QUAY } from '../../scenery/water/body.js'

/** Metres from one value of the field to the next, and how many there are along a side at most. */
const CELL = 0.25
const MOST = 1536
/** Metres beyond the edge of a place, and beyond the last of its houses and lots, up to which there are blades. */
const MORE = 30
/** Metres between the points along the edge of a way, and so high above it. */
const STITCH = 0.25
const LIFT = 0.012

/** What a place makes once, and the next version of it may take again. */
export interface Meadow {
  field: GrassField
  hem?: THREE.BufferGeometry | undefined
}

/** All without grass: areas, and lines that are so wide to each side. */
interface Bare {
  areas: [outline: P2[], wider: number][]
  lines: [line: P2[], half: number][]
}

const box = (at: P2, half: P2): Box => ({ at, rotation: 0, half })

/** What of a block one walks on. */
function pavements({ at: [x, y], half: [w, d], walk }: Block): Box[] {
  if (Math.min(w, d) <= walk) return [box([x, y], [w, d])]
  const [aside, ahead] = [w - walk / 2, d - walk / 2]
  return [
    ...[-1, 1].map((side) => box([x, y + side * ahead], [w, walk / 2])),
    ...[-1, 1].map((side) => box([x + side * aside, y], [walk / 2, d])),
  ]
}

/** The walls of a house, and its terraces and yards, where it stands in the place. */
function groundsOf(one: GrownHouse, lib: Materials): Bare['areas'] {
  const { house, walls } = one
  const [x, y] = [(walls[0] + walls[2]) / 2, (walls[1] + walls[3]) / 2]
  const there = (outline: P2[]) => outline.map((p) => onPlan(one, [p[0] - x, p[1] - y]))
  return [
    ...standing({ house, lib, view: 'outside', winter: false }).map((outline): [P2[], number] => [
      there(outline),
      WALL,
    ]),
    ...house.scene.zones
      .filter(({ surface }) => !isGrass(lib, surface))
      .map(({ outline }): [P2[], number] => [there(outline), JOINT]),
  ]
}

function* bareOf(grown: Grown, lib: Materials): Steps<Bare> {
  const { city, ways, square, outside } = grown
  const areas: Bare['areas'] = [[square, WALL]]
  for (const { outline, is } of grown.layout?.open.slice(1) ?? []) if (is !== 'green') areas.push([outline, WALL])
  // A quay is wider than the half metre that the grass field samples around an area.
  const banks: Bare['lines'] = []
  for (const { kind, outline } of grown.water?.waters ?? []) {
    if (kind !== 'canal') continue
    areas.push([outline, 0])
    banks.push([[...outline, outline[0]!], QUAY.wide])
  }
  for (const site of grown.layout?.sites ?? []) areas.push([corners(site), WALL])
  for (const region of grown.regions ?? []) for (const piece of region.pieces) areas.push([piece, WALL])
  for (const piece of grown.paving?.pieces ?? []) areas.push([piece.outline, JOINT])
  for (const one of housesOf(grown)) {
    areas.push(...groundsOf(one, lib))
    yield
  }
  const { lanes = [], walks = [], lots = [] } = city?.outskirts ?? {}
  const boxes = [
    ...(grown.fronts ?? []),
    ...(city?.blocks ?? []).flatMap(pavements),
    ...lanes.flatMap(laneBoxes),
    ...walks,
    ...lots.flatMap((lot) => [...(lot.paved ?? []), ...(lot.strips ? [lot] : [])]),
    ...(outside?.gardens ?? []).flatMap(({ bed }) => bed ?? []),
    ...(outside?.fields ?? []),
  ]
  for (const one of boxes) areas.push([corners(one), JOINT])
  const paths = (outside?.gardens ?? []).flatMap(({ path }) => path ?? [])
  return {
    areas,
    lines: [
      ...banks,
      ...ways
        .filter((way) => !grown.paving || !isRoad(grown, way))
        .map((way): [P2[], number] => [drawnLine(way), drawnWidth(grown, way) / 2]),
      ...paths.map(({ line, wide }): [P2[], number] => [line, wide / 2]),
    ],
  }
}

function* fieldOf({ ground: { size } }: Grown, { areas, lines }: Bare): Steps<GrassField> {
  const last = areas.reduce((most, [outline]) => Math.max(most, ...outline.flat().map(Math.abs)), size / 2)
  const half = Math.min(last + MORE, size / 2 + BEYOND.at(-1)!)
  const field = new GrassField([-half, -half, half, half], true, Math.max(CELL, (2 * half) / MOST), false)
  yield
  for (const [i, [outline, wider]] of areas.entries()) {
    field.lay(outline, undefined, wider)
    if (i % 20 === 19) yield
  }
  for (const [line, wide] of lines)
    for (let i = 1; i < line.length; i++) {
      field.layLine([line[i - 1]!, line[i]!], wide)
      yield
    }
  field.texels = yield* texelSteps(field)
  return field
}

/** Where grass grows on a way or the square from beside it: a city has kerbs there. */
function* hemsOf(grown: Grown, field: GrassField): Steps<THREE.BufferGeometry | undefined> {
  if (grown.city || isGraded(grown.ways)) return undefined
  const hem = new Hem()
  const half = field.rect[2] - 1
  const cover = patchesOf(grown)
  const sandAt = cover && coverOf(grown, cover)
  const grows = (p: P2) =>
    Math.max(Math.abs(p[0]), Math.abs(p[1])) < half &&
    field.at(p) > 0 &&
    (!sandAt || sandAt([...p, heightAt(grown, p)]) < 0.2)
  /** `foot` is in the ground, from `edge` on it is level. */
  const stitch = (foot: Point, edge: Point): Stitch => {
    const [x, y] = [foot[0] - edge[0], foot[1] - edge[1]]
    const long = Math.sqrt(x * x + y * y)
    const beside = (far: number): P2 => [edge[0] + (x / long) * far, edge[1] + (y / long) * far]
    if (!grows(beside(long + 0.2))) return undefined
    return [
      [[foot[0], foot[1]], foot[2] + LIFT, 1],
      [[edge[0], edge[1]], edge[2] + LIFT, 1],
      [beside(-1.6 * deepAt([edge[0], edge[1]])), edge[2] + LIFT, 0],
    ]
  }
  function* along(feet: Point[], edges: Point[]): Steps {
    const stitches: Stitch[] = []
    for (let i = 1; i < feet.length; i++) {
      const [a, b] = [edges[i - 1]!, edges[i]!]
      const count = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STITCH))
      for (let k = i > 1 ? 1 : 0; k <= count; k++)
        stitches.push(stitch(between(feet[i - 1]!, feet[i]!, k / count), between(edges[i - 1]!, edges[i]!, k / count)))
      if (i % 20 === 0) yield
    }
    hem.sew(stitches)
    yield
  }
  for (const way of grown.ways) {
    if (grown.paving && isRoad(grown, way)) continue
    const { points, gaps } = rowsOf(grown, way)
    yield
    const row = ACROSS.length
    const parts = [0, ...gaps, points.length]
    for (const [i, end] of parts.entries()) {
      const rows = points.slice(parts[i - 1] ?? 0, end)
      const column = (k: number) => rows.filter((_, at) => at % row === k)
      yield* along(column(0), column(1))
      yield* along(column(row - 1), column(row - 2))
    }
    yield
  }
  const rim = [...grown.square, grown.square[0]!]
  const ring = (by: number, z: number) => rim.map(([x, y]): Point => [x * by, y * by, z])
  yield* along(ring(1.01, -0.1), ring(1, SQUARE))
  return hem.geometry()
}

type Point = [x: number, y: number, z: number]
const between = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]

/** Whether the ground of a place or the patches on it are of grass that isn't under snow; `field` is only made again when something is elsewhere. */
export function* meadowSteps(
  grown: Grown,
  lib: Materials,
  ground: THREE.Mesh,
  made: { get(key: string): Meadow | undefined; set(key: string, one: Meadow): void },
): Steps<THREE.Mesh[]> {
  const surfaces = groundSurfaces(grown.ground)
  const surface = [surfaces.ground, surfaces.patches].find((one) => one && splitSurface(one).name === 'grass')
  if (!surface || isWinter(grown) || !lib.blades || !isGrass(lib, surface)) return []
  const isAll = surface === surfaces.ground
  const bare = yield* bareOf(grown, lib)
  // The seed says where the patches are, and what is paved has none around it.
  const key = JSON.stringify([
    grown.seed,
    grown.ground,
    grown.water,
    grown.ways,
    isAll,
    grown.city !== undefined,
    pavedIn(grown),
    bare,
  ])
  let meadow = made.get(key)
  if (!meadow) {
    const field = yield* fieldOf(grown, bare)
    const bareLand = grown.regions ? { ...grown, regions: undefined } : grown
    const hem = isAll ? yield* hemsOf(bareLand, field) : undefined
    if (hem && (grown.regions || grown.paving)) yield* cutSurfaces(grown.regions ?? [], [hem], grown.paving)
    made.set(key, (meadow = { field, hem }))
  }
  const { field, hem } = meadow
  const lie = yield* lieOf(grown, ground, !isAll)
  // From here on without a break: who stops the work there would not get what there is to dispose of.
  const blades = bladesOf(lib.blades(surface, field, lie), field.rect)
  if (!hem || !lib.creeping) return [blades]
  const edges = hemOf(hem.clone(), lib.creeping(surface))
  // After the ground and before water and panes.
  edges.renderOrder = -0.75
  return [edges, blades]
}
