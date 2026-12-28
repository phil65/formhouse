/**
 * What the layout of a place knows about the houses in it: how much room they need, and who makes one. A style is built
 * in, or a file somebody writes, with these types for it.
 */
import type { House } from '../house/schema.js'
import type { OptionValues, StyleOptions } from './options.js'

/** What lies beside a plot. */
export type Edge = 'street' | 'square' | 'neighbour' | 'open'

/** What a house may know of the plot it stands on: never another house. */
export interface StylePlot {
  /** `square-3` or `mill-lane-l3`. */
  id: string
  at: 'square' | 'way'
  /** On its side of the way or around the square, from 1. */
  number: number
  /** The room there is, in metres: x from 0 to `wide`, y from 0, where the front is, to `deep`. */
  wide: number
  deep: number
  /** As one sees them from the street: `front` is where one comes from. `neighbour`: the next plot is less than 8 m away. */
  edges: { front: Edge; right: Edge; back: Edge; left: Edge }
  /** Metres to the next plot, up to 20. */
  free: { left: number; right: number; back: number }
  /** How much higher the hill is 5 m beyond each side than the plot, which is level; lower is less than 0. */
  slope: { front: number; right: number; back: number; left: number }
}

/** Chance by name: the same name on the same plot is always the same number, so each decision needs one of its own. */
export interface Dice {
  between(name: string, from: number, to: number): number
  /** Both included. */
  whole(name: string, from: number, to: number): number
  pick<T>(name: string, list: readonly T[]): T
  /** True for this share of all plots, from 0 to 1. */
  chance(name: string, share: number): boolean
}

/** How large the plots of a style are, in metres. Around the square all are as wide as the narrowest, or some 10.6. */
export interface StyleRoom {
  wide: readonly [number, number]
  deep: number
}

export interface Room extends StyleRoom {
  /** How far a front may be from the edge of the way. */
  setback: readonly [number, number]
}

/** Of a style that says nothing about it. */
export const ROOM: Room = { wide: [11, 16], deep: 18, setback: [0.6, 2.4] }

/** One that is built in. */
export interface Style {
  room: Room
  options: StyleOptions
  /**
   * One house with its front in the south, no larger than the room. It knows of no other house, and the same facts, the
   * same seed and the same options always give the same one. `set` has every option.
   */
  house(plot: StylePlot, seed: string, set: OptionValues): House
}
