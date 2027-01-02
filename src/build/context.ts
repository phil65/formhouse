/** What all builders of one view share, and the questions they ask about heights and rooms. */
import type * as THREE from 'three'
import { roomBeside } from '../house/doors.js'
import { buried, floorElevation, roomAt } from '../house/plan.js'
import { roofHeight } from '../house/roof.js'
import type { House, P2, Roof, View, Wall } from '../house/schema.js'
import { CUT_HEIGHT } from '../house/schema.js'
import { facade, type Storey, storeyOf } from '../house/tops.js'
import type { Materials } from './types.js'

export { facade, inRect, joinRoofs, roofRaise, roofTop, standsOnGround, topHeight, wallTop } from '../house/tops.js'

export const CAP = '#3c3a3d'
export const CEILING = '#f7f4ec'
export const TRIM = '#f5f2ea'
/** So far the sashes of a window or glass door stand out of the frame around them. */
export const SASH = 0.012

export interface Context {
  house: House
  view: View
  lib: Materials
  /** The roofs that are shown, extended into each other where they meet. */
  roofs: Roof[]
  winter: boolean
  /** Warm light behind the windows. */
  lit: boolean
}

/** Everything as if seen through: one pale material for all, with nothing behind the windows. */
export const seeThrough = (material: THREE.Material): Materials => ({
  get: () => material,
  glass: () => material,
  glow: () => material,
})

export type FloorContext = Context & Storey

export function floorContext(context: Context, index: number): FloorContext {
  const storey = storeyOf(context.house, index)
  return { ...context, ...storey, ...(storey.floor.id === context.view && { cut: storey.elevation + CUT_HEIGHT }) }
}

/** Whether a roof is part of the view: a floor view leaves out what covers that floor or a higher one. */
export function roofVisible(house: House, roof: Roof, view: View): boolean {
  const index = house.floors.findIndex((f) => f.id === view)
  if (index < 0) return true
  // Over a cellar that is looked at there is nothing: a porch roof would hang in the air.
  if (buried(house, view)) return false
  const [w, s, e, n] = roof.rect
  for (const floor of house.floors.slice(index)) {
    const elevation = floorElevation(house, floor.id)
    for (let i = 0.5; i < 12; i++) {
      for (let j = 0.5; j < 12; j++) {
        const p: P2 = [w + ((e - w) * i) / 12, s + ((n - s) * j) / 12]
        if (roomAt(floor, p) && roofHeight(roof, ...p) > elevation) return false
      }
    }
  }
  return true
}

/** What the wall's side is covered with at this place. */
export function sideMaterial(context: FloorContext, wall: Wall, distance: number, side: number): THREE.Material {
  const { lib, floor } = context
  const room = roomBeside(floor, wall, distance, side)
  return lib.get(room?.walls ?? (wall.exterior ? facade(wall) : CEILING))
}
