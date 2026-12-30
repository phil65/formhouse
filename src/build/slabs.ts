/** Floors and ceilings of the rooms. */
import * as THREE from 'three'
import { buildingRect } from '../house/building.js'
import { stairOpenings } from '../house/place.js'
import { planeHeight, roofPlanes } from '../house/roof.js'
import type { P2 } from '../house/schema.js'
import { buildBalcony } from './balcony.js'
import type { FloorContext } from './context.js'
import { CEILING, floorContext } from './context.js'
import type { Half } from './geometry.js'
import { Builder, clipAll, convexParts, edges, rectOutline, subtractEach } from './geometry.js'
import { skylightArea } from './roofs.js'

/** What is flat under a roof goes away with it, and with its room. */
export interface Lid {
  roof: string
  room: string
}

export function buildRooms(context: FloorContext): THREE.Group[] {
  const { house, floor, index, elevation, ceiling, above, below, cut, lib, roofs } = context
  const plain = lib.get(CEILING)
  const underside = below ? floorContext(context, index - 1).ceiling : undefined
  return floor.rooms.map((room) => {
    const b = new Builder()
    // The stairs from below come up through a hole.
    const holes = stairOpenings(house, index)
    let slab = [room.outline]
    for (const hole of holes) slab = subtractEach(slab.flatMap(convexParts), edges(hole))
    for (const part of slab) {
      b.level(part, elevation, lib.get(room.floor))
      // The underside of this floor: the ceiling of the rooms below.
      if (underside !== undefined) b.level(part, underside, plain, false)
    }
    if (room.open) {
      const low = underside ?? elevation - (elevation > 0.5 ? 0.2 : 0.05)
      if (underside === undefined) for (const part of slab) b.level(part, low, plain, false)
      buildBalcony(b, lib, floor, room, elevation, low, buildingRect(house))
      return b.group(room.id, 'room')
    }
    // Its sides, where they lie in this room.
    if (underside !== undefined) {
      for (const hole of holes) {
        for (const part of convexParts(room.outline).map((one) => clipAll(one, edges(hole)))) {
          part.forEach((p, i) => {
            const q = part[(i + 1) % part.length]!
            const middle: P2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
            // Not across the hole, where the room is cut in two or ends, nor where the next hole begins.
            const next = holes.some((other) => other !== hole && edges(other).every((half) => half(middle) > -0.001))
            if (!next && edges(hole).some((half) => Math.abs(half(middle)) < 0.001))
              b.strip(p, q, underside, elevation, plain, [p[1] - q[1], q[0] - p[0]])
          })
        }
      }
    }

    // The neighbours above, or the building's flat roof.
    if (cut === undefined && house.building && !above && !house.roofs.length)
      b.level(room.outline, ceiling, plain, false)

    const group = b.group(room.id, 'room')
    // Under a roof: a flat ceiling where the slope is higher than the room. It is by itself, for films: they take a roof off.
    if (cut === undefined) {
      let open = convexParts(room.outline)
      for (const other of above?.rooms ?? []) {
        for (const part of convexParts(other.outline)) open = subtractEach(open, edges(part))
      }
      for (const roof of house.roofs) {
        const under = new Builder()
        const planes = roofPlanes(roof)
        const region: Half[] = [
          ...edges(rectOutline(roof.rect)),
          ...planes.map(
            (plane): Half =>
              (p) =>
                planeHeight(plane, ...p) - ceiling - 0.01,
          ),
        ]
        let flat = open.map((part) => clipAll(part, region)).filter((part) => part.length > 0)
        for (const item of roof.items) {
          if (item.type !== 'skylight' || !flat.length) continue
          const area = skylightArea(roof, item)
          const hole = rectOutline(area)
          const inside = (p: P2) => region.every((half) => half(p) >= 0)
          const centre: P2 = [(area[0] + area[2]) / 2, (area[1] + area[3]) / 2]
          if (!hole.every(inside) || !convexParts(room.outline).some((part) => edges(part).every((h) => h(centre) > 0)))
            continue
          flat = subtractEach(flat, edges(hole))
          // A shaft from the ceiling up to the window.
          hole.forEach((p, i) => {
            const q = hole[(i + 1) % 4]!
            const top = (r: P2) => Math.min(...planes.map((plane) => planeHeight(plane, ...r)))
            under.strip(p, q, ceiling, top, plain, [p[1] - q[1], q[0] - p[0]])
          })
        }
        const shown = roofs.some((r) => r.id === roof.id)
        for (const part of flat) {
          under.level(part, ceiling, plain, false)
          if (!shown) under.level(part, ceiling + 0.02, plain)
        }
        const meshes = under.meshes()
        if (!meshes.length) continue
        const lid = new THREE.Group()
        lid.userData = { lid: { roof: roof.id, room: room.id } satisfies Lid }
        group.add(lid.add(...meshes))
      }
    }
    return group
  })
}
