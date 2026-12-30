/** Written by `bun scripts/styles.ts` from styles/. */
import type { Meta } from '../../meta.js'
import type { Options } from '../../sandbox/options.js'
import type { GroundKind } from '../kinds.js'
import type { Heard, StyleRoom } from '../style.js'
import type { OutsideSaid } from '../outside/words.js'
import type { WaterSaid } from '../water/words.js'

interface Shipped {
  meta: Meta
  room: StyleRoom
  options: Options
  ground?: GroundKind
  water?: WaterSaid
  outside?: OutsideSaid
  hears?: readonly Heard[]
  text: () => Promise<{ default: string }>
}

/** Styles that come along: how large their plots are, what can be set, which ground, water and things around the houses they propose, and their text, which is only loaded when somebody wants it. */
export const SHIPPED: Record<string, Shipped> = {
  adobe: {
    meta: {
      about: 'A town of clay in the desert: cubes that go up in steps, flat roofs one lives on, domes and wind towers',
      roles: ['house', 'tower'],
      tags: ['arabic', 'desert', 'clay', 'village'],
    },
    room: { wide: [11, 14.5], deep: 17 },
    options: {
      houses: {
        type: 'string',
        enum: ['mixed', 'steps', 'courts', 'domes', 'towers'],
        default: 'mixed',
        description: 'Cubes that go up in steps, a house behind a yard, one under domes, or one with a tall tower',
      },
      domes: {
        type: 'string',
        enum: ['none', 'mixed', 'many'],
        default: 'mixed',
        description: 'Domes on the roofs',
      },
      sails: {
        type: 'boolean',
        default: true,
        description: 'Cloth for shade over yards and roofs, in the color of the doors',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'white', 'yellow', 'red'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The clay of the walls; mixed: every house a little different',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'clay', 'blue'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The domes and the tops of the towers; mixed: white, clay or blue',
      },
      wood: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Beam ends, ladders and poles',
      },
      accent: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Doors and sails',
      },
    },
    ground: 'desert',
    water: 'lake',
    outside: {
      square: 'well',
      gardens: 'open',
      avenue: 'palm',
      fields: false,
    },
    hears: ['use'],
    text: () => import('./adobe.js'),
  },
  boathouse: {
    meta: {
      about:
        'A fishing village in Norway: red wooden boat houses and cabins with white trim, on posts and decks at the shore',
      roles: ['house', 'shop', 'inn'],
      tags: ['nordic', 'coast', 'harbour', 'village', 'wood', 'rustic'],
    },
    room: { wide: [9.2, 11], deep: 15.6 },
    options: {
      houses: {
        type: 'string',
        enum: ['mixed', 'cabins', 'boathouses', 'stores'],
        default: 'mixed',
        description:
          'Low cabins behind a deck, boat houses with a wide gate and a boat before it, or tall stores with a hoist',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'red', 'yellow', 'white'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Paint on the boards. Mixed: nearly all red, now and then ochre or white',
      },
      fish: {
        type: 'boolean',
        default: true,
        description: 'Racks with fish that dries, behind some of the houses',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Slates',
      },
      wood: {
        type: 'string',
        format: 'color',
        default: '#8d7f6e',
        description: 'Posts, decks and racks, gray from the salt',
      },
      accent: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Doors, the gates of boat houses and the stripe on a boat',
      },
    },
    ground: 'heath',
    outside: {
      gardens: 'open',
      fields: false,
      avenue: 'none',
    },
    hears: ['use'],
    text: () => import('./boathouse.js'),
  },
  brownstone: {
    meta: {
      about: 'Rows of narrow town houses in a big city, with steps up to the door, bay windows and heavy cornices',
      roles: ['townhouse', 'flats'],
      tags: ['victorian', 'american', 'city', 'brick', 'stone'],
    },
    room: { wide: [12, 21], deep: 18 },
    options: {
      houses: {
        type: 'string',
        enum: ['mixed', 'flat', 'bays', 'tenements'],
        default: 'mixed',
        description: 'Flat fronts, such with bay windows, or tenements with shops and fire escapes',
      },
      storeys: {
        type: 'string',
        enum: ['mixed', 'three', 'four', 'five'],
        default: 'mixed',
        description: 'Mixed: three or four, and more in the middle of the place and in tenements',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'brown', 'brick', 'painted'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Brown stone, bricks, or fronts in many colors; a color of your own is on what is there',
      },
      wood: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The cornices and the frames of doors and bay windows',
      },
      roof: {
        type: 'string',
        format: 'color',
        default: '#8b8780',
        description: 'Tar and gravel on the roofs',
      },
      accent: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Doors, awnings and shop signs',
      },
      stoops: {
        type: 'boolean',
        default: true,
        description: 'Steps up to the doors; without them the houses begin at the pavement',
      },
      escapes: {
        type: 'boolean',
        default: true,
        description: 'Fire escapes of iron on the tenements',
      },
      signs: {
        type: 'boolean',
        default: true,
        description: 'Words over the shops',
      },
    },
    outside: {
      gardens: 'none',
      signposts: false,
    },
    hears: ['use'],
    text: () => import('./brownstone.js'),
  },
  castle: {
    meta: {
      about: 'A stone keep with a flag above its battlements, a walled yard and towers guarding the gate',
      roles: ['castle', 'tower', 'landmark'],
      tags: ['medieval', 'northern-european', 'stone'],
    },
    room: { wide: [9, 24], deep: 24 },
    options: {
      keep: {
        type: 'string',
        enum: ['square', 'round'],
        default: 'square',
        description: 'Plan of the great tower',
      },
      storeys: {
        type: 'integer',
        minimum: 3,
        maximum: 5,
        default: 4,
        description: 'Floors in the keep',
      },
      crowns: {
        type: 'string',
        enum: ['battlements', 'spires', 'mixed'],
        default: 'mixed',
        description: 'Open parapets or steep roofs over the towers',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'yellow'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Local stone',
      },
      roof: {
        type: 'string',
        format: 'color',
        default: '#394756',
        description: 'Slate on spires and lead on flat roofs',
      },
      wood: {
        type: 'string',
        format: 'color',
        default: '#b38a5e',
        description: 'Keep door and flagstaff',
      },
      accent: {
        type: 'string',
        format: 'color',
        default: '#cf8a3c',
        description: 'Colour of the pennant and gate shields',
      },
    },
    outside: {
      gardens: 'none',
    },
    text: () => import('./castle.js'),
  },
  chalet: {
    meta: {
      about:
        'A ski village high in the Alps, with mountain farmhouses, dark timber chalets and flowered balconies under wide gables',
      roles: ['house', 'farm', 'shop', 'inn'],
      tags: ['central-european', 'village', 'countryside', 'wood', 'stone', 'rustic', 'cosy'],
    },
    room: { wide: [12.6, 16], deep: 20 },
    options: {
      age: {
        type: 'string',
        enum: ['mixed', 'fresh', 'weathered', 'blackened'],
        default: 'mixed',
        description: 'How dark the sun has burnt the timber above the plaster',
      },
      flowers: {
        type: 'string',
        enum: ['none', 'some', 'full'],
        default: 'some',
        description: 'Geraniums on the balcony, from bare rails in winter to boxes along its whole length',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'white', 'yellow'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Lime plaster on the ground floor',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Shingles under the stones',
      },
      wood: {
        type: 'string',
        format: 'color',
        default: '#b38a5e',
        description: 'Freshly cut timber of the beams and railings, before it darkens',
      },
      accent: {
        type: 'string',
        format: 'color',
        default: '#cf8a3c',
        description: 'Doors and paint on the carved woodwork',
      },
    },
    outside: {
      square: 'fountain',
      gardens: 'open',
      stalls: 0,
    },
    hears: ['use'],
    text: () => import('./chalet.js'),
  },
  chapel: {
    meta: {
      about: 'A white Alpine village chapel with arched windows and an onion dome on a slender clock tower',
      roles: ['church', 'landmark', 'tower'],
      tags: ['central-european', 'village', 'countryside', 'stone', 'metal'],
    },
    room: { wide: [9, 15], deep: 16 },
    options: {
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'white', 'yellow'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Limewash on the nave and bell tower',
      },
      roof: {
        type: 'string',
        format: 'color',
        default: '#773f34',
        description: 'Tiles over the nave',
      },
      metal: {
        type: 'string',
        format: 'color',
        default: '#3b3d40',
        description: 'Sheet metal on the onion dome',
      },
      wood: {
        type: 'string',
        format: 'color',
        default: '#b38a5e',
        description: 'Pews and altar table',
      },
      accent: {
        type: 'string',
        format: 'color',
        default: '#cf8a3c',
        description: 'Paint on the door and clock surround',
      },
    },
    outside: {
      gardens: 'none',
    },
    text: () => import('./chapel.js'),
  },
  coast: {
    meta: {
      about: 'Mediterranean houses on a hillside, plastered in warm colors, with terraces, pergolas and outside stairs',
      roles: ['house'],
      tags: ['mediterranean', 'coast', 'village', 'cosy'],
    },
    room: { wide: [11, 14.5], deep: 17 },
    options: {
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'white', 'yellow', 'colorful'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The color of the plaster',
      },
      roofs: {
        type: 'string',
        enum: ['mixed', 'tiled', 'flat'],
        default: 'mixed',
        description: 'Low roofs of red tiles, or flat ones with a wall around them',
      },
      shutters: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'blue', 'green', 'brown'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        look: 'accent',
        description: 'The color of the shutters and most doors; one of your own is on awnings and parasols, too',
      },
      pergolas: {
        type: 'boolean',
        default: true,
        description: 'Wooden frames with flowers on the terraces and over the doors',
      },
      tiles: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        look: 'roof',
        description: 'The color of the tiles on the roofs that have some',
      },
      wood: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The wood of pergolas, tables and chairs',
      },
    },
    ground: 'beach',
    hears: ['use'],
    text: () => import('./coast.js'),
  },
  crooked: {
    meta: {
      about: 'A crooked town out of a fairy tale: tall houses that lean, bent roofs, turrets with hats of witches',
      roles: ['house', 'townhouse'],
      tags: ['fairy-tale', 'village', 'playful', 'medieval'],
    },
    room: { wide: [9.4, 12], deep: 15.5 },
    options: {
      houses: {
        type: 'string',
        enum: ['mixed', 'gables', 'hats', 'turrets'],
        default: 'mixed',
        description: 'A bent gable to the street, a roof like a hat, or one of the two with a turret at the corner',
      },
      storeys: {
        type: 'string',
        enum: ['mixed', 'two', 'three'],
        default: 'mixed',
        description: 'Storeys below the roof',
      },
      bend: {
        type: 'integer',
        minimum: 0,
        maximum: 10,
        default: 6,
        description: 'How crooked everything is; 0: upright',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'white', 'yellow', 'colorful'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The plaster between the beams',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'dark', 'bright'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The shingles of roofs and turrets',
      },
      wood: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'All wood: beams, frames, brackets',
      },
      accent: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Doors and shutters',
      },
    },
    outside: {
      square: 'fountain',
      avenue: 'none',
    },
    hears: ['use'],
    text: () => import('./crooked.js'),
  },
  domechurch: {
    meta: {
      about:
        'A white Greek island church with a blue dome, a barrel vault and bronze bells in an arched wall beside the nave',
      roles: ['church', 'landmark'],
      tags: ['mediterranean', 'coast', 'village', 'stone'],
    },
    room: { wide: [13, 17], deep: 16 },
    options: {
      bells: {
        type: 'integer',
        minimum: 1,
        maximum: 3,
        default: 3,
        description: 'Bells in the wall, the third in a second tier',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'white', 'yellow'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Limewash on nave, drum and bell wall',
      },
      roof: {
        type: 'string',
        format: 'color',
        default: '#125bb9',
        description: 'Blue of the dome and the eaves below it',
      },
      wood: {
        type: 'string',
        format: 'color',
        default: '#b38a5e',
        description: 'Pews and the yokes of the bells',
      },
      paint: {
        type: 'string',
        format: 'color',
        default: '#164e91',
        look: 'accent',
        description: 'Paint on doors and windows',
      },
    },
    outside: {
      gardens: 'none',
    },
    text: () => import('./domechurch.js'),
  },
  downtown: {
    meta: {
      about: 'The middle of a big city: towers of glass and of the twenties, offices, flats, older houses',
      roles: ['office', 'flats', 'tower'],
      tags: ['city', 'american', 'contemporary', 'art-deco', 'glass', 'stone'],
    },
    room: { wide: [14, 22], deep: 18 },
    options: {
      houses: {
        type: 'string',
        enum: ['mixed', 'glass', 'deco', 'office', 'flats', 'cornice'],
        default: 'mixed',
        description: 'Glass towers, stepped ones with a crown, offices, flats, or old ones with a cornice',
      },
      storeys: {
        type: 'integer',
        minimum: 4,
        maximum: 16,
        default: 15,
        description: 'Storeys in the middle of the place, some more or less; at its edge there are 4 to 6',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'stone', 'brick'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Piers and walls; a color of your own is on the stone and the bricks that are there',
      },
      glass: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The tint of the glass towers',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Tar and gravel on the roofs, and the metal of the crowns',
      },
      wood: {
        type: 'string',
        format: 'color',
        default: '#8a6a4c',
        description: 'The water tanks on the roofs',
      },
      accent: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Awnings, shop signs and doors',
      },
      signs: {
        type: 'boolean',
        default: true,
        description: 'Words over the shops',
      },
      tanks: {
        type: 'boolean',
        default: true,
        description: 'Water tanks on the older roofs',
      },
    },
    outside: {
      gardens: 'none',
      signposts: false,
    },
    hears: ['use'],
    text: () => import('./downtown.js'),
  },
  festival: {
    meta: {
      about: 'A music festival with its camp site: tents and vans, a stage, a big top, food trucks, a bar and a wheel',
      roles: ['tent', 'stage', 'market', 'inn'],
      tags: ['camp', 'contemporary', 'festive', 'playful', 'cloth'],
    },
    room: { wide: [14, 16], deep: 15 },
    options: {
      houses: {
        type: 'string',
        enum: ['mixed', 'tents', 'vans', 'stage', 'bigtop', 'trucks', 'market', 'bar', 'wheel', 'toilets', 'gate'],
        default: 'mixed',
        description: 'Mixed: camps along the ways, and one of the others on each plot at the square',
      },
      colors: {
        type: 'string',
        enum: ['sunset', 'candy', 'forest', 'neon'],
        default: 'sunset',
        description: 'What all colors are taken from that nothing else sets',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'white'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The cloth of the tents',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'white'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Gazebos, awnings, the stripes of the big top, the shell of the stage',
      },
      wood: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Crates, tables, counters, floors',
      },
      accent: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The fronts of the tents, borders and flags',
      },
      strings: {
        type: 'string',
        enum: ['both', 'flags', 'lights', 'none'],
        default: 'both',
        description: 'What hangs between the poles; without flags there are none on them either',
      },
      lively: {
        type: 'string',
        enum: ['calm', 'busy', 'packed'],
        default: 'busy',
        description: 'How many tents a camp has, and how much stands around in it',
      },
    },
    ground: 'meadow',
    outside: {
      square: 'none',
      stalls: 5,
      lamps: false,
      avenue: 'none',
      gardens: 'none',
    },
    text: () => import('./festival.js'),
  },
  frontier: {
    meta: {
      about:
        'A Western gold rush town in America around 1880, with painted false fronts, a saloon and wooden boardwalks in the desert',
      roles: ['house', 'shop', 'inn'],
      tags: ['american', 'victorian', 'desert', 'wood', 'rustic'],
    },
    room: { wide: [8.6, 11.4], deep: 16 },
    options: {
      condition: {
        type: 'string',
        enum: ['kept', 'weathered', 'abandoned'],
        default: 'weathered',
        description: 'Fresh paint, sun-bleached timber, or a ghost town with boarded windows and gaps in the walk',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'yellow', 'bare'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Sawn boards on the walls and false fronts',
      },
      wood: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: '#b38a5e',
        description: 'Posts, boardwalk and hitching rails',
      },
      accent: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: '#cf8a3c',
        description: 'Paint on the doors and stripes around the sign',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Shingles behind the false fronts',
      },
    },
    ground: 'desert',
    outside: 'none',
    hears: ['use'],
    text: () => import('./frontier.js'),
  },
  greenhouse: {
    meta: {
      about: 'A garden glasshouse or a domed palm house with iron ribs, glazed doors and a lantern vent',
      roles: ['greenhouse', 'landmark'],
      tags: ['victorian', 'garden', 'metal', 'glass'],
    },
    room: { wide: [11, 19], deep: 20 },
    options: {
      kind: {
        type: 'string',
        enum: ['auto', 'garden', 'palm'],
        default: 'auto',
        description: 'A pitched roof or a dome, automatically a dome from 11 × 11 m',
      },
      metal: {
        type: 'string',
        format: 'color',
        default: '#3b3d40',
        description: 'Cast iron posts, glazing bars and finials',
      },
      roof: {
        type: 'string',
        format: 'color',
        default: '#afd9d8',
        description: 'Tint of the roof glass',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'yellow'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Brick plinth below the glass',
      },
      wood: {
        type: 'string',
        format: 'color',
        default: '#b38a5e',
        description: 'Frames of the glazed doors',
      },
      accent: {
        type: 'string',
        format: 'color',
        default: '#cf8a3c',
        description: 'Gilding at the ridge',
      },
    },
    outside: {
      gardens: 'none',
    },
    text: () => import('./greenhouse.js'),
  },
  harbour: {
    meta: {
      about: "Warehouses and merchants' houses at a northern harbour: narrow brick fronts with gables and hoist beams",
      roles: ['townhouse', 'warehouse', 'hall'],
      tags: ['early-modern', 'northern-european', 'harbour', 'city', 'brick'],
    },
    room: { wide: [11, 14.5], deep: 17, row: [6.8, 9.6] },
    options: {
      storeys: {
        type: 'string',
        enum: ['mixed', 'two', 'three', 'four'],
        default: 'mixed',
        description: 'Storeys below the roof; mixed: three or four, and up to five in a warehouse',
      },
      gables: {
        type: 'string',
        enum: ['mixed', 'stepped', 'bell', 'neck', 'spout', 'plain'],
        default: 'mixed',
        description: 'The shape of the gables over the street',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'red', 'yellow', 'painted'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The colors of the bricks, or fronts painted over them; a color of your own is on both',
      },
      frames: {
        type: 'string',
        format: 'color',
        default: '#f2efe6',
        look: 'wood',
        description: 'The paint of the window frames',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The tiles on the roofs',
      },
      accent: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Shutters, doors and awnings',
      },
    },
    water: 'sea',
    hears: ['use'],
    text: () => import('./harbour.js'),
  },
  island: {
    meta: {
      about:
        'White villages of the Cyclades on Greek islands above the Aegean, with blue shutters, flat roofs, outside stairs and bougainvillea',
      roles: ['house', 'townhouse', 'shop', 'inn'],
      tags: ['mediterranean', 'coast', 'village', 'stone'],
    },
    room: { wide: [8.6, 11.4], deep: 13.6 },
    options: {
      paint: {
        type: 'string',
        anyOf: [
          {
            enum: ['blue', 'green', 'mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'blue',
        look: 'accent',
        description: 'Paint on doors, shutters, railings and café chairs',
      },
      flowers: {
        type: 'string',
        enum: ['none', 'scattered', 'lush'],
        default: 'scattered',
        description: 'How much bougainvillea climbs the walls and trails over the pergolas',
      },
      roofs: {
        type: 'string',
        enum: ['flat', 'mixed', 'vaulted'],
        default: 'mixed',
        description: 'Flat roofs throughout, an occasional barrel vault, or a vault on every house',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'white', 'yellow'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Limewash, usually white with a little variation from house to house',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Wash on the roof and vault, otherwise the same as the walls',
      },
      wood: {
        type: 'string',
        format: 'color',
        default: '#b38a5e',
        description: 'Timber under the cane and on the tables',
      },
    },
    ground: 'beach',
    outside: {
      gardens: 'open',
      fields: false,
      signposts: false,
      avenue: 'none',
      stalls: 0,
    },
    hears: ['use'],
    text: () => import('./island.js'),
  },
  lighthouse: {
    meta: {
      about: 'A banded light with a glazed lantern, a gallery on brackets and a cottage for the keeper',
      roles: ['lighthouse', 'landmark'],
      tags: ['coast', 'harbour', 'stone', 'glass'],
    },
    room: { wide: [9, 17], deep: 16 },
    options: {
      storeys: {
        type: 'integer',
        minimum: 4,
        maximum: 8,
        default: 6,
        description: 'Storeys below the lantern',
      },
      mark: {
        type: 'string',
        enum: ['bands', 'belt', 'plain'],
        default: 'bands',
        description: 'Daymark painted around the tower',
      },
      shape: {
        type: 'string',
        enum: ['round', 'square'],
        default: 'round',
        description: 'Plan of the tower below the gallery',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'yellow'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Limewash on the tower and cottage',
      },
      roof: {
        type: 'string',
        format: 'color',
        default: '#b83427',
        description: 'Daymark, dome and tiles of the cottage',
      },
      metal: {
        type: 'string',
        format: 'color',
        default: '#3b3d40',
        description: 'Gallery, railings and lantern frame',
      },
      wood: {
        type: 'string',
        format: 'color',
        default: '#b38a5e',
        description: 'Cottage window frames',
      },
      accent: {
        type: 'string',
        format: 'color',
        default: '#cf8a3c',
        description: 'Paint on the doors',
      },
    },
    outside: {
      gardens: 'none',
    },
    text: () => import('./lighthouse.js'),
  },
  log: {
    meta: {
      about: 'A village of the far north: houses of round logs under steep roofs of turf, and a tall hall',
      roles: ['house', 'hall'],
      tags: ['medieval', 'nordic', 'village', 'forest', 'wood', 'rustic'],
    },
    room: { wide: [10.5, 14], deep: 18.5 },
    options: {
      houses: {
        type: 'string',
        enum: ['mixed', 'cabins', 'longhouses', 'lofts'],
        default: 'mixed',
        description: 'Cabins with the gable over a porch, long ones along the street, or two storeys with a gallery',
      },
      stores: {
        type: 'boolean',
        default: true,
        description: 'Small storehouses on posts behind some of the houses',
      },
      carving: {
        type: 'string',
        enum: ['plain', 'mixed', 'rich'],
        default: 'mixed',
        description: 'How much is carved: the boards of the gables, frames, railings',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'dark', 'yellow', 'red'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The logs; yellow: fresh ones, red: painted',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'turf', 'boards', 'shingles'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'What is on the roofs; of a color: shingles',
      },
      wood: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'What is carved or stands before the walls: gable boards, posts, railings',
      },
      accent: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Doors and the frames of the windows',
      },
    },
    ground: 'snow',
    outside: {
      square: 'well',
      gardens: 'fence',
      fields: false,
    },
    hears: ['use'],
    text: () => import('./log.js'),
  },
  machiya: {
    meta: {
      about: 'Japanese town houses with wooden lattices, shop curtains and paper lanterns under deep tiled eaves',
      roles: ['townhouse', 'shop', 'inn', 'warehouse', 'farm'],
      tags: ['japanese', 'early-modern', 'city', 'village', 'wood', 'paper'],
    },
    room: { wide: [6.4, 10.6], deep: 16 },
    options: {
      houses: {
        type: 'string',
        enum: ['mixed', 'home', 'shop', 'inn', 'storehouse', 'farm'],
        default: 'mixed',
        description: 'Town houses with shops, inns and plastered storehouses, thatched farmhouses on the outskirts',
      },
      storeys: {
        type: 'string',
        enum: ['mixed', 'one', 'two'],
        default: 'mixed',
        description: 'One is low under the eaves, two are usual in a main street',
      },
      detail: {
        type: 'string',
        enum: ['mixed', 'plain', 'rich'],
        default: 'mixed',
        description: 'Lattices, galleries and lanterns',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'white'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Plaster',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Tiles or thatch',
      },
      wood: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Posts, boards and latticework',
      },
      accent: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The cloth in the doorway',
      },
    },
    outside: {
      gardens: 'none',
      lamps: false,
      signposts: false,
      cars: 0,
      signals: false,
      pavements: false,
      square: 'none',
      avenue: 'none',
      stalls: 0,
    },
    hears: ['use'],
    text: () => import('./machiya.js'),
  },
  pagoda: {
    meta: {
      about: 'A three or five storey timber pagoda with upturned eaves on stepped brackets and a nine-ring finial',
      roles: ['pagoda', 'landmark'],
      tags: ['japanese', 'wood', 'medieval', 'garden'],
    },
    room: { wide: [11, 16], deep: 16 },
    options: {
      tiers: {
        type: 'string',
        enum: ['three', 'five'],
        default: 'five',
        description: 'Number of roofs',
      },
      eaves: {
        type: 'string',
        enum: ['low', 'swept'],
        default: 'swept',
        description: 'Rise of the corners above the middle of the eaves',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'yellow'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Plaster between posts',
      },
      paint: {
        type: 'string',
        format: 'color',
        default: '#a63322',
        description: 'Lacquer on posts and brackets',
      },
      roof: {
        type: 'string',
        format: 'color',
        default: '#384353',
        description: 'Glazed tiles and ridge caps',
      },
      wood: {
        type: 'string',
        format: 'color',
        default: '#b38a5e',
        description: 'Stairs and brackets',
      },
      accent: {
        type: 'string',
        format: 'color',
        default: '#cf8a3c',
        description: 'Gilded trim and rings of the finial',
      },
    },
    outside: {
      gardens: 'none',
    },
    text: () => import('./pagoda.js'),
  },
  playground: {
    meta: {
      about:
        'A playground for children on a quiet suburban green or in a city park, a school sports court or a carousel with horses',
      roles: ['landmark'],
      tags: ['suburb', 'garden', 'city', 'playful', 'festive'],
    },
    room: { wide: [12, 20], deep: 17 },
    options: {
      kind: {
        type: 'string',
        enum: ['auto', 'playground', 'court', 'football', 'basketball', 'carousel'],
        default: 'auto',
        description:
          'Auto puts a playground on the green, a carousel first at the square and sometimes a court elsewhere',
      },
      era: {
        type: 'string',
        enum: ['modern', 'classic', 'rustic'],
        default: 'modern',
        description: 'Bright colours on soft tiles, painted steel on sand or natural timber on bark',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'yellow'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Paint on the fence and the posts of the goals or hoops',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Stripes of the carousel canopy',
      },
      wood: {
        type: 'string',
        format: 'color',
        default: '#b38a5e',
        description: 'Posts, boards and benches',
      },
      accent: {
        type: 'string',
        format: 'color',
        default: '#cf8a3c',
        description: 'Seats, rim, bands on the goals or gilt trim',
      },
    },
    outside: {
      gardens: 'none',
      stalls: 0,
      square: 'none',
    },
    text: () => import('./playground.js'),
  },
  station: {
    meta: {
      about: 'A railway station with a clock on a great fanlight, booking hall, side offices and covered platform',
      roles: ['station', 'hall', 'landmark'],
      tags: ['victorian', 'brick', 'metal', 'industrial'],
    },
    room: { wide: [9, 24], deep: 20 },
    options: {
      hall: {
        type: 'string',
        enum: ['barrel', 'gable'],
        default: 'barrel',
        description: 'Roof of the booking hall',
      },
      canopy: {
        type: 'string',
        enum: ['glass', 'slate'],
        default: 'glass',
        description: 'Cover over the platform',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'yellow'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Brickwork',
      },
      roof: {
        type: 'string',
        format: 'color',
        default: '#475661',
        description: 'Roofing on the hall and offices',
      },
      metal: {
        type: 'string',
        format: 'color',
        default: '#3b3d40',
        description: 'Ironwork and clock hands',
      },
      wood: {
        type: 'string',
        format: 'color',
        default: '#b38a5e',
        description: 'Bench in the booking hall',
      },
      accent: {
        type: 'string',
        format: 'color',
        default: '#cf8a3c',
        description: 'Clock bezel and platform edge',
      },
    },
    outside: {
      gardens: 'none',
    },
    text: () => import('./station.js'),
  },
  suburb: {
    meta: {
      about: 'Homes as most people have them: detached, semi-detached, one in a row or a bungalow',
      roles: ['house', 'townhouse'],
      tags: ['contemporary', 'suburb', 'plain'],
    },
    room: { wide: [16, 20], deep: 24 },
    options: {
      kind: {
        type: 'string',
        enum: ['mixed', 'detached', 'semi', 'terraced', 'bungalow'],
        default: 'mixed',
        description: 'By itself, half of two, in a row, or on one storey; a plot of a village has both halves',
      },
      area: {
        type: 'integer',
        minimum: 0,
        maximum: 400,
        multipleOf: 5,
        default: 0,
        description: 'Square metres to live on, of all storeys of one home; 0: as much as its rooms need',
      },
      storeys: {
        type: 'integer',
        minimum: 0,
        maximum: 3,
        default: 0,
        description: 'How many there are to live on; 0: what suits its kind and size',
      },
      roofs: {
        type: 'string',
        enum: ['mixed', 'gable', 'hip', 'flat', 'shed'],
        default: 'mixed',
        description: 'Mixed: most of them gables',
      },
      garage: {
        type: 'string',
        enum: ['mixed', 'none', 'garage', 'carport'],
        default: 'mixed',
        description: 'Beside the house, with a drive',
      },
      solar: {
        type: 'boolean',
        default: true,
        description: 'Solar panels on some of the roofs',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'white', 'warm', 'brick'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'White, warm or cool render, or brick',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'red', 'dark'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Of the tiles',
      },
      wood: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Carports, canopies and boards between windows',
      },
      accent: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Front doors and garage doors',
      },
    },
    ground: 'meadow',
    outside: {
      square: 'none',
      stalls: 0,
      gardens: 'mixed',
      signposts: false,
      fields: false,
    },
    hears: ['wishes', 'use'],
    text: () => import('./suburb.js'),
  },
  tents: {
    meta: {
      about: 'A camp on a meadow: round pavilions, yurts, marquees, ridge tents and tipis',
      roles: ['tent'],
      tags: ['camp', 'countryside', 'cloth', 'festive'],
    },
    room: { wide: [9.5, 13], deep: 14.5 },
    options: {
      houses: {
        type: 'string',
        enum: ['mixed', 'pavilions', 'yurts', 'marquees', 'ridges', 'tipis'],
        default: 'mixed',
        description: 'Round ones with a mast or of felt, large ones with two masts, ones with a ridge, tall cones',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'canvas', 'earth', 'colorful', 'striped'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The cloth of the sides, and all of a tipi',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'canvas', 'earth', 'colorful', 'striped'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The cloth above; mixed: often striped',
      },
      wood: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Masts, poles, floors, crates',
      },
      accent: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Borders, bands, curtains, doors and flags',
      },
      flags: {
        type: 'boolean',
        default: true,
        description: 'Flags on the masts',
      },
      camp: {
        type: 'boolean',
        default: true,
        description: 'Campfires, crates, lanterns and small tents beside the large ones',
      },
    },
    ground: 'meadow',
    outside: {
      square: 'well',
      lamps: false,
      avenue: 'none',
      gardens: 'open',
      fields: false,
    },
    text: () => import('./tents.js'),
  },
  timber: {
    meta: {
      about: 'Timber-framed houses: dark oak over pale plaster, upper floors that reach out, steep roofs',
      roles: ['house', 'townhouse'],
      tags: ['medieval', 'central-european', 'village', 'timber-frame', 'rustic'],
    },
    room: { wide: [11, 14.5], deep: 17 },
    options: {
      storeys: {
        type: 'string',
        enum: ['mixed', 'two', 'three'],
        default: 'mixed',
        description: 'Storeys below the roof; mixed: two, and more often three at the square',
      },
      pitch: {
        type: 'integer',
        minimum: 42,
        maximum: 60,
        default: 51,
        description: 'How steep the roofs are, in degrees; each house is a little different',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'white', 'yellow', 'colorful'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The plaster between the beams',
      },
      framing: {
        type: 'string',
        enum: ['plain', 'mixed', 'rich'],
        default: 'mixed',
        description: 'Only posts and rails, or crossed beams all over, also on the ground floor',
      },
      wood: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'All wood: the frames, boards in the gables, benches, fences',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The tiles on the roofs',
      },
      accent: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Shutters and doors',
      },
    },
    hears: ['use'],
    text: () => import('./timber.js'),
  },
  toadstool: {
    meta: {
      about: 'A village of gnomes on a meadow: toadstools, hollow stumps, pumpkins and acorns to live in',
      roles: ['cottage'],
      tags: ['fairy-tale', 'forest', 'village', 'playful'],
    },
    room: { wide: [10, 13], deep: 14.5 },
    options: {
      houses: {
        type: 'string',
        enum: ['mixed', 'toadstools', 'pumpkins', 'stumps', 'acorns'],
        default: 'mixed',
        description: 'What the gnomes live in; mixed: mostly toadstools, some of the others',
      },
      storeys: {
        type: 'string',
        enum: ['mixed', 'one', 'two'],
        default: 'mixed',
        description: 'Storeys of the toadstools; the others have one',
      },
      dots: {
        type: 'string',
        enum: ['mixed', 'many', 'none'],
        default: 'mixed',
        description: 'White dots on the caps; mixed: on the bright ones',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'white', 'yellow'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The stems of the toadstools',
      },
      roof: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'red', 'autumn', 'colorful'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The caps; mixed: every second one red',
      },
      wood: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'All wood: frames, balconies, posts, the cups of the acorns',
      },
      accent: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Doors and the flowers in the boxes',
      },
    },
    ground: 'meadow',
    outside: {
      square: 'well',
      stalls: 0,
      lamps: false,
      avenue: 'none',
      gardens: 'fence',
      fields: false,
    },
    hears: ['use'],
    text: () => import('./toadstool.js'),
  },
  warehouse: {
    meta: {
      about: 'The old industry of a big city, of bricks: lofts with shops below, depots with loading docks, factories',
      roles: ['warehouse', 'factory', 'shop', 'flats'],
      tags: ['victorian', 'american', 'city', 'industrial', 'brick'],
    },
    room: { wide: [16, 24], deep: 18 },
    options: {
      houses: {
        type: 'string',
        enum: ['mixed', 'lofts', 'depots', 'factories'],
        default: 'mixed',
        description: 'Lofts with shops, depots with loading docks, or low factories with a chimney',
      },
      storeys: {
        type: 'integer',
        minimum: 2,
        maximum: 7,
        default: 5,
        description: 'About how many; factories have two or three at most',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'red', 'yellow', 'painted'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'The bricks, or paint over them; a color of your own is on both',
      },
      roof: {
        type: 'string',
        format: 'color',
        default: '#7f7a72',
        description: 'Tar and gravel on the roofs, and sheet metal over the docks',
      },
      wood: {
        type: 'string',
        format: 'color',
        default: '#8a6a4c',
        description: 'Water tanks and crates',
      },
      accent: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Roller doors, window bars and shop fronts',
      },
      signs: {
        type: 'boolean',
        default: true,
        description: 'Old words painted on the bricks',
      },
      tanks: {
        type: 'boolean',
        default: true,
        description: 'Water tanks on the roofs',
      },
      escapes: {
        type: 'boolean',
        default: true,
        description: 'Fire escapes of iron on the lofts',
      },
    },
    outside: {
      gardens: 'none',
      signposts: false,
    },
    hears: ['use'],
    text: () => import('./warehouse.js'),
  },
  windmill: {
    meta: {
      about: 'A tower mill, boarded smock or post mill with four lattice sails and a working stage',
      roles: ['windmill', 'landmark'],
      tags: ['early-modern', 'northern-european', 'countryside', 'wood', 'brick'],
    },
    room: { wide: [18, 21], deep: 12 },
    options: {
      kind: {
        type: 'string',
        enum: ['tower', 'smock', 'post', 'island'],
        default: 'smock',
        description: 'Masonry tower, timber smock, a box on a post or a white island mill with triangular sails',
      },
      sail: {
        type: 'string',
        enum: ['set', 'reefed', 'bare'],
        default: 'set',
        description: 'How much canvas is spread on the spars',
      },
      wood: {
        type: 'string',
        format: 'color',
        default: '#b38a5e',
        description: 'The stage and the sail bars',
      },
      walls: {
        type: 'string',
        anyOf: [
          {
            enum: ['mixed', 'yellow'],
          },
          {
            format: 'color',
          },
        ],
        default: 'mixed',
        description: 'Masonry and trim on a wooden mill, whitewash on a tower',
      },
      roof: {
        type: 'string',
        format: 'color',
        default: '#40443d',
        description: 'Tar on the cap',
      },
      accent: {
        type: 'string',
        format: 'color',
        default: '#cf8a3c',
        description: 'Doors, hub and tips of the stocks',
      },
    },
    outside: {
      gardens: 'none',
    },
    text: () => import('./windmill.js'),
  },
}
