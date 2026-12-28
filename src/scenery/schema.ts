/**
 * A scenery: a whole village from a small file, and what grows from it. Plain data, no three.js types. Metres and
 * degrees as in a house: x = east, y = north; a paved square lies around [0, 0], the ways lead out from it.
 */
import type { Changes, House, Look, P2, Rect } from '../house/schema.js'
import type { GroundKind } from './kinds.js'

/** What somebody writes. Everything else follows from it, always the same way within one release. */
export interface Scenery {
  /** A trial: another release may lay out the same file differently. */
  version?: 0
  /** A whole number; another one is another place. Default 1. */
  seed?: number
  /** One of `STYLES`, or what the host knows a style file by. */
  style: string
  /** What the style has to set, by name; only what is to differ from its defaults. */
  options?: Record<string, number | string | boolean>
  ground?: {
    /** What the place lies on; default what the style proposes, else a meadow. */
    kind?: GroundKind
    /** `#rrggbb`, in the place of the kind's own color. */
    color?: string
    /** Metres a side; default 340. */
    size?: number
    /** How far the highest point is above the square, in metres; default 0. */
    hills?: number
  }
  village: {
    /** How many. */
    houses: number
    /** Their names, 1 to 5; default three without a name of their own. */
    ways?: string[]
  }
  /** How many; default 60, on another ground than a meadow what suits it. */
  trees?: number
  /** What the style and all pieces in the houses hear, or the name of a file with that. */
  look?: string | Look
  /** Changes by hand, by the id of a plot: what is different there, or no house at all. */
  changes?: Record<string, PlotChange | 'none'>
}

/** What somebody wants of the rooms of a house. What it has no place for is told, and is no error. */
export interface Wishes {
  /** How many rooms to sleep in, those for children and guests as well. */
  bedrooms?: number
  baths?: number
  /** Others there must be. */
  rooms?: ('living' | 'kitchen' | 'dining' | 'study' | 'sitting' | 'children' | 'guestroom' | 'storeroom')[]
  /** On which side the kitchen lies, seen from the street. */
  kitchen?: 'front' | 'back' | 'left' | 'right'
}

/** What is different on one plot. Everything else stays where it is. */
export interface PlotChange {
  /** Another one is another house. */
  seed?: number
  /** One by one, over those of the scenery. */
  options?: Record<string, number | string | boolean>
  /** Another style for this house. */
  from?: string
  /** Laid over that of the scenery. */
  look?: string | Look
  /** What the house is called. */
  name?: string
  /** What its rooms are to be, once somebody goes in (`growInsides`). */
  wishes?: Wishes
  /** By the id of something in the house. */
  changes?: Changes
  /** This house in the place of one of the style, as it is: `freezeScenery` writes that. Its front is in the south. */
  house?: House
  /** It lies in the plot as its own coordinates say: x from 0 to the plot's width, y from 0 at the front. Without it, its front is where the plot begins. */
  inPlot?: true
}

/**
 * A house in a few lines: the style that makes it, and what is to be different. It stands in a house file in the place of
 * floors, walls and all the rest; `growHouse` makes a `House` of it.
 */
export interface StyledHouse extends Omit<PlotChange, 'from' | 'house' | 'inPlot'> {
  /** That of a house. */
  version?: 1
  /** The style: one of `STYLES`, or what the host knows a style file by. */
  from: string
  /** The room there is for the house and its garden, in metres; default the largest its style asks for. */
  plot?: { wide?: number; deep?: number }
  /** `false`: only what one sees from outside. */
  inside?: boolean
}

/** A rectangle that stands anywhere on the plan: its middle, its half width and depth. At rotation 0 its front is in the south. */
export interface Box {
  at: P2
  /** Degrees counter-clockwise. */
  rotation: number
  half: P2
}

/** The room for one house, level, also when none stands there. */
export interface Plot extends Box {
  /** `square-3`, or the way, its side seen from the square and a number: `mill-lane-l3`. */
  id: string
  /** Of the way it is at; none at the square. */
  way?: string
  /** How high the ground is there. */
  height: number
}

export interface GrownHouse extends Box {
  /** That of its plot. */
  id: string
  height: number
  /** In coordinates of its own, its front in the south; `at` is the middle of the rectangle around its outer walls. */
  house: House
  /** That rectangle, in the house's own coordinates. */
  walls: Rect
  /** It stands in for one of the style that can't be shown. */
  plain?: true
  /** The house's own coordinates are those of the plot. */
  inPlot?: true
}

export interface Way {
  id: string
  name: string
  /** From the square outwards. */
  line: P2[]
  wide: number
}

/** Heights on a square grid, row by row from the south-west: (count + 1)² of them. */
export interface Ground {
  /** What it is made of and what grows on it; a meadow when it isn't there. */
  kind?: GroundKind
  /** In the place of the kind's own. `groundSurfaces` has all surfaces. */
  color?: string
  size: number
  /** Cells a side. */
  count: number
  heights: number[]
}

export interface Tree {
  at: P2
  /** The linden is the old one on the square, where the ground has one. */
  kind: 'linden' | 'round' | 'fir' | 'pine' | 'palm' | 'bare' | 'snowfir' | 'shrub'
  /** 1 is some 6 m high, of a shrub 1 m. */
  size: number
  rotation: number
}

export interface Grown {
  seed: number
  style: string
  ground: Ground
  /** Its paving. */
  square: P2[]
  ways: Way[]
  /** All there are, from the square outwards. */
  plots: Plot[]
  /** The plot that gets the next house: the first one after the last house that isn't to stay empty. */
  next?: string
  houses: GrownHouse[]
  trees: Tree[]
}

/** What applies where the file says nothing. */
export const USUAL = { seed: 1, size: 340, hills: 0, ways: ['Way 1', 'Way 2', 'Way 3'] }
