/** What a room can be for. */
import { area } from '../../house/plan.js'
import type { Floor, Room } from '../../house/schema.js'

export interface Inner {
  floor: Floor
  room: Room
  /** `attic`: under the roof, only reached. */
  kind: 'hall' | 'room' | 'attic'
  /** From the ground up, 0 with the door. */
  level: number
  /** One comes to this storey here. */
  isFirst?: true
}

export interface Purpose {
  id: string
  name: string
  from?: string
}
export const LIVING: Purpose = { id: 'living', name: 'Living room', from: 'living' }
export const KITCHEN: Purpose = { id: 'kitchen', name: 'Kitchen', from: 'kitchen' }
export const DINING: Purpose = { id: 'dining', name: 'Dining room', from: 'dining' }
export const STUDY: Purpose = { id: 'study', name: 'Study', from: 'study' }
export const BEDROOM: Purpose = { id: 'bedroom', name: 'Bedroom', from: 'bedroom' }
export const CHILDREN: Purpose = { id: 'children', name: "Children's room", from: 'children' }
export const BATH: Purpose = { id: 'bath', name: 'Bathroom', from: 'bath' }
export const STORE: Purpose = { id: 'storeroom', name: 'Storeroom' }
export const HALL: Purpose = { id: 'hall', name: 'Hall' }
export const LANDING: Purpose = { id: 'landing', name: 'Landing' }

export const GUEST: Purpose = { id: 'guestroom', name: 'Guest room', from: 'bedroom' }
export const SITTING: Purpose = { id: 'sitting', name: 'Sitting room', from: 'living' }

export const sizeOf = ({ room }: Inner): number => Math.abs(area(room.outline))

/** A room and what it is for; nothing for one that is only reached. */
export interface Given {
  one: Inner
  purpose?: Purpose
}
