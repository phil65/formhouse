/**
 * A house as one sees it from a distance: its outer faces, with doors and windows laid onto the walls and dark panes, a
 * roof in flat slopes, and what stands outside. Some 600 triangles instead of 9,000. A house whose shape this is too
 * simple for is built like any other, only without the ground around it.
 */
import * as THREE from 'three'
import { isCurved, outlineOf, outerSide, panesOf } from '../../house/doors.js'
import { expanded } from '../../house/expand.js'
import { bounds, floorElevation, roomAt, wallDirection, wallLength, wallPoint } from '../../house/plan.js'
import { liftOf } from '../../house/rests.js'
import { planeHeight, roofHeight, roofPlanes, roofPolygons } from '../../house/roof.js'
import { isModel } from '../../house/model.js'
import type { House, HouseObject, Opening, P2, Part, Rect, Roof, Wall } from '../../house/schema.js'
import { storeyOf, topHeight, wallTop } from '../../house/tops.js'
import { SLAB } from '../../house/schema.js'
import { splitSurface } from '../../house/surface.js'
import { openingCuts } from '../../house/wall-faces.js'
import { chance } from '../../scenery/dice.js'
import { atOnce, type Steps } from '../../steps.js'
import { roofRaise, TRIM } from '../context.js'
import {
  add,
  addAll,
  box,
  Builder,
  clipAll,
  type Frame,
  edges,
  type Half,
  inset,
  place,
  plate,
  rect,
  type V3,
} from '../geometry.js'
import { PANE, surfaceColor } from '../materials.js'
import { buildObject } from '../objects.js'
import { shutterRoom } from '../openings.js'
import { snowOn } from '../roofs.js'
import { placeObject, terraceAt } from '../placing.js'
import { structureSteps } from '../structure.js'
import type { Materials } from '../types.js'
import { BURIED, PLINTH_DEPTH } from '../walls.js'
import { type Beam, beamsOf, seenOf, type Solid, solidOf } from './boxes.js'
import { isPane, Lights, lightUp, Panes, rowsOf, SMALL } from './panes.js'

/** Metres: so far may round things in a place be from round. From four metres away, as close as hosts come, that is about a pixel. */
export const ROUGH = 0.0025
const EAVES = '#6d5341'
/** How far a frame and the glass in it lie before the wall: any closer to each other they flicker from afar. */
const FRAME = 0.03
const GLASS = 0.055
/** So far a wall reaches into the ground, which may fall away beside it. */
const BASE = -0.7
/** Of what lies on a wall: all but its back. */
const onWall = (face: number) => face !== 1

/** What a house is put together in. */
interface Work {
  free: boolean
  b: Builder
  lib: Materials
  panes: Panes
  lights: Lights
}

/** The rectangle around the outer walls' centre lines. */
const extentOf = (walls: Wall[]): Rect =>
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
  const around = extentOf(ground.walls)
  return alike(roofs[0]!.rect, around, 0.6) && floors.every((floor) => alike(extentOf(floor.walls), around, 0.05))
}

/** The outer face of a wall: `a` along it, `b` up from the ground, `c` out of it. */
function faceOf(
  wall: Wall,
  floor: House['floors'][number],
  distance?: number,
): { frame: Frame; at: (along: number) => P2 } {
  const [dx, dy] = wallDirection(wall)
  const half = wall.thickness / 2
  const side =
    distance !== undefined
      ? outerSide(floor, wall, distance)
      : roomAt(floor, wallPoint(wall, wallLength(wall) / 2, half + 0.1))
        ? -1
        : 1
  const at = (along: number) => wallPoint(wall, along, side * half)
  return { frame: { origin: [...at(0), 0], a: [dx, dy, 0], b: [0, 0, 1], c: [-dy * side, dx * side, 0] }, at }
}

