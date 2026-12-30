/**
 * The kinds of rooms a home may have, as data: how large each is, what it needs, how one gets in, what it wants beside it, and who
 * has one. All that divides a house takes it from here (`insides`, `plans`). A style that plans by itself runs in a sandbox and keeps
 * numbers of its own; `test/kinds.test.ts` compares the two.
 */
import type { Room } from '../../house/schema.js'

export type KindName =
  | 'living'
  | 'kitchen'
  | 'dining'
  | 'sitting'
  | 'library'
  | 'study'
  | 'workshop'
  | 'bedroom'
  | 'children'
  | 'guestroom'
  | 'bath'
  | 'toilet'
  | 'dressing'
  | 'pantry'
  | 'utility'
  | 'storeroom'

export interface Kind extends Pick<Room, 'from' | 'options'> {
  name: string
  /** Square metres between its walls. */
  least: number
  usual: number
  most: number
  /** Metres its shorter side has at least, and how many times that the longer one may have. */
  wide: number
  long: number
  /** `day`: one lives there, best towards the garden; `night`: one sleeps there, away from the street. Both need a window. */
  part?: 'day' | 'night'
  /** From which rooms one gets in, and how much that is worse than from the hall. From any other one doesn't. */
  by: Partial<Record<KindName | 'hall', number>>
  /** What it wants to share a wall with, and how much that is worth. */
  beside?: Partial<Record<KindName, number>>
  /**
   * Homes that have one without anybody asking for it: how many of ten, from how many square metres on, and where: `low` on
   * the storey with the front door, `high` above it.
   */
  often?: number
  home?: number
  where?: 'low' | 'high'
}

/** A small room: which shelves and machines are in there. */
const closet = (serves: string): Pick<Kind, 'from' | 'options'> => ({ from: 'closet', options: { serves } })

export const KINDS: Record<KindName, Kind> = {
  living: {
    ...{ name: 'Living room', from: 'living', part: 'day' },
    ...{ least: 13, usual: 24, most: 44, wide: 3.1, long: 2 },
    by: { hall: 0, kitchen: 1, dining: 0.5 },
  },
  kitchen: {
    ...{ name: 'Kitchen', from: 'kitchen', part: 'day' },
    ...{ least: 7, usual: 13, most: 24, wide: 2.2, long: 2.2 },
    by: { hall: 0, dining: 0, living: 0.5 },
    beside: { dining: 5, living: 1.5 },
  },
  dining: {
    ...{ name: 'Dining room', from: 'dining', part: 'day' },
    ...{ least: 8.5, usual: 14, most: 24, wide: 2.6, long: 2 },
    by: { hall: 0, kitchen: 0, living: 0 },
    beside: { living: 2 },
  },
  sitting: {
    ...{ name: 'Sitting room', from: 'living', part: 'day' },
    ...{ least: 9.5, usual: 15, most: 28, wide: 2.7, long: 2 },
    by: { hall: 0, living: 0, library: 0, dining: 1 },
    ...{ often: 4, home: 130 },
  },
  library: {
    ...{ name: 'Library', from: 'library', part: 'day' },
    ...{ least: 9, usual: 15, most: 30, wide: 2.6, long: 2 },
    by: { hall: 0, living: 0, sitting: 0, study: 0 },
    ...{ often: 2, home: 150 },
  },
  study: {
    ...{ name: 'Study', from: 'study', part: 'day' },
    ...{ least: 6.5, usual: 10, most: 17, wide: 2.1, long: 2 },
    by: { hall: 0, library: 0, living: 1, sitting: 1, bedroom: 2 },
    ...{ often: 5, home: 80 },
  },
  workshop: {
    ...{ name: 'Workshop', from: 'workshop', part: 'day' },
    ...{ least: 9, usual: 16, most: 32, wide: 2.6, long: 2.2 },
    by: { hall: 0, storeroom: 1, utility: 1, kitchen: 2, living: 3 },
    ...{ often: 2, home: 120, where: 'low' },
  },
  bedroom: {
    ...{ name: 'Bedroom', from: 'bedroom', part: 'night' },
    ...{ least: 10, usual: 15, most: 24, wide: 2.8, long: 2 },
    by: { hall: 0, living: 2, sitting: 2, dressing: 4, kitchen: 9, dining: 7 },
    beside: { bath: 1 },
  },
  children: {
    ...{ name: "Children's room", from: 'children', part: 'night' },
    ...{ least: 8, usual: 13, most: 20, wide: 2.3, long: 2 },
    by: { hall: 0, living: 2, sitting: 2, kitchen: 9, dining: 7 },
    beside: { children: 2 },
  },
  guestroom: {
    ...{ name: 'Guest room', from: 'bedroom', part: 'night' },
    ...{ least: 8, usual: 12, most: 20, wide: 2.3, long: 2 },
    by: { hall: 0, living: 2, sitting: 1, library: 1, kitchen: 9, dining: 7 },
    ...{ often: 3, home: 130 },
  },
  bath: {
    ...{ name: 'Bathroom', from: 'bath' },
    ...{ least: 3.6, usual: 6, most: 9, wide: 1.6, long: 2.3 },
    by: { hall: 0, dressing: 0, bedroom: 1, living: 6, sitting: 6, kitchen: 10 },
  },
  toilet: {
    ...{ name: 'Guest toilet', ...closet('toilet') },
    ...{ least: 1.3, usual: 2.2, most: 3.6, wide: 0.95, long: 2.6 },
    by: { hall: 0, utility: 3, living: 6, kitchen: 7 },
    ...{ often: 6, home: 85, where: 'low' },
  },
  dressing: {
    ...{ name: 'Dressing room', ...closet('clothes') },
    ...{ least: 3, usual: 5, most: 10, wide: 1.5, long: 2.6 },
    by: { bedroom: 0, hall: 2 },
    ...{ often: 3, home: 120, where: 'high' },
  },
  pantry: {
    ...{ name: 'Pantry', ...closet('food') },
    ...{ least: 1.5, usual: 3.2, most: 6.5, wide: 1.1, long: 3 },
    by: { kitchen: 0, hall: 2, dining: 3 },
    ...{ often: 4, home: 70, where: 'low' },
  },
  utility: {
    ...{ name: 'Utility room', ...closet('laundry') },
    ...{ least: 3, usual: 6, most: 10, wide: 1.5, long: 2.6 },
    by: { hall: 0, kitchen: 0, bath: 3 },
    ...{ often: 4, home: 95, where: 'low' },
  },
  storeroom: {
    ...{ name: 'Storeroom', ...closet('boxes') },
    ...{ least: 1.5, usual: 3.5, most: 9, wide: 1.1, long: 3 },
    by: { hall: 0, kitchen: 0, utility: 0, workshop: 0, living: 4, bath: 4 },
    ...{ often: 4, home: 60 },
  },
}

/** The kind of a room by its id: `bath-2` is a bath, `left-living` the living room of one of two halves. */
export function kindOf(id: string): KindName | undefined {
  const name = id.replace(/-\d+$/, '').replace(/^(left|middle|right)-/, '')
  return Object.hasOwn(KINDS, name) ? (name as KindName) : undefined
}

/** Rooms to sleep in: all of them are `bedrooms`. */
export const SLEEPING: readonly string[] = Object.entries(KINDS).flatMap(([id, { part }]) =>
  part === 'night' ? [id] : [],
)
