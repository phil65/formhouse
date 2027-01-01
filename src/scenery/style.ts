/**
 * What the layout of a place knows about the houses in it: how much room they need, and who makes one. A style is built
 * in, or a file somebody writes, with these types for it.
 */
import type { OptionValues } from 'madmanscript/options'
import type { House } from '../house/schema.js'
import type { Options } from '../sandbox/options.js'
import type { Used } from './uses.js'

/** What lies beside a plot; `water` in sight, with no house between. Of a front it is always the street or the square. */
export type Edge = 'street' | 'square' | 'neighbour' | 'open' | 'water'

/** What a house may know of the plot it stands on: never another house. */
export interface StylePlot {
  /** `square-3`, `mill-lane-l3` or `block-2-1-s3`. */
  id: string
  at: 'square' | 'way' | 'free'
  /** On its side of the way or of the block, or around the square, from 1. */
  number: number
  /** The room there is, in metres: x from 0 to `wide`, y from 0, where the front is, to `deep`. */
  wide: number
  deep: number
  /** As one sees them from the street: `front` is where one comes from. `neighbour`: the next plot is less than 8 m away. */
  edges: { front: Edge; right: Edge; back: Edge; left: Edge }
  /** Metres to the next plot, up to 20; water doesn't count. */
  free: { left: number; right: number; back: number }
  /** How much higher the hill is 5 m beyond each side than the plot, which is level; lower is less than 0. */
  slope: { front: number; right: number; back: number; left: number }
  /** How near it is to the middle of the place: 1 at the square, 0 at the edge. */
  central: number
  /** It is no place in a village: somebody wants this one home by itself. */
  alone?: true
  /** Keep roofs within the frontage of a continuous row. */
  row?: true
  /** A draw from 0 to 1 shared by the houses of a garden street. */
  street?: number
  /**
   * What its houses are for besides living in, along the street from the left: `cafe`, `bakery`. Only for a style that hears it.
   * Empty: only homes. Left out: nobody has said anything. A style takes as many as it has fronts, and says it of the room behind
   * each of them: `use: 'cafe'`.
   */
  use?: readonly Used[]
}

/** What a style may hear besides what every one does, with `export const hears = ['wishes', 'use']`. */
export const HEARD = ['wishes', 'use'] as const
export type Heard = (typeof HEARD)[number]

/** In the place of a house: what somebody wants can't be, and that is no fault of the style. */
export interface Refusal {
  /** What doesn't fit, and what would: `a bungalow has one storey: leave out storeys`. */
  refuse: string
  /** The field it is about, `options.storeys`, `wishes.bedrooms` or `plot.wide`. */
  at: string
}

/** How large the plots of a style are, in metres. Around the square all are as wide as the narrowest, or some 10.6. */
export interface StyleRoom {
  /** Width on a continuous row, if a style can build narrower there. */
  row?: readonly [number, number]
  wide: readonly [number, number]
  deep: number
}

/** Metres a plot can have at all. */
export const WIDE = [6, 24] as const
export const DEEP = [6, 30] as const

export interface Room extends StyleRoom {
  /** How far a front may be from the edge of the way. */
  setback: readonly [number, number]
}

/** Of a style that says nothing about it. */
export const ROOM: Room = { wide: [11, 16], deep: 18, setback: [0.6, 2.4] }

/** One that is built in. */
export interface Style {
  room: Room
  options: Options
  /**
   * One house with its front in the south, no larger than the room. It knows of no other house, and the same facts, the
   * same seed and the same options always give the same one. `set` has every option.
   */
  house(plot: StylePlot, seed: string, set: OptionValues): House
}
