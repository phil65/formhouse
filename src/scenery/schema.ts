/**
 * A scenery: a whole village from a small file, and what grows from it. Plain data, no three.js types. Metres and
 * degrees as in a house: x = east, y = north; a paved square lies around [0, 0], the ways lead out from it.
 */
import type { Paving } from './paved.js'
import type { Changes, House, Look, P2, Part, Rect, Surface } from '../house/schema.js'
import type { Climate } from './climate.js'
import type { Brush, Species } from './species.js'
import type { Foliage, TreesSaid } from './foliage.js'
import type { Horizon } from './horizon.js'
import type { GroundKind } from './kinds.js'
import type { LayoutSaid, RailTrack, Streets } from './layouts/types.js'
import type { OutsideWords } from './outside/words.js'
import type { Used, UsesSaid } from './uses.js'
import type { Side, WaterKind as NaturalWater, WaterSaid } from './water/words.js'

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
  /** Local planting and the tint of grass. */
  climate?: Climate
  ground?: {
    /** What the place lies on; default what the style proposes, else a meadow. */
    kind?: GroundKind
    /** `#rrggbb`, in the place of the kind's own color. */
    color?: string
    /** Metres a side; default 340. */
    size?: number
    /** How far the highest point is above the square, in metres; default 0. */
    hills?: number
    /** Streets and squares of earth, as the lanes of a village are, and not of stone. */
    unpaved?: true
    /** What is far beyond the edge, only to look at; default nothing. */
    horizon?: Horizon
  }
  /**
   * All the water there is: `sea`, `river`, `lake`, or some of them with a side or a name, such as `{ sea: south, river: Mill
   * Brook }`. Default what the look says, else the style; else a beach has a sea, and other grounds nothing.
   */
  water?: WaterSaid
  /** A settlement by kind or a drawing of its streets. Choose one of layout, village and city. */
  layout?: LayoutSaid
  /** Houses around a square and along winding ways. */
  village?: {
    /** How many. */
    houses: number
    /** Their names, 1 to 5; default three without a name of their own. */
    ways?: string[]
  }
  /** Blocks between straight ways that cross. */
  city?: {
    /** From north to south, told from the west: their names, or how many, 2 to 6; default 4. */
    avenues?: string[] | number
    /** From west to east, told from the south: their names, or how many, 2 to 8; default 4. */
    streets?: string[] | number
    /** How many; default one on each plot, up to 100. */
    houses?: number
    /** Metres beyond the last ways in which the city thins out; default 110, and 0 for open land right there. */
    outskirts?: number
  }
  /**
   * Shops, cafés and more where many come by: how often each is there beside the others, such as `{ cafe: 3, bakery: 1 }`, or
   * `mixed`. Left out: only homes. A style has to hear it.
   */
  uses?: UsesSaid
  /**
   * The style of the one building on the site that a layout keeps for it: `lighthouse`, or any other. Left out, a park is
   * there. A village finds a site for it, `green`, only then. In `changes` the id of the site, such as `quay`, sets the rest
   * of it, or a landmark on another site.
   */
  landmark?: string
  /** How many; default 60, on another ground than a meadow what suits it. Or how many and how they look: `{ count: 60, kind: 'leafy', season: 'autumn' }`. */
  trees?: number | TreesSaid
  /** What stands around the houses: on the square, along the ways, in gardens and fields. What is left out suits the ground; `none`: nothing. */
  outside?: Partial<OutsideWords> | 'none'
  /** What the style and all pieces in the houses hear, or the name of a file with that. */
  look?: string | Look
  /**
   * Changes by hand, by the id of a plot: what is different there, or no house at all. By that of a way or a block, such as
   * `mill-lane` or `block-1-2`: `from`, `options`, `look`, `seed`, `garden`, `wishes` and `use` of all its houses, or `none`. Or by that of a
   * thing outside, such as `fountain` or `mill-lane-lamp-2`: `none`, or its `from`, `options`, `seed`, `look` and `changes`.
   */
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
  /** What it is for: `cafe`, or for a row of houses each of them from the left; `home`: nothing else. */
  use?: Used | Used[]
  /** By the id of something in the house. */
  changes?: Changes
  /** What is around its garden, or `open` or `none`. */
  garden?: OutsideWords['gardens']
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
  /** A finished house standing on its own ground, independent of the streets. */
  free?: boolean
  /** `square-3`, or the way, its side in walking order and a number: `mill-lane-l3`. In a city its block, the side and a number: `block-2-1-s3`. */
  id: string
  /** Of the way it is at; none at the square. */
  way?: string
  /** Of the block it is in, in a city. */
  block?: string
  /** It is the site of a landmark, `quay` or `hilltop` in a layout, `green` in a village or a city: nothing that is said about its way counts for it. */
  site?: string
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
  /** The style has heard what is wished for its rooms: the inside it brought is made for that. */
  heard?: true
}

