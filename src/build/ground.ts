/** The garden: ground, paths and terraces. */
import type * as THREE from 'three'
import { buildingRect, isUpstairs } from '../house/building.js'
import { expanseOf, radiusOf, sightOf } from '../house/expanse.js'
import { stairOpenings } from '../house/place.js'
import { bounds, floorElevation } from '../house/plan.js'
import type { P2, Zone } from '../house/schema.js'
import type { Context } from './context.js'
import { floorContext } from './context.js'
import {
  addAll,
  Builder,
  clipAll,
  convexParts,
  counterClockwise,
  edges,
  rect,
  rectOutline,
  subtractEach,
} from './geometry.js'
import type { Materials } from './types.js'
import { footprintOf } from './walls.js'

/** How far the ground reaches beyond the plot at least. */
const SURROUNDINGS = 90

/**
 * What of the rooms and outer walls of storeys half in the ground is at this height: nothing of the garden goes
 * through there. Where no storey and no roof is over a room, the ground stays on it like a lid.
 */
export function sunken(context: Context, z: number): P2[][] {
  const { house } = context
  // Other people's storeys are over the cellar of a flat upstairs.
  const block = isUpstairs(house) ? buildingRect(house) : undefined
  return house.floors.flatMap((floor, index) => {
    const { elevation, ceiling, above } = floorContext(context, index)
    if (elevation >= 0 || z <= elevation || z >= ceiling) return []
    const lids = [
      ...(above?.rooms ?? []).flatMap((room) => convexParts(room.outline)),
      ...house.roofs.map((roof) => rectOutline(roof.rect)),
      ...(block ? [rectOutline(block)] : []),
    ]
    const rooms = floor.rooms.filter((room) => !room.open).flatMap((room) => convexParts(room.outline))
    return [
      ...rooms.flatMap((part) => lids.map((lid) => clipAll(part, edges(lid)))).filter((part) => part.length),
      ...floor.walls.filter((wall) => wall.exterior).flatMap((wall) => convexParts(footprintOf(floor.walls, wall))),
    ]
  })
}

/** An area lies so high above the ground, and the next one on it so much higher. */
const [HAIR, STEP] = [0.012, 0.004]
/** Of areas that are meant to be as high as each other the later one is on top. */
const LEVEL = 0.02
/** Farther apart than this the card can tell them apart in every picture. */
const APART = 0.3

interface Layers {
  /** The height of each area. */
  heights: number[]
  /** So many layers lie on each of them. */
  over: number[]
  /** And on the ground itself. */
  ground: number
}

/** Areas that share no more than such a strip lie beside each other: the pieces of a way, as they are rounded. */
const SEAM = 0.01

/** Whether a line along an edge of `a` has all of `b` beyond it, but for a seam. */
const apart = (a: P2[], b: P2[]) => edges(a).some((inside) => b.every((point) => inside(point) <= SEAM))

/**
 * How the areas lie on each other. Only what overlaps counts, not what has a common corner of its box, as the pieces
 * of a round way do: so they stay flat, however many there are, and none is put farther behind than it has to be.
 */
export function layersOf(zones: readonly Zone[]): Layers {
  const boxes = zones.map(({ outline }) => bounds(outline))
  const parts: P2[][][] = []
  const partsOf = (i: number) => (parts[i] ??= convexParts(zones[i]!.outline))
  const known = new Map<number, boolean>()
  const overlap = (i: number, j: number) => {
    const [a, b] = [boxes[i]!, boxes[j]!]
    if (a[0] >= b[2] || b[0] >= a[2] || a[1] >= b[3] || b[1] >= a[3]) return false
    const pair = Math.min(i, j) * zones.length + Math.max(i, j)
    let found = known.get(pair)
    if (found === undefined) {
      found = partsOf(i).some((one) => partsOf(j).some((other) => !apart(one, other) && !apart(other, one)))
      known.set(pair, found)
    }
    return found
  }
  const own = zones.map(({ elevation }) => elevation ?? HAIR)
  const heights: number[] = []
  for (const [i, z] of own.entries()) {
    // Also what is meant to be lower: many of those on each other may have got higher than this one.
    const below = heights.filter((_, j) => own[j]! - z < LEVEL && overlap(i, j))
    heights.push(Math.max(z, ...below.map((low) => low + STEP)))
  }
  const over = zones.map(() => 0)
  const beneath = (z: number, top: number) => over[top]! + (heights[top]! - z < APART ? 1 : 0)
  // From the top down.
  for (const i of [...zones.keys()].sort((a, b) => heights[b]! - heights[a]! || b - a)) {
    const z = heights[i]!
    const isOver = (j: number) => heights[j]! > z || (heights[j] === z && j > i)
    const above = [...zones.keys()].filter((j) => isOver(j) && overlap(i, j))
    over[i] = Math.max(0, ...above.map((j) => beneath(z, j)))
  }
  return { heights, over, ground: Math.max(0, ...zones.map((_, j) => beneath(0, j))) }
}

const under = (lib: Materials, surface: string, layers: number) => lib.under?.(surface, layers) ?? lib.get(surface)