function opening(
  { b, lib, panes, lights, free }: Work,
  { wall, frame, storey, floor, roofAt }: { wall: Wall; frame: Frame; storey: number; floor: number; roofAt: (along: number) => number }, // prettier-ignore
  item: Opening,
  cuts?: Half[],
): void {
  const [x0, x1] = [item.at - item.width / 2, item.at + item.width / 2]
  const [z0, z1] = [floor + item.sill, floor + item.sill + item.height]
  const trim = lib.get(TRIM)
  const outline = outlineOf(item).map(([x, z]): P2 => [item.at + x, z0 + z])
  const under = (poly: P2[]) => (cuts && poly.some((p) => cuts.some((cut) => cut(p) < 0)) ? clipAll(poly, cuts) : poly)
  const shape = under(outline)
  if (!shape.length) return
  if (item.type === 'door' || item.type === 'garage') {
    const leaf = lib.get(`#${surfaceColor(item.surface ?? 'wood').getHexString()}`)
    const [wider, higher] = [1 + 0.16 / item.width, 1 + 0.08 / item.height]
    const around = outline.map(([x, z]): P2 => [item.at + (x - item.at) * wider, z0 + (z - z0) * higher])
    plate(b, frame, under(around), 0, 0.03, trim, onWall)
    if (item.type === 'door') {
      plate(b, frame, shape, 0.03, 0.05, leaf, onWall)
      // A step, where one comes in from the ground.
      if (!free && floor < 1)
        plate(b, frame, rect(x0 - 0.2, BASE, x1 + 0.2, floor - 0.01), 0, 0.5, lib.get('stone'), onWall)
      return
    }
    // Two wings.
    const middle = (x0 + x1) / 2
    for (const [p, q] of [
      [x0, middle - 0.015],
      [middle + 0.015, x1],
    ] as const)
      plate(b, frame, under(rect(p, z0, q, z1)), 0.03, 0.06, leaf, onWall)
    return
  }
  if (item.type === 'passage') return plate(b, frame, shape, 0, 0.01, lib.get(PANE))
  const glassDoor = cuts && item.type === 'glassdoor'
  const count = Math.min(6, glassDoor ? panesOf(item) : (item.panes ?? 1))
  if (lib.windows && !isCurved(item) && shape === outline)
    panes.add(frame, [x0, z0, x1, z1], GLASS, { panes: count, lamp: lights.ofOpening(storey, item), surface: item.surface ?? TRIM }) // prettier-ignore
  else builtWindow(b, frame, shape, count, lib.get(item.surface ?? TRIM), lib.get(PANE))
  if (glassDoor) {
    // The pull is on the free edge of the swinging or sliding leaf.
    const edge = x1 - item.width / count
    const x = count === 1 ? x1 - 0.1 : edge + 0.1
    const handle = clipAll(rect(x - 0.02, z0 + 0.85, x + 0.02, z0 + 1.25), edges(shape))
    plate(b, frame, handle, GLASS, GLASS + 0.035, lib.get('metal'), onWall)
  }
  const room = item.shutters && shutterRoom(wall, item, [x0, z0, x1, z1], roofAt)
  if (!room) return
  for (const x of [x0 - 0.03 - room.width, x1 + 0.03])
    plate(
      b,
      frame,
      under(rect(x, z0 + 0.02, x + room.width, room.high - 0.01)),
      0.01,
      0.05,
      lib.get(item.shutters!),
      onWall,
    )
}

/** One for materials that can't draw what is in it. */
function builtWindow(
  b: Builder,
  frame: Frame,
  shape: P2[],
  count: number,
  wood: THREE.Material,
  pane: THREE.Material,
): void {
  const [x0, z0, x1, z1] = bounds(shape)
  plate(b, frame, shape, 0, FRAME, wood, onWall)
  const wide = (x1 - x0 - 0.08) / count
  const within = edges(inset(shape, 0.07))
  if (!within.length) return
  for (let i = 0; i < count; i++) {
    const left = x0 + 0.04 + i * wide
    const corners = clipAll(rect(left + 0.03, z0 + 0.07, left + wide - 0.03, z1 - 0.07), within)
    if (corners.length === 0) continue
    b.face(
      corners.map((p) => place(frame, ...p, GLASS)),
      corners,
      pane,
      frame.c,
    )
  }
}

