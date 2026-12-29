/**
 * A house as one sees it from a distance: its outer faces, with doors and windows laid onto the walls and dark panes, a
 * roof in flat slopes, and what stands outside. Some 1,300 triangles instead of 9,000. A house whose shape this is too
 * simple for is built like any other, only without the ground around it.
 */
import * as THREE from 'three'
import { bounds, floorElevation, roomAt, wallDirection, wallLength, wallPoint } from '../../house/plan.js'
import { planeHeight, ROOF_THICKNESS, roofHeight, roofPlanes, roofPolygons } from '../../house/roof.js'
import type { House, HouseObject, Opening, P2, Part, Rect, Roof, Wall } from '../../house/schema.js'
import { SLAB } from '../../house/schema.js'
import { splitSurface } from '../../house/surface.js'
import { atOnce, type Steps } from '../../steps.js'
import { TRIM } from '../context.js'
import { add, addAll, box, Builder, clipAll, type Frame, type Half, place, plate, rect, type V3 } from '../geometry.js'
import { surfaceColor } from '../materials.js'
import { buildObject } from '../objects.js'
import { shutterRoom } from '../openings.js'
import { snowOn, STEEPEST_SNOW } from '../roofs.js'
import { placeObject } from '../placing.js'
import { structureSteps } from '../structure.js'
import type { Materials } from '../types.js'
import { BURIED, PLINTH_DEPTH } from '../walls.js'

const PANE = 'lacquer:#3f5059'
const EAVES = '#6d5341'
/** How far a frame and the glass in it lie before the wall: any closer to each other they flicker from afar. */
const FRAME = 0.03
const GLASS = 0.055
/** So far a wall reaches into the ground, which may fall away beside it. */
const BASE = -0.7

/** The rectangle around the outer walls' centre lines. */
const outlineOf = (walls: Wall[]): Rect =>
  bounds(walls.filter((wall) => wall.exterior).flatMap(({ from, to }) => [from, to]))
const alike = (a: Rect, b: Rect, by: number) => a.every((n, i) => Math.abs(n - b[i]!) <= by)

/** One block under one roof, in the library's own surfaces, with nothing a shell doesn't have. The first of several storeys may lie over some steps. */
function isPlain({ floors, roofs, building, materials, scene }: House): boolean {
  const [ground] = floors
  if (!ground || roofs.length !== 1 || building || Object.keys(materials).length || scene.zones.length) return false
  if (roofs[0]!.lights || roofs[0]!.items.some(({ type }) => type !== 'chimney')) return false
  if (
    floors.some(
      (floor, i) =>
        (floor.elevation !== undefined && (i > 0 || floors.length === 1)) || !floor.walls.some((wall) => wall.exterior),
    )
  )
    return false
  const around = outlineOf(ground.walls)
  return alike(roofs[0]!.rect, around, 0.6) && floors.every((floor) => alike(outlineOf(floor.walls), around, 0.05))
}

/** The outer face of a wall: `a` along it, `b` up from the ground, `c` out of it. */
function faceOf(wall: Wall, floor: House['floors'][number]): { frame: Frame; at: (along: number) => P2 } {
  const [dx, dy] = wallDirection(wall)
  const half = wall.thickness / 2
  const side = roomAt(floor, wallPoint(wall, wallLength(wall) / 2, half + 0.1)) ? -1 : 1
  const at = (along: number) => wallPoint(wall, along, side * half)
  return { frame: { origin: [...at(0), 0], a: [dx, dy, 0], b: [0, 0, 1], c: [-dy * side, dx * side, 0] }, at }
}

function opening(
  b: Builder,
  { wall, frame, floor, roofAt }: { wall: Wall; frame: Frame; floor: number; roofAt: (along: number) => number },
  item: Opening,
  lib: Materials,
): void {
  const [x0, x1] = [item.at - item.width / 2, item.at + item.width / 2]
  const [z0, z1] = [floor + item.sill, floor + item.sill + item.height]
  const trim = lib.get(TRIM)
  if (item.type === 'door' || item.type === 'garage') {
    const leaf = lib.get(`#${surfaceColor(item.surface ?? 'wood').getHexString()}`)
    plate(b, frame, rect(x0 - 0.08, z0, x1 + 0.08, z1 + 0.08), 0, 0.03, trim)
    if (item.type === 'door') {
      plate(b, frame, rect(x0, z0, x1, z1), 0.03, 0.05, leaf)
      // A step, where one comes in from the ground.
      if (floor < 1) plate(b, frame, rect(x0 - 0.2, BASE, x1 + 0.2, floor - 0.01), 0, 0.5, lib.get('stone'))
      return
    }
    // Two wings.
    const middle = (x0 + x1) / 2
    for (const [p, q] of [
      [x0, middle - 0.015],
      [middle + 0.015, x1],
    ] as const)
      plate(b, frame, rect(p, z0, q, z1), 0.03, 0.06, leaf)
    return
  }
  if (item.type === 'passage') return plate(b, frame, rect(x0, z0, x1, z1), 0, 0.01, lib.get(PANE))
  plate(b, frame, rect(x0, z0, x1, z1), 0, FRAME, lib.get(item.surface ?? TRIM))
  const panes = Math.min(6, item.panes ?? 1)
  const wide = (x1 - x0 - 0.08) / panes
  for (let i = 0; i < panes; i++) {
    const left = x0 + 0.04 + i * wide
    const corners = rect(left + 0.03, z0 + 0.07, left + wide - 0.03, z1 - 0.07)
    b.face(
      corners.map((p) => place(frame, ...p, GLASS)),
      corners,
      lib.get(PANE),
      frame.c,
    )
  }
  const room = item.shutters && shutterRoom(wall, item, [x0, z0, x1, z1], roofAt)
  if (!room) return
  for (const x of [x0 - 0.03 - room.width, x1 + 0.03])
    plate(b, frame, rect(x, z0 + 0.02, x + room.width, room.high - 0.01), 0.01, 0.05, lib.get(item.shutters!))
}