export function buildGround(context: Context): THREE.Group {
  const { house, lib, winter } = context
  const b = new Builder()
  const expanse = expanseOf(house)
  const [w, s, e, n] = expanse.rect
  // Of a large place one doesn't see the end of the ground: there is haze over it.
  const r = Math.max(SURROUNDINGS, sightOf(radiusOf(expanse)) - 2 * SURROUNDINGS)
  // Down the stairs one looks into the cellar, not onto grass.
  const first = house.floors.findIndex((floor) => floorElevation(house, floor.id) >= 0)
  let parts = [rect(w - r, s - r, e + r, n + r)]
  const rooms = sunken(context, 0)
  if (rooms.length) {
    // In small pieces only around the house, not out to the horizon.
    const near = rect(...bounds(rooms.flat()))
    parts = [...subtractEach(parts, edges(near)), near]
  }
  for (const hole of [...rooms, ...stairOpenings(house, first)]) parts = subtractEach(parts, edges(hole))
  const material = under(lib, winter ? 'snow' : house.scene.ground, layersOf(house.scene.zones).ground)
  for (const part of parts) b.level(part, 0, material)
  const group = b.group('ground', 'ground')
  for (const child of group.children) child.castShadow = false
  return group
}

export function buildZones(context: Context): THREE.Group[] {
  const { house, lib, winter } = context
  const first = house.floors.find((floor) => floorElevation(house, floor.id) > 0)
  const surface = first ? floorElevation(house, first.id) : Infinity
  const { heights, over } = layersOf(house.scene.zones)
  return house.scene.zones.map((zone, i) => {
    const b = new Builder()
    const material = under(lib, zone.surface, over[i]!)
    const z = heights[i]!
    const outline = counterClockwise(zone.outline)
    let parts = convexParts(outline)
    if (first && z > surface - 0.03) {
      // A terrace as high as the floor ends at the house.
      for (const room of first.rooms) {
        for (const part of convexParts(room.outline)) parts = subtractEach(parts, edges(part))
      }
    }
    const holes = sunken(context, z)
    for (const hole of holes) parts = subtractEach(parts, edges(hole))
    for (const part of parts) b.level(part, z, material)
    // Its sides may go past a storey that is half in the ground and on above it.
    const ceilings = house.floors.map((_, index) => floorContext(context, index).ceiling)
    const levels = [-0.05, ...ceilings.filter((at) => at > -0.05 && at < z).sort((a, b) => a - b), z]
    for (const [i, high] of levels.slice(1).entries()) {
      const low = levels[i]!
      const beside = sunken(context, (low + high) / 2)
      outline.forEach((p, k) => {
        const q = outline[(k + 1) % outline.length]!
        for (const [from, to] of besides(p, q, [-0.01, 0.01], beside))
          b.strip(from, to, low, high, material, [q[1] - p[1], p[0] - q[0]])
      })
    }
    const group = b.group(zone.id, 'zone')
    if (winter && z < 0.05) addAll(group, drifts(outline, z, lib.get('snow'), holes))
    if (z < 0.05) for (const child of group.children) child.castShadow = false
    return group
  })
}

/** What is left of an edge where none of the holes is beside it, from so far to so far to its right. */
function besides(p: P2, q: P2, [near, far]: [number, number], holes: P2[][]): [P2, P2][] {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1])
  if (!holes.length || l < 1e-6) return [[p, q]]
  const [dx, dy] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]
  const at = (s: number, out = 0): P2 => [p[0] + dx * s + dy * out, p[1] + dy * s - dx * out]
  let left: [number, number][] = [[0, l]]
  for (const hole of holes) {
    const there = clipAll([at(0, near), at(l, near), at(l, far), at(0, far)], edges(hole))
    if (there.length < 3) continue
    const along = there.map(([x, y]) => (x - p[0]) * dx + (y - p[1]) * dy)
    const [from, to] = [Math.min(...along), Math.max(...along)]
    left = left.flatMap(([a, b]): [number, number][] => [
      [a, Math.min(b, from)],
      [Math.max(a, to), b],
    ])
    left = left.filter(([a, b]) => b - a > 0.01)
  }
  return left.map(([a, b]) => [at(a), at(b)])
}

/** Snow shovelled to the edges of a path; not into rooms that are half in the ground. */
function drifts(outline: P2[], z: number, snow: THREE.Material, holes: P2[][]): THREE.Mesh[] {
  const b = new Builder()
  const pieces = outline.flatMap((p, i) => besides(p, outline[(i + 1) % outline.length]!, [-0.05, 0.6], holes))
  pieces.forEach(([p, q]) => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1])
    if (l < 0.3) return
    const n: P2 = [(q[1] - p[1]) / l, (p[0] - q[0]) / l]
    const at = (s: P2, out: number, up: number): [number, number, number] => [s[0] + n[0] * out, s[1] + n[1] * out, up]
    for (const [o0, z0, o1, z1] of [
      [-0.05, z, 0.03, z + 0.05],
      [0.03, z + 0.05, 0.25, z + 0.04],
      [0.25, z + 0.04, 0.6, 0],
    ] as const) {
      b.face(
        [at(p, o0, z0), at(q, o0, z0), at(q, o1, z1), at(p, o1, z1)],
        [
          [0, o0],
          [l, o0],
          [l, o1],
          [0, o1],
        ],
        snow,
        [0, 0, 1],
      )
    }
  })
  return b.meshes()
}
