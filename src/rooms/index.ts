/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Meta } from '../meta.js'
import type { Options } from '../sandbox/options.js'

interface Standard {
  meta: Meta
  load: () => Promise<{ default: string; options: Options }>
}

/** The rooms that come along, by their kinds. Their texts are only loaded when somebody wants them. */
export const STANDARD_ROOM: Record<string, Standard> = {
  backroom: {
    meta: {
      about: 'Behind a shop, a bakehouse, a galley for a café or a store for deliveries from the yard',
      roles: ['backroom'],
      tags: ['industrial', 'city'],
    },
    load: () => import('./backroom.js'),
  },
  barber: {
    meta: {
      about: 'A barber with hydraulic chairs facing mirrors and wash basins and a bench to wait by the window',
      roles: ['barber'],
      tags: ['city', 'midcentury'],
    },
    load: () => import('./barber.js'),
  },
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
      about: 'A bedroom: a bed for one or two, a wardrobe, and a desk or a chair to read in where there is room',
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
  classroom: {
    meta: {
      about: 'A classroom with a board, a teacher facing the entrance and desks in rows or study groups',
      roles: ['classroom'],
      tags: ['contemporary', 'city'],
    },
    load: () => import('./classroom.js'),
  },
  closet: {
    meta: {
      about: 'The small rooms of a home: a pantry, a utility room, a dressing room, a storeroom, a toilet for guests',
      roles: ['closet'],
      tags: [],
    },
    load: () => import('./closet.js'),
  },
  dining: {
    meta: {
      about: 'A dining room: a table with chairs around it, and a dresser for what goes on it',
      roles: ['dining'],
      tags: [],
    },
    load: () => import('./dining.js'),
  },
  gallery: {
    meta: {
      about: 'An exhibition of prints and sculpture with benches, partition walls and optional museum cases',
      roles: ['gallery'],
      tags: ['contemporary', 'city'],
    },
    load: () => import('./gallery.js'),
  },
  gym: {
    meta: {
      about: 'A gym with running machines, racks of free weights and floor space for stretching',
      roles: ['gym'],
      tags: ['contemporary', 'city'],
    },
    load: () => import('./gym.js'),
  },
  hotelroom: {
    meta: {
      about: 'A hotel bedroom with bedside lamps, a writing desk and luggage, or a dormitory with reading lights',
      roles: ['hotelroom'],
      tags: ['cosy', 'city'],
    },
    load: () => import('./hotelroom.js'),
  },
  kitchen: {
    meta: {
      about: 'A kitchen: units with a sink, a stove and a fridge along a wall, and a table where there is room for one',
      roles: ['kitchen'],
      tags: [],
    },
    load: () => import('./kitchen.js'),
  },
  laundry: {
    meta: {
      about: 'A coin laundry with rows of washers and dryers, benches and tables to fold linen',
      roles: ['laundry'],
      tags: ['city', 'industrial'],
    },
    load: () => import('./laundry.js'),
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
  office: {
    meta: {
      about: 'An office with screens at right angles to the light, desks in pairs and a place to meet',
      roles: ['office'],
      tags: ['contemporary', 'city'],
    },
    load: () => import('./office.js'),
  },
  pharmacy: {
    meta: {
      about: 'An apothecary with labelled drawers behind a long dispensing counter, scales and a waiting bench',
      roles: ['pharmacy'],
      tags: ['city', 'victorian'],
    },
    load: () => import('./pharmacy.js'),
  },
  shop: {
    meta: {
      about: 'A bakery, florist, grocer or shop for books, records, hardware or lamps',
      roles: ['shop'],
      tags: ['village', 'city'],
    },
    load: () => import('./shop.js'),
  },
  study: {
    meta: {
      about: 'A study: a desk with light from a window, shelves, and a chair to read in, but no bed',
      roles: ['study'],
      tags: [],
    },
    load: () => import('./study.js'),
  },
  tailor: {
    meta: {
      about: 'A tailor with a sewing machine, a cutting table, cloth by the bolt and a curtained fitting booth',
      roles: ['tailor'],
      tags: ['city', 'cloth'],
    },
    load: () => import('./tailor.js'),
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