function walls(b: Builder, house: House, roof: Roof, lib: Materials): void {
  for (const [i, floor] of house.floors.entries()) {
    const level = floorElevation(house, floor.id)
    const next = house.floors[i + 1]
    // The last one goes up to the roof, whatever its height.
    const ceiling = next
      ? floorElevation(house, next.id)
      : roof.type === 'flat'
        ? level + floor.height + SLAB
        : Infinity
    for (const wall of floor.walls) {
      if (!wall.exterior) continue
      const { frame, at } = faceOf(wall, floor)
      const [from, to] = [-wall.thickness / 2, wallLength(wall) + wall.thickness / 2]
      const low = i ? level : BASE
      // What of it is under every slope. Beside a low roof that may be only its middle.
      const under = roofPlanes(roof).map(
        (plane): Half =>
          ([u, z]) =>
            planeHeight(plane, ...at(u)) - z,
      )
      const outline = clipAll(rect(from, low, to, Math.min(ceiling, 1e3)), under)
      if (Math.max(-Infinity, ...outline.map(([, z]) => z)) < low + 0.05) continue
      b.face(
        outline.map((p) => place(frame, ...p, 0)),
        outline,
        lib.get(wall.surface ?? 'plaster'),
        frame.c,
      )
      const site = { wall, frame, floor: level, roofAt: (along: number) => roofHeight(roof, ...at(along)) }
      for (const item of wall.openings) opening(b, site, item, lib)
    }
  }
}

/** Gives back the snow on it, in winter. */
function covering(b: Builder, roof: Roof, lib: Materials, winter: boolean): THREE.Mesh[] {
  const { thickness = ROOF_THICKNESS, pitch, type, surface } = roof
  const thick = type === 'flat' ? thickness : thickness / Math.cos((pitch * Math.PI) / 180)
  const wood = lib.get(EAVES)
  const slopes = roofPolygons(roof)
  for (const { plane, outline } of slopes) {
    const under = (p: P2): V3 => [...p, planeHeight(plane, ...p)]
    const over = (p: P2): V3 => add(under(p), [0, 0, thick])
    // Down the slope the tiles keep their size: u along the eaves, v up the slope.
    const steep = Math.hypot(plane.gx, plane.gy)
    const [ux, uy] = steep ? [plane.gx / steep, plane.gy / steep] : [0, 1]
    const long = Math.hypot(1, steep)
    const uvs = outline.map(([x, y]): P2 => [x * uy - y * ux, (x * ux + y * uy) * long])
    b.face(outline.map(over), uvs, lib.get(surface), [0, 0, 1])
    b.face(outline.map(under), outline, wood, [0, 0, -1])
    for (const [i, p] of outline.entries()) {
      const q = outline[(i + 1) % outline.length]!
      // Where another slope goes on there is no edge.
      const middle: P2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
      const beyond: P2 = [middle[0] + (q[1] - p[1]) * 1e-3, middle[1] + (p[0] - q[0]) * 1e-3]
      if (slopes.some(({ outline: other }) => other !== outline && isIn(other, beyond))) continue
      b.face(
        [under(p), under(q), over(q), over(p)],
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
        wood,
        [q[1] - p[1], p[0] - q[0], 0],
      )
    }
  }
  const top = Math.max(...slopes.flatMap(({ outline }) => outline.map((p) => roofHeight(roof, ...p)))) + thick
  for (const { type: what, position, size, surface: own = 'brick' } of roof.items) {
    if (what !== 'chimney') continue
    const [x, y] = position
    const [w, d] = [size[0] / 2, size[1] / 2]
    const foot = Math.min(...rect(x - w, y - d, x + w, y + d).map((p) => roofHeight(roof, ...p)))
    box(b, [x - w, y - d, x + w, y + d], foot, top + 0.6, lib.get(own))
    box(
      b,
      [x - w - 0.06, y - d - 0.06, x + w + 0.06, y + d + 0.06],
      top + 0.6,
      top + 0.68,
      lib.get(winter ? 'snow' : '#8d8b86'),
    )
  }
  return winter && pitch < STEEPEST_SNOW ? snowOn(roof, thick, lib) : []
}

