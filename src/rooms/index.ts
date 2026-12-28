/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

interface Standard {
  about: string
  load: () => Promise<{ default: string; options: Options }>
}

/** The rooms that come along, by their kinds. Their texts are only loaded when somebody wants them. */
export const STANDARD_ROOM: Record<string, Standard> = {
  bath: {
    about: 'A bathroom: a tub or a shower, a basin, a toilet, and a washing machine where there is room',
    load: () => import('./bath.js'),
  },
  bedroom: {
    about: 'A bedroom: a bed for one or two, a wardrobe, and what else there is room for',
    load: () => import('./bedroom.js'),
  },
  children: {
    about: "A children's room: beds along the walls, a low shelf for toys, a desk, and in the middle a rug to play on",
    load: () => import('./children.js'),
  },
  dining: {
    about: 'A dining room: a table with chairs around it, and a dresser for what goes on it',
    load: () => import('./dining.js'),
  },
  kitchen: {
    about: 'A kitchen: units with a sink, a stove and a fridge along a wall, and a table where there is room for one',
    load: () => import('./kitchen.js'),
  },
  living: {
    about: 'A living room: a sofa, a low table and seats; a large one also has a corner to read, to work or to eat',
    load: () => import('./living.js'),
  },
  study: {
    about: 'A study: a desk with light from a window, shelves, and a chair to read in',
    load: () => import('./study.js'),
  },
}

export const isStandardRoom = (kind: string): boolean => Object.hasOwn(STANDARD_ROOM, kind)
