/** From where a camera shows a house, a floor or a thing in it. */
import * as THREE from 'three'
import type { ViewTarget } from '../agent/tools.js'
import { buildingRect, buildingTop } from '../house/building.js'
import { largeThings } from '../house/expanse.js'
import { EYES, eyesAt } from '../house/eyes.js'
import { extentOf } from '../house/film.js'
import { middleOf } from '../house/place.js'
import { floorElevation, houseBounds, isCorner, DIRECTION_VECTOR, wallView } from '../house/plan.js'
import type { House, P3, Side, View } from '../house/schema.js'

/** The usual lens, from top to bottom, in degrees. */
export const FOV = 38
/** Nearer than this a thing fills the picture and nobody sees where it is. */
const CLOSEST = 5.5

export interface CameraPose {
  position: THREE.Vector3
  target: THREE.Vector3
}

/** The bounds of what carries an id, as far as it is visible. */
type BoxOf = (id: string) => THREE.Box3 | null

/** How many times its radius away a ball fits into a picture of this shape. */
export function fitting(aspect: number, fov = FOV): number {
  const half = THREE.MathUtils.degToRad(fov / 2)
  return 1 / Math.sin(Math.min(half, Math.atan(Math.tan(half) * aspect)))
}

/** Fills in the view: the one that shows `focus`, else the current one. */
export function resolve(house: House, target: ViewTarget, current: View = 'outside'): ViewTarget & { view: View } {
  // A camera at a place of its own is somewhere in the house as it is, with ceilings and all that is above them.
  if (target.at) return { ...target, view: target.view ?? 'outside' }
  // Seen from where the eyes are: a sofa's floor, not the garden the window belongs to.
  if (!target.view && target.eyes) return { ...target, view: resolve(house, { focus: target.eyes }, current).view }
  if (target.view || !target.focus) return { ...target, view: target.view ?? current }
  const id = target.focus
  const object = house.objects.find((o) => o.id === id)
  if (object) return { ...target, view: object.floor ?? 'outside' }
  const line = house.lines?.find((l) => l.id === id)
  if (line) return { ...target, view: line.floor }
  const underlay = house.underlays?.find((one) => one.id === id)
  if (underlay) return { from: 'above', ...target, view: underlay.floor ?? 'outside' }
  const floor = house.floors.find((f) => f.id === id || f.rooms.some((r) => r.id === id))
  if (floor) return { ...target, view: floor.id }
  for (const level of house.floors) {
    for (const wall of level.walls) {
      const opening = wall.openings.find((o) => o.id === id)
      if (opening || wall.id === id) return { ...target, view: wallView(house, level, wall, opening) }
    }
  }
  return { ...target, view: 'outside' }
}

/** Whether a picture has the plans one draws over: a floor and what is seen from above do, unless it says otherwise. */
export const hasUnderlays = (house: House, { underlay, view = 'outside', from, focus, eyes }: ViewTarget): boolean =>
  underlay ??
  (!eyes && (view !== 'outside' || from === 'above' || Boolean(house.underlays?.some((one) => one.id === focus))))

/** For a picture of this shape. The view has to be the one that is shown, for `boxOf`. */
export function poseOf(house: House, target: ViewTarget, aspect: number, boxOf: BoxOf): CameraPose {
  const view = target.view ?? 'outside'
  const inside = view !== 'outside'
  const own = fromPoint(house, target, boxOf) ?? fromEyes(house, target, boxOf)
  if (own) return own
  const focus = target.focus ? boxOf(target.focus) : null
  for (const id of focus ? (target.around ?? []) : []) focus!.union(boxOf(id) ?? focus!)
  const whole = wholeOf(house, view)
  const box = focus ?? whole
  const center = box.getCenter(new THREE.Vector3())
  const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.5)

  let direction = new THREE.Vector3()
  if (target.from === 'above') direction.set(0, 1, 0.02)
  else {
    const [x, y] = DIRECTION_VECTOR[target.from ?? facing(center, whole, focus !== null && !inside)]
    // A little off the axis, so that two sides show; from a corner they do.
    const turn = isCorner(target.from) ? 0 : target.from ? 0.25 : 0.55
    direction.set(x, 0, -y).applyAxisAngle(new THREE.Vector3(0, 1, 0), focus && !inside ? turn / 2 : -turn)
    direction.y = inside ? 1.5 : focus ? 0.25 : 0.24
    // In a room things are looked at from their front: their back is mostly against a wall that would hide them.
    const object = inside && !target.from && house.objects.find((o) => o.id === target.focus)
    if (object) {
      const angle = THREE.MathUtils.degToRad(object.rotation) - 0.35
      direction.set(Math.sin(angle), 1.3, Math.cos(angle))
    }
  }
  direction = direction.normalize()
  // A plan is there to be read, not to be found.
  const flat = house.underlays?.some((one) => one.id === target.focus)
  const distance = radius * fitting(aspect) * (flat ? 1 : target.around ? 1.1 : focus ? 1.5 : inside ? 1.05 : 1.2)
  const position = center
    .clone()
    .addScaledVector(direction, Math.max(distance, focus ? (inside ? CLOSEST + 1 : CLOSEST) : 0))
  position.y = Math.max(position.y, 0.6)
  return { position, target: center }
}

