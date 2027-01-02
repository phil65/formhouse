/**
 * Types for the file of a furniture suite, "seating.suite.ts". `import type { Dice, OptionsOf, Where } from 'formhouse/suite'`
 * also tells an editor what `thing` is, which is there in every such file.
 */
import type { P2 } from './house/schema.js'
import type { Thing, ThingFields } from './props/room.js'

export type { Place, Places } from './house/place.js'
export type { P2, P3, Rect, Side, Surface } from './house/schema.js'
export type { Access } from './house/ways.js'
export type { Thing, ThingFields, ZoneWall } from './props/room.js'
export type { SuiteWhere as Where } from './props/suite.js'
export type { Dice, OptionValues } from 'madmanscript/options'
export type { OptionsOf, PieceChoice, Weights } from './piece.js'
export type { Options } from './sandbox/options.js'

/** Lists in lists are fine, and what is false or undefined is left out: `set.full > 0.5 && thing('sidetable', { … })`. */
export type Things = Thing | readonly Things[] | false | null | undefined

/** What the function of a suite file gives back. */
export interface SuiteMade {
  /** Minimum floor size [width, depth] in metres needed for the core pieces and clearance. */
  minSize: P2
  /** Comfortable floor size [width, depth] in metres with full clearance and optional pieces. */
  idealSize?: P2
  /** Names of optional pieces in strict drop order: first dropped first, last kept longest. */
  drop?: readonly string[]
  /** Several arrangements, the one liked best first. Each gets `things` as well. */
  arrangements?: readonly Things[]
  /** What comes after that in every arrangement; without `arrangements`, all there is. */
  things?: readonly Things[]
}

declare global {
  /** Names something and says where it stands, or at once what is wrong with that. Give back what it returns. */
  function thing(name: string, fields: ThingFields): Thing
}