export type Pavement = number | 'fronts'

export interface Way {
  /** Beside the road, in metres or up to the houses. A pair gives left and right along the line. */
  walk?: Pavement | [Pavement, Pavement]
  /** Of the road between the kerbs. */
  surface?: Surface
  /** Metres above the road, 0.12 by default. At zero the road and pavement share a surface. */
  kerb?: number
  is?: 'street' | 'lane' | 'alley' | 'footpath' | 'stairs'
  /** Metres above the plain at each point of the line. */
  levels?: number[]
  id: string
  name: string
  /** Along its centre. At a junction the streets of a layout share a point. */
  line: P2[]
  wide: number
  /** It comes from beyond the edge, too. */
  through?: true
  /** What it ends at, its own id for a dead end. Left out, it goes on beyond the edge. */
  until?: string
}

/** What lies between the ways of a city, from kerb to kerb: always at rotation 0. Around its edge one walks. */
export interface Block extends Box {
  /** `block-2-1`: its column from the west and its row from the south. The strips beyond the last ways have none. */
  id?: string
  /** So far from its edge it is paved, higher than the ways: a strip may be all paved. */
  walk: number
  /** The square, or a park: a block with `none`. Else there are houses. */
  is?: 'square' | 'park'
}

export interface City {
  /** Their column from the west, their row from the south: `block-1-1` is the one in the south-west. */
  blocks: Block[]
  /** West, south, east and north: as far as people walk beside the ways. */
  bounds: Rect
  /** Where one walks across a way, from west to east at rotation 0. */
  crossings: Box[]
  /** Not there where the city ends at its last ways. */
  outskirts?: Outskirts
}

/** Where a car can stand: its middle, and its front in the south at rotation 0. */
export type Bay = Pick<Box, 'at' | 'rotation'>

/** A piece of land beyond the last ways of a city, its front at a way or a lane. It lies on the ground as that is. */
export interface Lot extends Box {
  kind: 'house' | 'shed' | 'parking' | 'green' | 'field'
  /** Those of a field. */
  strips?: Field['strips']
  /** What of it is paved. */
  paved?: (Box & { surface: Surface })[]
  bays?: Bay[]
  /** Hedges, fences or walls in one piece. */
  border?: { surface: Surface; wide: number; high: number; lines: P2[][] }
}

/** The belt in which a city ends little by little: its ways go on through it. */
export interface Outskirts {
  /** Metres from the last pavements to where it ends. */
  wide: number
  /** Narrow ways between those that lead out, piece by piece. */
  lanes: { line: P2[]; wide: number }[]
  /** Pavements that go on beside the ways up to the lanes. */
  walks: Box[]
  lots: Lot[]
  /** Low ones that are made for it, `outskirts-1` and so on. No plot has these ids. */
  houses: GrownHouse[]
}

export type WaterKind = NaturalWater | 'canal'

/** A sea, river, lake or canal. Its surface is level, and lies over the ground wherever that is lower. */
export interface Water {
  /** Its mesh has this name. A canal has its own id, the others that of their kind. */
  id: string
  kind: WaterKind
  name?: string
  surface: Surface
  /** How high its surface is; that of all water in a place is the same. */
  level: number
  /** Around its surface, counter-clockwise: also what of it lies beyond the edge of the place. A river that flows into the sea ends there. */
  outline: P2[]
  /** Of a sea: where it is. */
  side?: Side
  /** Of a river or canal: its middle, the way it flows, and how wide it is at each of these points. */
  line?: P2[]
  wide?: number[]
  /** One can walk on it. */
  frozen?: true
}

/** Boards or stones over water. Its box is `half` as long and as wide as it is; at rotation 0 it goes from west to east. */
export interface Deck extends Box {
  /** `mill-lane-bridge`, `mill-lane-jetty`: the thing outside with this id is what it looks like. */
  id: string
  /** The way that leads there, and the water below. */
  way: string
  water: string
  /** Where one walks at its ends, and how much higher that is in the middle: an arch, `rise * (1 - t * t)` with t from -1 to 1. */
  height: number
  rise: number
}

export interface Waters {
  waters: Water[]
  /** What lies under it and at its edge. */
  bed: Surface
  bridges: Deck[]
  /** Each from the end of a way out into the water. */
  jetties: Deck[]
}