function walls(work: Work, house: House, roof: Roof): void {
  const { b, lib } = work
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
      const low = i ? level : work.free ? 0 : BASE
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
      const site = { wall, frame, storey: i, floor: level, roofAt: (along: number) => roofHeight(roof, ...at(along)) }
      for (const item of wall.openings) opening(work, site, item)
    }
  }
}

/** Gives back the snow on it, in winter. */
function covering(b: Builder, roof: Roof, lib: Materials, winter: boolean): THREE.Mesh[] {
  const { surface } = roof
  const thick = roofRaise(roof)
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
  return winter ? snowOn(roof, thick, lib) : []
}

const isIn = (outline: P2[], [x, y]: P2) =>
  outline.every((p, i) => {
    const q = outline[(i + 1) % outline.length]!
    return (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]) >= -1e-9
  })

/** A box that at most leans to one side: of these the timber in front of a wall is made. */
const isBeam = ({ shape, round, bevel, top, mirror, glow, cut, rotate = 0, size }: Part) =>
  shape === 'box' &&
  !round &&
  !bevel &&
  top === undefined &&
  !mirror &&
  !glow &&
  !cut?.length &&
  size !== undefined &&
  (typeof rotate === 'number' ? rotate === 0 : rotate[0] === 0 && rotate[2] === 0)

/** Inside of its outer walls, where they stand around all of it: nobody sees what lies against them. */
function bodyOf({ floors, roofs }: House): Solid[] {
  const all = floors.map(({ walls: own }) => {
    const outer = own.filter(({ exterior }) => exterior)
    const [west, south, east, north] = extentOf(own)
    const thick = Math.min(...outer.map(({ thickness }) => thickness)) / 2
    const isEdge = ({ from, to }: Wall) =>
      ([0, 1] as const).some((k) => Math.abs(from[k] - to[k]) < 0.01 && [west, south, east, north].some((edge, i) => i % 2 === k && Math.abs(edge - from[k]) < 0.01)) // prettier-ignore
    const long = outer.reduce((sum, wall) => sum + wallLength(wall), 0)
    const isClosed = outer.every(isEdge) && Math.abs(long - 2 * (east - west + north - south)) < 0.05
    return isClosed ? ([west - thick, south - thick, east + thick, north + thick] as const) : undefined
  })
  if (all.includes(undefined)) return []
  const rects = all as unknown as Rect[]
  const [west, south] = [0, 1].map((k) => Math.max(...rects.map((one) => one[k]!)))
  const [east, north] = [2, 3].map((k) => Math.min(...rects.map((one) => one[k]!)))
  return [solidOf([west!, south!, east!, north!], BASE, roofs[0]!.eaves)]
}

/** Things made of nothing but boxes, without the faces that nobody sees. */
function* beams({ b, lib, panes, lights }: Work, things: readonly HouseObject[], body: readonly Solid[]): Steps<void> {
  const all = things.map((thing) => ({ thing, beams: beamsOf(thing) }))
  const surfaceOf = ({ part: { surface = '#cccccc' } }: Beam) => lib.get(surface)
  /** One sees through glass, and through the holes of cane or a net. */
  const isClosed = ({ transparent, alphaTest }: THREE.Material) => !transparent && !alphaTest
  const solids = [...body, ...all.flatMap((one) => one.beams.flatMap((beam) => (beam.solid && isClosed(surfaceOf(beam)) ? [beam.solid] : [])))] // prettier-ignore
  for (const { thing, beams: own } of all) {
    for (const [i, beam] of own.entries()) {
      const { part, frame, size } = beam
      const [w, d, h] = size
      const seen = seenOf(beam, solids)
      // Where nothing of it is left between piers and bands it stays a pane.
      const rows = lib.windows !== undefined && isPane(part) && seen(0) ? rowsOf(part, thing.parts!) : []
      plate(b, frame, rect(-w / 2, 0, w / 2, h), -d / 2, d / 2, surfaceOf(beam), rows.length ? (face) => face > 0 && seen(face) : seen) // prettier-ignore
      const [x = 0, , z = 0] = part.at ?? []
      for (const [k, row] of rows.entries()) {
        const at: Rect = [row.x[0] - x, row.z[0] - z, row.x[1] - x, row.z[1] - z]
        const isWindow = Math.min(at[2] - at[0], at[3] - at[1]) > SMALL
        const lamp = isWindow ? lights.lamp(`${thing.id} ${k}`, `${thing.id} ${i} ${k}`) : 0
        panes.add(frame, at, d / 2, { panes: -row.count, lamp })
      }
    }
    yield
  }
}

