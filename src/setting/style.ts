/** What the layout of a place knows about the houses in it: how much room they need, and who makes one. */
import type { House, P2 } from '../house/schema.js'

export interface PlotFacts {
  id: string
  at: 'square' | 'way'
  /** On its side of the way or around the square, from 1. */
  number: number
  /** The largest house that has room there: width and depth of the rectangle around its outer walls. */
  room: P2
  /** From that rectangle to the next plot, seen from the front of the house, up to 20 m. */
  free: { left: number; right: number; back: number }
}

export interface Style {
  /** Width and depth of the largest house beside a way, and how far its front may be from the edge of the way. */
  room: { wide: readonly [number, number]; deep: number; setback: readonly [number, number] }
  /**
   * One house with its front in the south, no larger than the room. It knows of no other house, and the same facts and
   * the same seed always give the same one.
   */
  house(plot: PlotFacts, seed: string): House
}
