/** What a room can be for. */
import type { Floor, Room } from '../../house/schema.js'
import { type Kind, type KindName, KINDS } from '../homes/kinds.js'

export interface Inner {
  floor: Floor
  room: Room
  /** `attic`: under the roof, only reached. */
  kind: 'hall' | 'room' | 'attic'
  /** From the ground up, 0 with the door. */
  level: number
  /** One comes to this storey here. */
  isFirst?: true
  /** What it is for, when it is a room. */
  is?: KindName
  /** The room one comes from, the hall as well. The first room of a storey and of a flat has none. */
  by?: Inner
  /** Which flat it belongs to, where a storey has several around its landing. */
  flat?: number
}

/** What a room is called, and what furnishes it. */
export interface Purpose extends Pick<Kind, 'name' | 'from' | 'options'> {
  id: string
}
export const purposeOf = (id: KindName): Purpose => {
  const { name, from, options } = KINDS[id]
  return { id, name, ...(from !== undefined && { from }), ...(options && { options }) }
}
export const LIVING = purposeOf('living')
export const KITCHEN = purposeOf('kitchen')
export const DINING = purposeOf('dining')
export const STUDY = purposeOf('study')
export const BEDROOM = purposeOf('bedroom')
export const CHILDREN = purposeOf('children')
export const BATH = purposeOf('bath')
export const STORE = purposeOf('storeroom')
export const GUEST = purposeOf('guestroom')
export const SITTING = purposeOf('sitting')
export const HALL: Purpose = { id: 'hall', name: 'Hall' }
export const LANDING: Purpose = { id: 'landing', name: 'Landing' }
