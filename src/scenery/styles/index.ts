/** Written by `bun scripts/styles.ts` from styles/. */
import type { Options } from '../../sandbox/options.js'
import type { StyleRoom } from '../style.js'

interface Shipped {
  room: StyleRoom
  options: Options
  text: () => Promise<{ default: string }>
}

/** Styles that come along: how large their plots are, what can be set, and their text, which is only loaded when somebody wants it. */
export const SHIPPED: Record<string, Shipped> = {
  coast: {
    room: { wide: [11, 14.5], deep: 17 },
    options: {
      walls: {
        type: 'string',
        enum: ['mixed', 'white', 'yellow', 'colorful'],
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
        enum: ['mixed', 'blue', 'green', 'brown'],
        default: 'mixed',
        description: 'The color of the shutters and most doors',
      },
      pergolas: {
        type: 'boolean',
        default: true,
        description: 'Wooden frames with flowers on the terraces and over the doors',
      },
    },
    text: () => import('./coast.js'),
  },
  harbour: {
    room: { wide: [11, 14.5], deep: 17 },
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
        enum: ['mixed', 'red', 'yellow', 'painted'],
        default: 'mixed',
        description: 'The colors of the bricks, or fronts painted over them',
      },
      frames: {
        type: 'string',
        format: 'color',
        default: '#f2efe6',
        description: 'The paint of the window frames',
      },
    },
    text: () => import('./harbour.js'),
  },
  timber: {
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
        enum: ['mixed', 'white', 'yellow', 'colorful'],
        default: 'mixed',
        description: 'The plaster between the beams',
      },
      framing: {
        type: 'string',
        enum: ['plain', 'mixed', 'rich'],
        default: 'mixed',
        description: 'Only posts and rails, or crossed beams all over, also on the ground floor',
      },
    },
    text: () => import('./timber.js'),
  },
}
