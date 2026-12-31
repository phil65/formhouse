/** Where the things of a house stand, in the coordinates of three.js: y is up, north is -z. */
import * as THREE from 'three'
import { CATALOG } from '../house/catalog.js'
import { bounds, floorElevation, pointInPolygon } from '../house/plan.js'
import { liftOf } from '../house/rests.js'
import type { House, HouseObject, P2 } from '../house/schema.js'

/** How high the terrace, or whatever zone is at a point outside, lies above the ground. */
export const terraceAt = ({ scene }: House, point: P2): number =>
  scene.zones.findLast((zone) => pointInPolygon(point, zone.outline))?.elevation ?? 0

/** Puts what `buildObject` has built of a thing to where the house has it: on its floor, a terrace, under the ceiling. */
export function placeObject(house: House, object: HouseObject, group: THREE.Object3D): void {
  const entry = CATALOG[object.type]
  let z = liftOf(house, object)
  const floor = house.floors.find((f) => f.id === object.floor)
  if (floor) {
    z += floorElevation(house, floor.id)
    if (entry?.stands === 'ceiling') z += floor.height - 2 * (object.lift ?? 0)
  } else {
    z += terraceAt(house, object.position)
  }
  group.position.set(object.position[0], z, -object.position[1])
  // All three: on its way it may have been on its end.
  group.rotation.set(0, THREE.MathUtils.degToRad(object.rotation), 0)
}

/**
 * The room with this id from its floor up to its ceiling, whether anything of it is built or not (`boundsOf` finds what is
 * visible: from outside nothing of a room); null: there is no such room.
 */
export function roomBox(house: House, id: string): THREE.Box3 | null {
  const floor = house.floors.find((f) => f.rooms.some((room) => room.id === id))
  if (!floor) return null
  const [w, s, e, n] = bounds(floor.rooms.find((room) => room.id === id)!.outline)
  const ground = floorElevation(house, floor.id)
  return new THREE.Box3(new THREE.Vector3(w, ground, -n), new THREE.Vector3(e, ground + floor.height, -s))
}

/**
 * The bounds of what is visible of the thing with this id in something that was built and placed; null: nothing is. The
 * terrain and the block around a flat are not meant, a thing may be called like them. A mesh of it that is hidden by
 * itself is not there: `showBuilt` has not got to it yet.
 */
export function boundsOf(root: THREE.Object3D, id: string): THREE.Box3 | null {
  const box = new THREE.Box3()
  root.updateMatrixWorld()
  root.traverseVisible((node) => {
    if (node.userData.id !== id || node.userData.kind === 'ground') return
    node.traverseVisible((one) => {
      if ('geometry' in one) box.expandByObject(one, true)
    })
  })
  return box.isEmpty() ? null : box
}

const shown = (node: THREE.Object3D | null): boolean => !node || (node.visible && shown(node.parent))

/**
 * Whether anything that is drawn of these is in the way of a ray. A door that is up and away is in a group that is hidden,
 * and what is not built yet (`showBuilt`) is hidden itself.
 */
export const inTheWay = (ray: THREE.Raycaster, roots: THREE.Object3D[]): boolean =>
  ray.intersectObjects(roots, true).some(({ object }) => shown(object))
