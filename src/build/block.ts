/** The rest of the building a flat is in: pale and plain, so that the flat stands out. */
import type * as THREE from 'three'
import { buildingRect, buildingTop, flatTop, storeyAbove, storeyHeight } from '../house/building.js'
import { area, floorElevation, groundFloor, wallLength, wallPoint } from '../house/plan.js'
import { roofAt } from '../house/roof.js'
import { PLINTH, SLAB } from '../house/schema.js'
import type { P2, Wall } from '../house/schema.js'
import type { Context } from './context.js'
import { inRect, TRIM } from './context.js'
import {
  box,
  Builder,
  convexParts,
  counterClockwise,
  edges,
  type Frame,
  plate,
  rect,
  subtractEach,
} from './geometry.js'

const PALE = 'plaster:#dcd8cf'
const WINDOW = { width: 1.1, height: 1.3, sill: 0.9 }

/** A wall with its ends, as a polygon. */
function thick(wall: Wall): P2[] {
  const h = wall.thickness / 2
  const l = wallLength(wall)
  return counterClockwise([
    wallPoint(wall, -h, h),
    wallPoint(wall, -h, -h),
    wallPoint(wall, l + h, -h),
    wallPoint(wall, l + h, h),
  ])
}

export function buildBlock(context: Context): THREE.Group {
  const { house, view, lib, winter, lit } = context
  const b = new Builder()
  // Not something of the house one can pick.
  const done = () => b.group('building', 'ground')
  const outline = buildingRect(house)
  if (!house.building || !outline) return done()
  const [w, s, e, n] = outline
  const material = lib.get(house.building.surface ?? PALE)
  const corners = rect(w, s, e, n)
  const height = storeyHeight(house)
  const shown = house.floors.findIndex((floor) => floor.id === view)
  // A cellar is looked at without what stands on it.
  if (shown >= 0 && floorElevation(house, view) < 0) return done()
  const first = groundFloor(house)!
  let seed = 0

  /** Windows in one storey of a piece of the outer wall. */
  const windows = (p: P2, q: P2, floor: number, free: (at: P2) => number, door = false) => {
    const length = Math.hypot(q[0] - p[0], q[1] - p[1])
    const [dx, dy] = [(q[0] - p[0]) / length, (q[1] - p[1]) / length]
    // The corners run counter-clockwise: outside is on the right.
    const frame: Frame = { origin: [...p, floor], a: [dx, dy, 0], b: [0, 0, 1], c: [dy, -dx, 0] }
    const count = Math.floor((length - 0.8) / 2.9)
    for (let i = 0; i < count; i++) {
      const at = ((i + 0.5) * length) / count
      const { width, height: tall, sill } = WINDOW
      const lit1 = (Math.imul(++seed, 2654435761) >>> 28) % 3 === 0
      const entrance = door && i === Math.floor(count / 2)
      const [x0, x1, z0, z1] = [at - width / 2, at + width / 2, entrance ? 0 : sill, sill + tall]
      if ([x0, x1].some((x) => free([p[0] + dx * x, p[1] + dy * x]) < floor + z1 + 0.15)) continue
      plate(b, frame, rect(x0, z0, x1, z1), 0, 0.035, lib.get(entrance ? 'wood' : TRIM))
      if (entrance) continue
      const pane = lit ? (lit1 ? lib.glow('#ffb765', 0.55) : lib.get('#3d434c')) : lib.get('#8fa6b2')
      const middle = (x0 + x1) / 2
      for (const [a0, a1] of [
        [x0 + 0.06, middle - 0.03],
        [middle + 0.03, x1 - 0.06],
      ] as const) {
        plate(b, frame, rect(a0, z0 + 0.06, a1, z1 - 0.06), 0.03, 0.045, pane)
      }
    }
  }
  const sides = corners.map((p, i) => [p, corners[(i + 1) % 4]!] as const)
  const band = (low: number, high: number, floors: number[]) => {
    for (const [p, q] of sides) {
      b.strip(p, q, low, high, material, [q[1] - p[1], p[0] - q[0]])
      for (const floor of floors) windows(p, q, floor, () => high, p === corners[0] && floor === PLINTH)
    }
    // Where one storey ends and the next begins.
    for (const floor of floors) {
      if (floor > PLINTH + 0.01) box(b, [w - 0.03, s - 0.03, e + 0.03, n + 0.03], floor - 0.14, floor - 0.04, material)
    }
  }

  // Below the flat.
  const base = floorElevation(house, first.id)
  const under = Array.from({ length: Math.max(0, Math.round((base - PLINTH) / height)) }, (_, i) => PLINTH + i * height)
  const top = base - 0.02
  if (under.length) band(-0.1, top, under)
  b.level(corners, under.length ? top : 0.02, material)

  // Beside it: the neighbours, on the same storeys.
  house.floors.forEach((floor, index) => {
    // Cut open, one only sees the flat.
    if ((shown >= 0 && index >= shown) || floorElevation(house, floor.id) < 0) return
    const low = under.length || floor !== first ? floorElevation(house, floor.id) - 0.02 : -0.1
    const next = house.floors[index + 1]
    const high = next ? floorElevation(house, next.id) - 0.02 : flatTop(house)
    const attic = !next && house.roofs.length > 0
    const reach = (p: P2) => (attic ? Math.min(roofAt(house, ...p) ?? high, 1e3) : high)
    const open = floor.rooms.filter((room) => room.open)
    let parts: P2[][] = [corners]
    for (const taken of [...floor.rooms.flatMap((room) => convexParts(room.outline)), ...floor.walls.map(thick)])
      parts = subtractEach(parts, edges(taken))
    for (const part of parts) {
      if (area(part) < 0.03) continue
      part.forEach((p, i) => {
        const q = part[(i + 1) % part.length]!
        const length = Math.hypot(q[0] - p[0], q[1] - p[1])
        if (length < 0.02) return
        const out: P2 = [q[1] - p[1], p[0] - q[0]]
        const beyond: P2 = [(p[0] + q[0]) / 2 + (out[0] / length) * 0.03, (p[1] + q[1]) / 2 + (out[1] / length) * 0.03]
        // Not between two pieces of the same neighbour.
        if (parts.some((other) => other !== part && edges(other).every((half) => half(beyond) > 0))) return
        const pieces = attic ? 8 : 1
        const at = (t: number): P2 => [p[0] + ((q[0] - p[0]) * t) / pieces, p[1] + ((q[1] - p[1]) * t) / pieces]
        for (let k = 0; k < pieces; k++) b.strip(at(k), at(k + 1), low, reach, material, out)
        if (!inRect(beyond, outline, -0.001) && length > 2) windows(p, q, floorElevation(house, floor.id), reach)
      })
      if (open.length) b.level(part, low + 0.03, material)
    }
  })
  if (shown >= 0) return done()

  // Above it, up to a flat roof, unless the flat has a roof over it.
  const ceiling = flatTop(house)
  const storeys = house.building.storeys - storeyAbove(house)
  const end = buildingTop(house)
  if (house.roofs.length && storeys <= 0) return done()
  // A little above the flat's own ceiling.
  b.level(corners, ceiling + 0.02, material, false)
  band(
    ceiling,
    end,
    Array.from({ length: Math.max(0, storeys) }, (_, i) => ceiling + SLAB + i * height),
  )
  if (house.roofs.length) return done()
  b.level(corners, end, lib.get(winter ? 'snow' : '#8d8b86'))
  for (const [x0, y0, x1, y1] of [
    [w - 0.05, s - 0.05, e + 0.05, s + 0.2],
    [w - 0.05, n - 0.2, e + 0.05, n + 0.05],
    [w - 0.05, s + 0.2, w + 0.2, n - 0.2],
    [e - 0.2, s + 0.2, e + 0.05, n - 0.2],
  ] as const) {
    box(b, [x0, y0, x1, y1], end - 0.05, end + 0.3, material)
  }
  return done()
}