/** The house, or one floor of it, without the garden; from outside with what is as large as a house. */
function wholeOf(house: House, view: View): THREE.Box3 {
  // The storeys above the one looked at are not there: a small cellar under a large house fills the picture.
  const shown = house.floors.findIndex((floor) => floor.id === view) + 1
  const [w, s, e, n] = houseBounds(shown ? { ...house, floors: house.floors.slice(0, shown) } : house)
  const whole = new THREE.Box3(new THREE.Vector3(w, 0, -n), new THREE.Vector3(e, 0.1, -s))
  if (view !== 'outside') {
    whole.min.y = floorElevation(house, view)
    whole.max.y = whole.min.y + 1
    return whole
  }
  whole.max.y = Math.max(4, ...house.roofs.map((r) => r.eaves + 2))
  const block = buildingRect(house)
  if (block) {
    const [w, s, e, n] = block
    whole.union(new THREE.Box3(new THREE.Vector3(w, 0, -n), new THREE.Vector3(e, buildingTop(house), -s)))
  }
  const things = largeThings(house)
  if (things) {
    const [w, s, e, n] = things.rect
    whole.union(new THREE.Box3(new THREE.Vector3(w, 0, -n), new THREE.Vector3(e, things.top, -s)))
  }
  return whole
}

/** Outside: the side of the house a thing is on. Else the front. */
function facing(center: THREE.Vector3, house: THREE.Box3, outside: boolean): Side {
  if (!outside) return 'south'
  const middle = house.getCenter(new THREE.Vector3())
  const size = house.getSize(new THREE.Vector3())
  const x = (center.x - middle.x) / size.x
  const y = (middle.z - center.z) / size.z
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'east' : 'west'
  return y > 0 ? 'north' : 'south'
}

const pointAt = ([x, y, z]: P3) => new THREE.Vector3(x, z, -y)

/** From a place in the air to a point or to the middle of what is in focus, also where that isn't shown. */
function fromPoint(house: House, { at, look, focus, around = [] }: ViewTarget, boxOf: BoxOf): CameraPose | null {
  if (!at) return null
  const position = pointAt(at)
  if (look) return { position, target: pointAt(look) }
  const box = new THREE.Box3()
  for (const id of focus ? [focus, ...around] : []) box.union(boxOf(id) ?? new THREE.Box3())
  if (!box.isEmpty()) return { position, target: box.getCenter(new THREE.Vector3()) }
  const middle = extentOf(house, focus ?? 'house')?.middle
  return { position, target: middle ? pointAt(middle) : wholeOf(house, 'outside').getCenter(new THREE.Vector3()) }
}

/** As if one sat or stood at a thing (a sofa, a door, a room) and looked at another. */
function fromEyes(house: House, target: ViewTarget, boxOf: BoxOf): CameraPose | null {
  const at = target.eyes && middleOf(house, target.eyes)
  if (!at) return null
  const object = house.objects.find((o) => o.id === target.eyes)
  const floor = house.floors.find((f) => f.id === target.view)
  const zone = house.scene.zones.find((one) => one.id === target.eyes)
  const ground = floor ? floorElevation(house, floor.id) : (zone?.elevation ?? 0)
  const position = new THREE.Vector3(at[0], object ? eyesAt(house, object) : ground + EYES, -at[1])
  const goal = target.focus && boxOf(target.focus)?.getCenter(new THREE.Vector3())
  if (goal) return { position, target: goal }
  const angle = THREE.MathUtils.degToRad(object?.rotation ?? 0)
  return { position, target: position.clone().add(new THREE.Vector3(Math.sin(angle), -0.1, Math.cos(angle))) }
}

/** Of one thing that is alone in the picture; `turn`: from its front, in radians. */
export function portraitPose(box: THREE.Box3, rotation: number, turn: number, aspect: number): CameraPose {
  const target = box.getCenter(new THREE.Vector3())
  const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.15)
  const angle = THREE.MathUtils.degToRad(rotation) - turn
  const direction = new THREE.Vector3(Math.sin(angle), 0.45, Math.cos(angle)).normalize()
  return { position: target.clone().addScaledVector(direction, radius * fitting(aspect) * 1.02), target }
}

/** On the way from one pose to another. */
export interface Flight {
  from: CameraPose
  to: CameraPose
  /** As `performance.now()` has it. */
  start: number
}

/** Puts the camera where it is on its way now, around the house and not through it; false when it has arrived. */
export function fly({ from, to, start }: Flight, now: number, camera: THREE.Camera, target: THREE.Vector3): boolean {
  const t = Math.min((now - start) / 900, 1)
  const k = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2
  camera.position.lerpVectors(from.position, to.position, k)
  target.lerpVectors(from.target, to.target, k)
  const offset = camera.position.clone().sub(target)
  const far = [from, to].map((pose) => pose.position.distanceTo(pose.target)) as [number, number]
  if (offset.lengthSq() > 0.01) offset.setLength(THREE.MathUtils.lerp(far[0], far[1], k))
  camera.position.copy(target).add(offset)
  return t < 1
}