/** Heights on a square grid, row by row from the south-west: (count + 1)² of them. */
export interface Ground {
  /** What it is made of and what grows on it; a meadow when it isn't there. */
  kind?: GroundKind
  /** In the place of the kind's own. `groundSurfaces` has all surfaces. */
  color?: string
  /** No street is of stone. */
  unpaved?: true
  /** What is far beyond its edge. It is only drawn: `heightAt` doesn't know it. */
  horizon?: Horizon
  size: number
  /** Cells a side. */
  count: number
  heights: number[]
}

export interface Tree {
  at: P2
  /** The linden is the old one on the square, where the ground has one. */
  kind: 'linden' | 'round' | 'fir' | 'pine' | 'palm' | 'bare' | 'snowfir' | 'shrub'
  /** When present, this grows in place of the plain shape in kind. */
  species?: Species
  brush?: Brush
  /** For rows planted in a field. */
  field?: string
  /** 1 is the natural size of the species, otherwise some 6 m high, of a shrub 1 m. */
  size: number
  rotation: number
  /** The way it stands along, with others of its kind. */
  way?: string
}

/** Something that stands outside by itself: a fountain, a lamp, a bench. Its box is the room it takes, its front in the south at rotation 0. */
export interface OutsideThing extends Box {
  /** `fountain`, `bench-2`, `square-lamp-1`, or with the way it is at: `mill-lane-lamp-3`. */
  id: string
  /** What it looks like: one of `pieces`. */
  piece: string
  /** How high it stands. */
  height: number
  /** Of what has one: where its light is, [east, north, up] in the place. Nothing shines by itself: that is for a host at night. */
  light?: [number, number, number]
}

/** A piece of land in strips, side by side from its left to its right. */
export interface Field extends Box {
  /** `field-1`; a bed in a garden has none. */
  id?: string
  /** What is on them, and how high that is. */
  strips: { surface: Surface; high: number }[]
  /** Lines of hedges at its edges. */
  hedges?: P2[][]
}

/** What is around a house. */
export interface Garden {
  /** That of its plot, or of a block that is a park. */
  id: string
  /** From the front door to the way or the square, or to a yard of the house itself. */
  path?: { line: P2[]; wide: number }
  border?: { kind: 'hedge' | 'fence' | 'wall'; color?: string; lines: P2[][] }
  /** Where the path goes through the border. */
  gate?: Box
  bed?: Field
}

/** All that stands and grows around the houses, but for the trees. */
export interface Outside {
  /** The shapes of the things, each once. */
  pieces: Record<string, { name?: string; parts: Part[] }>
  things: OutsideThing[]
  gardens: Garden[]
  fields: Field[]
}

export interface Region {
  id: string
  height: number
  bounds: Rect
  area: number
  /** Disjoint convex pieces and their exposed edges, with occupied land on the left. */
  pieces: P2[][]
  edges: [P2, P2][]
}

export interface Grown {
  paving?: Paving
  /** The ground of free houses, smallest first. */
  regions?: Region[]
  /** Before water changes the ways. */
  layout?: Streets & { houses: number }
  /** Paving between the ways and the houses of a row. */
  fronts?: (Box & { levels?: [left: number, right: number, door: number] })[]
  /** Unbuilt outer lanes drawn as paths until they have houses. */
  paths?: string[]
  seed: number
  style: string
  ground: Ground
  /** Not there in a place without water. */
  water?: Waters
  /** Its paving. */
  square: P2[]
  ways: Way[]
  /** Surface railway, tram and light-rail tracks. */
  rails?: RailTrack[]
  /** Only there in a city. */
  city?: City
  /** All there are, from the square outwards. */
  plots: Plot[]
  /** World-space ground footprints for plots whose terrace and levelling follow the house outline instead of the plot rectangle. */
  footprints?: Record<string, P2[][]>
  /** The plot that gets the next house: the first one after the last house that isn't to stay empty. */
  next?: string
  houses: GrownHouse[]
  climate?: Climate
  trees: Tree[]
  /** How they look, where that isn't simple and in summer. */
  foliage?: Foliage
  /** Not there in a place that was grown before there was such a thing. */
  outside?: Outside
}

/** No place has more. */
export const MOST_HOUSES = 100
/** What applies where the file says nothing. */
export const USUAL = {
  seed: 1,
  size: 340,
  hills: 0,
  ways: ['Way 1', 'Way 2', 'Way 3'],
  outskirts: 110,
}
