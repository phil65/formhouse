import type { Opening, Part } from '../../house/schema.js'
import { clamp, roundCm } from '../project.js'

/** One stretch of a wall. Openings start at the left. Parts start at the centre of the outside face, x right, y in and z up. */
export interface Stretch {
  id: string
  length: number
  height: number
  storey: number
  isFront: boolean
  isStreet: boolean
  name?: string
  kind?: string
  seed: number
}

export interface Front {
  is: readonly string[]
  /** Also matches shop tags and tenants with this kind. */
  shop?: boolean
  /** Only when the building has neither storeys nor a height. */
  defaultStoreys?: number
  /** Clear height of the ground floor where the map gives no height. */
  defaultGroundHeight?: number
  /** Look across a forecourt for a longer street wall. */
  preferWide?: boolean
  make(at: Stretch): { openings: Opening[]; parts?: Part[] }
}

export function tryPushOpening(list: Opening[], wallLength: number, floorHeight: number, opening: Opening): boolean {
  const { at, width, height, sill } = opening
  if (width < 0.35 || width > 12 || height < 0.35 || height > 8 || sill < 0 || sill > 8) return false
  if (at <= 0 || at >= 200) return false
  if (at - width / 2 < 0.2 || at + width / 2 > wallLength - 0.2) return false
  if (sill + height > floorHeight - 0.05) return false
  if (opening.arch !== undefined) {
    if (opening.type === 'garage' || opening.arch < 0.05 || opening.arch > height) return false
  }
  if (list.some((o) => Math.abs(o.at - at) < (o.width + width) / 2 + 0.15)) return false
  list.push(opening)
  return true
}

export function fitWidth(preferred: number, minW: number, maxW: number): number | undefined {
  if (maxW < minW) return undefined
  return roundCm(clamp(preferred, minW, maxW))
}
