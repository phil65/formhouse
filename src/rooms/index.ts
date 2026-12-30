/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Meta } from '../meta.js'
import type { Options } from '../sandbox/options.js'

interface Standard {
  meta: Meta
  load: () => Promise<{ default: string; options: Options }>
}

/** The rooms that come along, by their kinds. Their texts are only loaded when somebody wants them. */
export const STANDARD_ROOM: Record<string, Standard> = {
  bath: {
    meta: {
      about: 'A bathroom: a tub or a shower, a basin, a toilet, and a washing machine where there is room',
      roles: ['bath'],
      tags: [],
    },
    load: () => import('./bath.js'),
  },
  bedroom: {
    meta: {
      about: 'A bedroom: a bed for one or two, a wardrobe, and what else there is room for',
      roles: ['bedroom'],
      tags: [],
    },
    load: () => import('./bedroom.js'),
  },
  cafe: {
    meta: {
      about: 'A cafe with cakes at the counter, little tables in the light and a soft seat in a corner',
      roles: ['cafe'],
      tags: ['city', 'cosy'],
    },
    load: () => import('./cafe.js'),
  },
  children: {
    meta: {
      about: "A children's room: beds along the walls, a low shelf for toys, a desk, and a rug to play on",
      roles: ['children'],
      tags: [],
    },
    load: () => import('./children.js'),
  },
  dining: {
    meta: {
      about: 'A dining room: a table with chairs around it, and a dresser for what goes on it',
      roles: ['dining'],
      tags: [],
    },
    load: () => import('./dining.js'),
  },
  kitchen: {
    meta: {
      about: 'A kitchen: units with a sink, a stove and a fridge along a wall, and a table where there is room for one',
      roles: ['kitchen'],
      tags: [],
    },
    load: () => import('./kitchen.js'),
  },
  library: {
    meta: {
      about: 'A library with tall bookcases, a ladder and reading tables with lamps by the windows',
      roles: ['library'],
      tags: ['wood', 'cosy'],
    },
    load: () => import('./library.js'),
  },
  living: {
    meta: {
      about: 'A living room: a sofa, a low table and seats; a large one also has a corner to read, to work or to eat',
      roles: ['living'],
      tags: [],
    },
    load: () => import('./living.js'),
  },
  shop: {
    meta: {
      about: 'A shop with a window display, shelves and islands of goods and a counter for wrapping purchases',
      roles: ['shop'],
      tags: ['village', 'city'],
    },
    load: () => import('./shop.js'),
  },
  study: {
    meta: {
      about: 'A study: a desk with light from a window, shelves, and a chair to read in',
      roles: ['study'],
      tags: [],
    },
    load: () => import('./study.js'),
  },
  tavern: {
    meta: {
      about: 'A tavern with shared tables, benches, beer on tap and a fire in the hearth',
      roles: ['tavern'],
      tags: ['rustic', 'medieval', 'camp'],
    },
    load: () => import('./tavern.js'),
  },
  workshop: {
    meta: {
      about: 'A workshop with tools over the bench, a machine for the trade and space to assemble work in daylight',
      roles: ['workshop'],
      tags: ['industrial', 'wood', 'metal'],
    },
    load: () => import('./workshop.js'),
  },
}

export const isStandardRoom = (kind: string): boolean => Object.hasOwn(STANDARD_ROOM, kind)
