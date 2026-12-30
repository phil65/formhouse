/**
 * Types for the file of a piece, "armchair.prop.ts". `import type { Dice, OptionsOf, Where } from 'formhouse/piece'` also
 * tells an editor what `part` and `put` are, which are there in every such file.
 */
import type { Part } from './house/schema.js'
import type { Put, PutFields } from './props/program.js'

export type { Joint, Part } from './house/schema.js'
export type { Put, PutFields, Where } from './props/program.js'
export type { Dice } from './sandbox/dice.js'
export type { Options, OptionsOf } from './sandbox/options.js'

/** Everything of a part but its name. */
export type PartFields = Omit<Part, 'name'>
/** Lists in lists are fine, and what is false or undefined is left out: `set.pillow && part('pillow', { … })`. */
export type PieceParts = readonly (Part | Put | PieceParts | false | null | undefined)[]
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
  /** Makes one shape, or says at once what is wrong with it. Give back what it returns. */
  function part(name: string, fields: PartFields): Part
  /** Puts a piece from another file on this one. Give back what it returns. */
  function put(id: string, fields: PutFields): Put
}
