/**
 * Types for the program of a house, "tiny-home.house.ts". `import type { Dice, OptionsOf } from 'formhouse/home'` also tells an editor
 * what `addRoom` and the others are, which are there in every such file while its function runs.
 */
import type { Quantities } from './house/quantities.js'
import type { Division, NewRoom } from './house/room-ops.js'
import type { P2, P3, Side } from './house/schema.js'
import type { NewShell } from './house/shell.js'
import type { NewStorey } from './house/storey.js'
import type { RoomWishes } from './scenery/insides/grow-rooms.js'
import type { PlanWishes } from './scenery/plans/index.js'

export type { P2, P3, Side } from './house/schema.js'
export type { Dice } from './sandbox/dice.js'
export type { Options, OptionsOf } from './sandbox/options.js'
export type { Division, NewRoom, NewShell, NewStorey, PlanWishes, Quantities, RoomWishes }

/** Something of the house as it is now. Its other fields are those of the house, such as `type`, `surface`, `exterior`. */
export interface Item {
  id: string
  kind: string
  name?: string
  /** Its middle, and where it ends, in metres. */
  x: number
  y: number
  west: number
  east: number
  south: number
  north: number
  // oxlint-disable-next-line typescript/no-explicit-any -- the fields differ by kind
  [field: string]: any
}
/** Fields of what is added or changed, as in the house, and places in words. */
// oxlint-disable-next-line typescript/no-explicit-any -- as above
export type Fields = Record<string, any>
type Ids = string | Item | readonly (string | Item)[]

declare global {
  /** What is there now, to read. */
  const house: Readonly<
    Record<
      | 'objects'
      | 'rooms'
      | 'walls'
      | 'openings'
      | 'zones'
      | 'floors'
      | 'roofs'
      | 'lines'
      | 'circuits'
      | 'underlays'
      | 'films',
      Item[]
    >
  > & { get(id: string): Item; text(id?: string): string }
  /** An empty house of this size in the place of what is there; gives the id of its one room. */
  function shell(fields: NewShell): string
  /** A whole home from wishes in the place of what is there; gives the ids of its rooms. */
  function growPlan(wishes?: PlanWishes): string[]
  /** The rooms of a household in the house at hand, which has one empty room on each storey; gives the ids of its rooms. */
  function growRooms(wishes?: RoomWishes): string[]
  /** Keeps this state of the house so `back` can return to it. */
  function mark(): number
  /** Puts the house back to the state at `mark`: reusable, so a loop can try variants. */
  function back(point: number): void
  /** Share of a room's floor on which nothing stands, 0 to 1. Only for rooms without `from`. */
  function freeFloor(room: string | Item): number
  /** Metres across the widest free circle on a room's floor. Only for rooms without `from`. */
  function emptySpot(room: string | Item): number
  /** One more room at the side of another; gives its id. */
  function addRoom(fields: NewRoom): string
  /** Makes a room of a part of another; gives its id. */
  function split(room: string | Item, fields: Division): string
  /** Makes one room of two; gives its id. */
  function join(room: string | Item, other: string | Item, fields?: { name?: string }): string
  /** One more storey on top; gives the id of its one large room. */
  function addStorey(fields?: NewStorey): string
  function moveWall(ids: Ids, metres: number, options?: { to?: Side | string; only?: string }): string[]
  /** Gives the id of what is new. */
  function add(type: string, fields?: Fields, to?: string | Item): string
  function set(ids: Ids, fields: Fields): void
  function remove(ids: Ids): void
  /** Applies raw edit ops to the house; gives the ids of what changed. */
  function edit(ops: readonly Fields[]): string[]
  /** What a prop file or named object is: its name, size, lift and settable controls. */
  function prop(ref: string): { name?: string; size: P3; lift?: number; controls: Fields[] }
  /** Circuits, sockets and what is plugged into them, for the house or one circuit or room. */
  function power(part?: string | Item): string
  /** What would be wrong with it there: nothing when the list is empty. */
  function check(what: string | { id: string }, fields?: Fields): string[]
  /** What is wrong with these things, or with all that was changed. */
  function problems(what?: Ids | { id?: Ids; kind?: string }): string[]
  /** `path` and `bend` of a lying part of a circle, for a tube or a `repeat`: degrees, 0 is to the right and 90 at the back. */
  function arc(fields: { center?: [number, number]; radius: number; from?: number; to?: number; z?: number }): {
    path: [number, number, number][]
    bend: number
    closed?: true
  }
  /** How much there is of everything so far: the rooms are still empty, so its pieces are those the program has put there. */
  function quantities(): Quantities
  function pattern(name: string, fields?: { svg: string; size: P2; roughness?: number } | null): unknown
}