const isIn = (outline: P2[], [x, y]: P2) =>
  outline.every((p, i) => {
    const q = outline[(i + 1) % outline.length]!
    return (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]) >= -1e-9
  })

/** A box that at most leans to one side: of these the timber in front of a wall is made. */
const isBeam = ({ shape, round, top, mirror, glow, rotate = 0, size }: Part) =>
  shape === 'box' &&
  !round &&
  top === undefined &&
  !mirror &&
  !glow &&
  size !== undefined &&
  (typeof rotate === 'number' ? rotate === 0 : rotate[0] === 0 && rotate[2] === 0)

function beams(b: Builder, { position, rotation, lift = 0, parts = [] }: HouseObject, lib: Materials): void {
  const turn = (rotation * Math.PI) / 180
  const side: V3 = [Math.cos(turn), Math.sin(turn), 0]
  const back: V3 = [-side[1], side[0], 0]
  for (const { size, at: [x, y, z] = [0, 0, 0], rotate, surface = '#cccccc' } of parts) {
    const [w, d, h] = size!
    const lean = ((Array.isArray(rotate) ? rotate[1] : 0) * -Math.PI) / 180
    const [c, s] = [Math.cos(lean), Math.sin(lean)]
    const frame: Frame = {
      origin: add(add([...position, lift + z], side, x), back, y),
      a: [side[0] * c, side[1] * c, s],
      b: [-side[0] * s, -side[1] * s, c],
      c: [-back[0], -back[1], 0],
    }
    plate(b, frame, rect(-w / 2, 0, w / 2, h), -d / 2, d / 2, lib.get(surface))
  }
}

/** The house in its own coordinates. */
export const buildShell = (house: House, lib: Materials): THREE.Group => atOnce(shellSteps(house, lib))

export function* shellSteps(house: House, lib: Materials): Steps<THREE.Group> {
  const group = new THREE.Group()
  const b = new Builder()
  const plain = isPlain(house)
  for (const object of house.objects) {
    if (object.floor) continue
    if (object.type === 'custom' && !object.size && object.parts?.every(isBeam)) {
      beams(b, object, lib)
      continue
    }
    const built = buildObject(object, lib, house.scene)
    placeObject(house, object, built)
    group.add(built)
    yield
  }
  if (plain) {
    walls(b, house, house.roofs[0]!, lib)
    for (const snow of covering(b, house.roofs[0]!, lib, house.scene.season === 'winter')) group.add(snow)
  } else {
    addAll(group, yield* withoutLawn(unpartitioned(house), lib))
  }
  const meshes = b.meshes()
  if (meshes.length) group.add(...meshes)
  return group
}

/** Nobody sees from the street how a house is divided. */
const unpartitioned = (house: House): House => ({
  ...house,
  floors: house.floors.map((floor) => ({ ...floor, walls: floor.walls.filter(({ exterior }) => exterior) })),
})

/** The structure of a house; the place has its own ground. */
function* withoutLawn(house: House, lib: Materials): Steps<THREE.Object3D[]> {
  const { children } = yield* structureSteps(house, 'outside', lib)
  return children.filter(({ userData: { id, kind } }) => !(kind === 'ground' && id === 'ground'))
}

/** What is under the walls and the steps of a house that is a shell elsewhere: beside a level plot the ground falls away. */
function footing(b: Builder, house: House, lib: Materials): void {
  const [floor] = house.floors
  const stone = lib.get('stone')
  for (const wall of floor!.walls) {
    if (!wall.exterior) continue
    const { frame } = faceOf(wall, floor!)
    const over = wall.thickness / 2 + PLINTH_DEPTH
    const outline = rect(-over, BASE, wallLength(wall) + over, BURIED)
    b.face(
      outline.map((p) => place(frame, ...p, PLINTH_DEPTH)),
      outline,
      stone,
      frame.c,
    )
    for (const { type, at, width } of wall.openings)
      if (type === 'door' || type === 'glassdoor')
        plate(b, frame, rect(at - width / 2 - 0.14, BASE, at + width / 2 + 0.14, -0.05), 0, 0.42, stone)
  }
}

/**
 * The house in its own coordinates as one that stands alone, with its rooms and all things: each has its id. Its lamps glow
 * without shining on anything, as those of all other houses.
 */
export function* wholeSteps(house: House, lib: Materials): Steps<THREE.Group> {
  const group = new THREE.Group()
  addAll(group, yield* withoutLawn(house, lib))
  if (isPlain(house)) {
    const b = new Builder()
    footing(b, house, lib)
    addAll(group, b.meshes())
  }
  for (const object of house.objects) {
    const built = buildObject(object, lib, house.scene)
    placeObject(house, object, built)
    const lights: THREE.Object3D[] = []
    built.traverse((node) => node instanceof THREE.Light && lights.push(node))
    for (const light of lights) light.removeFromParent()
    group.add(built)
    yield
  }
  return group
}

/** Whether a surface is nothing but a color, so that many of them can be one mesh. */
export const isPaint = ({ name }: THREE.Material): boolean =>
  name.startsWith('#') && splitSurface(name).tint === undefined
