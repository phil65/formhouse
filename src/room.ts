/**
 * Types for the file of a room, "living.room.ts". `import type { Dice, OptionsOf, Where } from 'formhouse/room'` also tells an
 * editor what `thing` is, which is there in every such file.
 */
import type { Areas, Strips } from './props/room-areas.js'
import type { Cell, Spacing } from './props/room-grid.js'
import type { Look, Rect, Surface } from './house/schema.js'
import type { Thing, ThingFields } from './props/room.js'
import type { SuiteInfo, SuiteName, SuiteSummary, SuiteWish } from './props/suites.js'
import type { OptionValues } from './sandbox/options.js'

export type { Place, Places } from './house/place.js'
export type { Look, P2, P3, Rect, Side } from './house/schema.js'
export type { RoomWhere as Where, Thing, ThingFields, WhereDoor, Zone, ZoneWall } from './props/room.js'
export type { SuiteInfo, SuiteName, SuiteStep, SuiteSummary, SuiteWish } from './props/suites.js'
export type { Dice } from './sandbox/dice.js'
export type { Options, OptionsOf } from './sandbox/options.js'

/** Lists in lists are fine, and what is false or undefined is left out: `set.full > 0.5 && thing('plant', { … })`. */
export type Things = Thing | readonly Things[] | false | null | undefined
/** What the function of such a file gives back. */
export interface RoomMade {
  /** Several ways to furnish it, the one that is liked best first. The first in which all has room is taken, else the best one. */
  arrangements?: readonly Things[]
  /** What comes after that in every one of them; without `arrangements` all there is. */
  things?: readonly Things[]
  /** Colors that go together, for all that is in it. Any look of the house or the room is stronger. */
  look?: Look
  /** In the place of those of the house. */
  walls?: Surface
  floor?: Surface
}

declare global {
  /** Bands at the ends and sides with an aisle through a wide middle. */
  function roomAreas(strips: Strips): Areas
  /** Centres for groups in rows, with space for their aisles included in width and depth. */
  function roomGrid(rects: readonly Rect[], spacing: Spacing): Cell[]
  /** Names something and says where it stands, or at once what is wrong with that. Give back what it returns. */
  function thing(name: string, fields: ThingFields): Thing
  /** Floor space needed, options and spare order of a furniture suite (or all suites when called without a name). */
  function suiteInfo(): SuiteSummary[]
  function suiteInfo(name: SuiteName | string, options?: OptionValues): SuiteInfo
  /** Things that make up a named furniture suite ("seating", "dining", "sleeping") at a place. */
  function suite(name: SuiteName | string, wish: SuiteWish): Thing[]
}
