/** How high the eyes are of somebody who is at a thing. */
import { CATALOG } from './catalog.js'
import { restingPose } from './motion.js'
import { floorElevation, pointInPolygon } from './plan.js'
import type { House, HouseObject } from './schema.js'

/** Standing, above the floor. */
export const EYES = 1.6
const SITTING = 1.15
const SEATS = ['sofa', 'armchair', 'chair', 'bench', 'bed', 'toilet', 'bathtub']
/** Higher than this it isn't something one reaches from the floor: one is up there with it. */
const REACH = 2

/** What somebody stands on who is at a thing, in metres above the ground: its floor, or up on a stand what it stands on. */
export function footingAt(house: House, object: HouseObject): number {
  const { type, floor, position } = object
  const { z } = restingPose(house, object)
  const under = floor
    ? floorElevation(house, floor)
    : (house.scene.zones.findLast((zone) => pointInPolygon(position, zone.outline))?.elevation ?? 0)
  const below = ['ceiling', 'hung'].includes(CATALOG[type]?.stands ?? '') || z - under < REACH
  return below ? under : z
}

/** Metres above the ground, of somebody who sits on it or stands beside it. */
export const eyesAt = (house: House, object: HouseObject): number =>
  SEATS.includes(object.as ?? object.type) ? restingPose(house, object).z + SITTING : footingAt(house, object) + EYES
