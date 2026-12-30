/**
 * What a large building is made of, as data: its kinds of rooms, how much of a corridor each takes and where it lies. In such a
 * building the corridor is the street and the rooms are the plots (docs/reading.md). One table a kind of building; all that plans
 * one reads it here.
 */
import type { Room } from '../../house/schema.js'

/** `corridor`: in the rows beside one; `end`: across the end of one; `junction`: where corridors meet; `door`: at the front door. */
export type Lie = 'corridor' | 'end' | 'junction' | 'door'

export interface RoomKind extends Pick<Room, 'from' | 'options'> {
  name: string
  at: Lie
  /** Metres of the corridor it takes. At an end: how far it goes on beyond it, as wide as the rooms and the corridor together. */
  wide: number
  /** People stay in there: it has windows, and lies nowhere without an outer wall. */
  light?: true
  /** How many there are when nobody says. Where corridors meet: at each such place. */
  usual: number
}

export interface BuildingKind {
  name: string
  /** Metres: how wide a corridor is, how deep the rooms beside it are, and how high they all are. */
  corridor: number
  deep: number
  height: number
  /** Metres of a corridor the usual room takes: rows are whole numbers of these. */
  bay: number
  /** In the order in which they lie at the front door. */
  rooms: Record<string, RoomKind>
  /** The room with the front door, and the one that fills what a row has left. */
  entrance: string
  spare: string
}

/**
 * A school of one storey. The sizes are those of docs/levels.md: a classroom 7 by 8 m between its walls. Two rows of rooms and the
 * corridor are 19 m, which is two and a half bays, so a wing meets the rows of the bar at their walls.
 * Toilets and a hall for sports have no room program yet, so they are rooms that say what they are: `gym` furnishes a fitness
 * room with running machines.
 */
const school: BuildingKind = {
  name: 'School',
  corridor: 3,
  deep: 8,
  height: 3.2,
  bay: 7.6,
  entrance: 'entrance',
  spare: 'store',
  rooms: {
    library: { name: 'Library', from: 'library', at: 'corridor', wide: 11.4, light: true, usual: 1 },
    classroom: { name: 'Classroom', from: 'classroom', at: 'corridor', wide: 7.6, light: true, usual: 12 },
    gym: { name: 'Gym', at: 'end', wide: 13, light: true, usual: 1 },
    office: { name: 'Office', from: 'office', at: 'door', wide: 3.8, light: true, usual: 1 },
    entrance: { name: 'Entrance hall', at: 'door', wide: 7.6, usual: 1 },
    staff: { name: 'Staff room', from: 'office', options: { full: 0.4 }, at: 'door', wide: 7.6, light: true, usual: 1 },
    toilets: { name: 'Toilets', at: 'junction', wide: 4, usual: 2 },
    store: { name: 'Storeroom', from: 'closet', options: { serves: 'boxes' }, at: 'junction', wide: 3.8, usual: 0 },
  },
}

export const BUILDINGS = { school } satisfies Record<string, BuildingKind>
export type BuildingName = keyof typeof BUILDINGS
export const BUILDING_NAMES = Object.keys(BUILDINGS) as BuildingName[]