/** The house in its own coordinates. */
export const buildShell = (house: House, lib: Materials): THREE.Group => atOnce(shellSteps(house, lib))

export function* shellSteps(house: House, lib: Materials, free = false): Steps<THREE.Group> {
  const group = new THREE.Group()
  const b = new Builder()
  const plain = isPlain(house)
  const work: Work = {
    free,
    b,
    lib,
    panes: new Panes(),
    lights: new Lights(`${chance(JSON.stringify(house))}`, house.floors.length),
  }
  const isMadeOfBeams = ({ type, size, parts, from }: HouseObject) =>
    type === 'custom' && !size && !isModel(from) && parts?.length && parts.flatMap(expanded).every(isBeam)
  const outside = house.objects.filter(({ floor }) => !floor)
  const beamed = outside.filter(isMadeOfBeams).map((object) => ({
    ...object,
    parts: object.parts!.flatMap(expanded),
    lift: liftOf(house, object) + terraceAt(house, object.position),
  }))
  yield* beams(work, beamed, plain ? bodyOf(house) : [])
  for (const object of outside) {
    if (isMadeOfBeams(object)) continue
    const built = buildObject(object, lib, house.scene, { shut: true, rough: ROUGH })
    placeObject(house, object, built)
    group.add(built)
    yield
  }
  if (plain) {
    walls(work, house, house.roofs[0]!)
    for (const snow of covering(b, house.roofs[0]!, lib, house.scene.season === 'winter')) group.add(snow)
  } else {
    const outside = unpartitioned(house)
    if (free && house.roofs.length > 1 && !house.building && !Object.keys(house.materials).length)
      dressWalls(work, outside)
    const structure = yield* withoutLawn(outside, lib)
    for (const part of structure) lightUp(part, lib, work.lights)
    addAll(group, structure)
  }
  const meshes = [...b.meshes(), ...work.panes.meshes(lib)]
  if (meshes.length) group.add(...meshes)
  return group
}

// The walls still have to meet several roofs. Use the same light doors and panes as on a single block,
// leaving the structure builder the solid walls and the roofs. Only the floor copies are changed.
function dressWalls(work: Work, house: House) {
  for (const [storey, floor] of house.floors.entries()) {
    const context = storeyOf(house, storey)
    floor.walls = floor.walls.map((wall) => {
      if (!wall.openings.length) return wall
      for (const item of wall.openings) {
        const { frame, at } = faceOf(wall, floor, item.at)
        const roofAt = (u: number) => topHeight(wallTop(context, wall, u), at(u))
        opening(work, { wall, frame, storey, floor: context.elevation, roofAt }, item, openingCuts(context, wall, item))
      }
      return { ...wall, openings: [] }
    })
  }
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
export function* wholeSteps(house: House, lib: Materials, free = false): Steps<THREE.Group> {
  const group = new THREE.Group()
  addAll(group, yield* withoutLawn(house, lib))
  if (!free && isPlain(house)) {
    const b = new Builder()
    footing(b, house, lib)
    addAll(group, b.meshes())
  }
  for (const object of house.objects) {
    const built = buildObject(object, lib, house.scene, { shut: true })
    placeObject(house, object, built)
    const lights: THREE.Object3D[] = []
    built.traverse((node) => node instanceof THREE.Light && lights.push(node))
    for (const light of lights) light.removeFromParent()
    group.add(built)
    yield
  }
  return group
}

/** Whether a surface is nothing but a color, so that many of them can be one mesh. One that lies under others or runs out has its name, too. */
export const isPaint = ({ name, polygonOffset, transparent }: THREE.Material): boolean =>
  name.startsWith('#') && splitSurface(name).tint === undefined && !polygonOffset && !transparent
