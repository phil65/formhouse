/** The garden: ground, paths and terraces. */
import type * as THREE from 'three'
import { stairOpenings } from '../house/place.js'
import { bounds, floorElevation } from '../house/plan.js'
import type { P2 } from '../house/schema.js'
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
import { footprintOf } from './walls.js'

/** How far the ground reaches beyond the plot. */
const SURROUNDINGS = 90

/**
 * What of the rooms and outer walls of storeys half in the ground is at this height: nothing of the garden goes
 * through there. Where no storey and no roof is over a room, the ground stays on it like a lid.
 */
function sunken(context: Context, z: number): P2[][] {
  const { house } = context
  return house.floors.flatMap((floor, index) => {
    const { elevation, ceiling, above } = floorContext(context, index)
    if (elevation >= 0 || z <= elevation || z >= ceiling) return []
    const lids = [
      ...(above?.rooms ?? []).flatMap((room) => convexParts(room.outline)),
      ...house.roofs.map((roof) => rectOutline(roof.rect)),
    ]
    const rooms = floor.rooms.filter((room) => !room.open).flatMap((room) => convexParts(room.outline))
    return [
      ...rooms.flatMap((part) => lids.map((lid) => clipAll(part, edges(lid)))).filter((part) => part.length),
      ...floor.walls.filter((wall) => wall.exterior).flatMap((wall) => convexParts(footprintOf(floor.walls, wall))),
    ]
  })
}

export function buildGround(context: Context): THREE.Group {
  const { house, lib, winter } = context
  const b = new Builder()
  const [w, s, e, n] = house.scene.plot
  const r = SURROUNDINGS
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
  for (const part of parts) b.level(part, 0, lib.get(winter ? 'snow' : house.scene.ground))
  const group = b.group('ground', 'ground')
  for (const child of group.children) child.castShadow = false
  return group
}

export function buildZones(context: Context): THREE.Group[] {
  const { house, lib, winter } = context
  const first = house.floors.find((floor) => floorElevation(house, floor.id) > 0)
  const surface = first ? floorElevation(house, first.id) : Infinity
  return house.scene.zones.map((zone, i) => {
    const b = new Builder()
    const material = lib.get(zone.surface)
    // A step apart each, so that overlapping ones never flicker.
    const z = (zone.elevation ?? 0.012) + i * 0.004
    const outline = counterClockwise(zone.outline)
    let parts = convexParts(outline)
    if (first && z > surface - 0.03) {
      // A terrace as high as the floor ends at the house.
      for (const room of first.rooms) {
        for (const part of convexParts(room.outline)) parts = subtractEach(parts, edges(part))
      }
    }
    for (const hole of sunken(context, z)) parts = subtractEach(parts, edges(hole))
    for (const part of parts) b.level(part, z, material)
    outline.forEach((p, k) => {
      const q = outline[(k + 1) % outline.length]!
      b.strip(p, q, -0.05, z, material, [q[1] - p[1], p[0] - q[0]])
    })
    const group = b.group(zone.id, 'zone')
    if (winter && z < 0.05) addAll(group, drifts(outline, z, lib.get('snow')))
    if (z < 0.05) for (const child of group.children) child.castShadow = false
    return group
  })
}

/** Snow shovelled to the edges of a path. */
function drifts(outline: P2[], z: number, snow: THREE.Material): THREE.Mesh[] {
  const b = new Builder()
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length]!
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
