/**
 * Types for the file of a piece, "armchair.prop.ts". `import type { Dice, OptionsOf, Where } from 'formhouse/piece'` also
 * tells an editor what `part`, `put`, `group`, `box`, `arc`, `arcPoints`, `offset` and `cutAll` are, which are there in every such file.
 */
import type { OptionsOf as BaseOptionsOf } from 'madmanscript/options'
import type { PieceChoice } from './house/look.js'
import type { Cut, P2, P3, Part } from './house/schema.js'
import type { BoxBounds, Put, PutFields } from './props/program.js'
import type { Options } from './sandbox/options.js'

export type { PieceChoice } from './house/look.js'
export type { Cut, Joint, OptionValue, P2, P3, Part, Weights } from './house/schema.js'
export type { BoxBounds, Put, PutFields, Where } from './props/program.js'
export type { Dice } from 'madmanscript/options'
export type { Options } from './sandbox/options.js'

/** Like `madmanscript/options`'s `OptionsOf`, with `means: 'piece'` options accepting a name, list or weights. */
export type OptionsOf<Own extends Options> = {
  [Name in keyof Own]: Own[Name] extends { means: 'piece' } ? PieceChoice : BaseOptionsOf<Own>[Name]
}

/** Everything of a part but its name. */
export type PartFields = Omit<Part, 'name'>
/** Lists in lists are fine, and what is false or undefined is left out: `set.pillow && part('pillow', { … })`. */
export type PieceParts = readonly (Part | Put | PieceParts | false | null | undefined)[]
/** Move, turn or mirror several parts (or nested groups) as one. */
export interface GroupFields {
  parts: PieceParts
  /** Translation [x, y, z] in metres, applied after mirroring and turning. */
  at?: P3
  /** Pivot point [x, y, z] for `rotate` or `toward`; default [0, 0, 0]. */
  about?: P3
  /** Degrees around z, or [x, y, z] degrees around x, then y, then z. */
  rotate?: number | P3
  /** Turn so that up (+z) points from `about` toward this point. */
  toward?: P3
  /** Mirror the whole group across x, y or both before turning and moving. */
  mirror?: 'x' | 'y' | 'xy'
}
/** What the function of such a file gives back. */
export interface PieceMade {
  /** Catalog type whose name, power, use and rules of placing this custom piece shares. */
  as?: string
  name?: string
  /** Its lower edge above the floor, where the house says nothing else. */
  lift?: number
  parts: PieceParts
}

declare global {
  /** For calculations, a hex color as it is or a material's fallback color, usually the option's default. */
  function baseColor(value: string, fallback?: string): string
  /** Makes one shape, or says at once what is wrong with it. Give back what it returns. */
  function part(name: string, fields: PartFields): Part
  /** Puts a piece from another file on this one. Give back what it returns. */
  function put(id: string, fields: PutFields): Put
  /** Moves, turns or mirrors several parts (or nested groups) as one, returning plain parts prefixed with `name`. */
  function group(name: string, fields: GroupFields): (Part | Put)[]
  /** Outer edges and size of one or more parts, rounded to a tenth of a millimetre. */
  function box(parts: Part | PieceParts): BoxBounds
  /** `path` and `bend` of a lying part of a circle, for a tube or a `repeat`: degrees, 0 is to the right and 90 at the back. */
  function arc(fields: { center?: P2; radius: number; from?: number; to?: number; z?: number }): {
    path: P3[]
    bend: number
    closed?: true
  }
  /** 2D corners on a circle or ellipse, for an `outline` or `holes`: degrees, 0 is to the right and 90 up. */
  function arcPoints(fields: { center?: P2; radius: number | P2; from?: number; to?: number; steps?: number }): P2[]
  /** Shifts every edge of a 2D outline outwards (`by > 0`) or inwards (`by < 0`) with sharp corners. */
  function offset(points: P2[], by: number): P2[]
  /**
   * Takes the same shapes out of several parts, which it gives back: each gets what goes through it, the others stay as they are.
   * A part with `mirror` or `repeat` that is cut becomes one for each copy, "slat 1" and so on.
   */
  function cutAll(parts: Part | PieceParts, cuts: readonly Cut[]): Part[]
}
