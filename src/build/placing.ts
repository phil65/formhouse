/** Where the things of a house stand, in the coordinates of three.js: y is up, north is -z. */
import * as THREE from 'three'
import { CATALOG } from '../house/catalog.js'
import { floorElevation, pointInPolygon } from '../house/plan.js'
import type { House, HouseObject } from '../house/schema.js'

/** Puts what `buildObject` has built of a thing to where the house has it: on its floor, a terrace, under the ceiling. */
export function placeObject(house: House, object: HouseObject, group: THREE.Object3D): void {
  const entry = CATALOG[object.type]
  let z = object.lift ?? entry?.lift ?? 0
  const floor = house.floors.find((f) => f.id === object.floor)
  if (floor) {
    z += floorElevation(house, floor.id)
    if (entry?.stands === 'ceiling') z += floor.height - 2 * (object.lift ?? 0)
  } else {
    z += house.scene.zones.findLast((zone) => pointInPolygon(object.position, zone.outline))?.elevation ?? 0
  }
  group.position.set(object.position[0], z, -object.position[1])
  // All three: on its way it may have been on its end.
  group.rotation.set(0, THREE.MathUtils.degToRad(object.rotation), 0)
}
