/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  decks: {
    type: 'integer',
    minimum: 2,
    maximum: 4,
    default: 3,
    description: 'Number of baking chambers',
  },
  metal: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#3b3d40',
    description: 'Doors and frame',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Control knobs',
  },
  lit: {
    type: 'boolean',
    default: true,
    description: 'Firelight through the glass',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A bakery oven with stacked stone decks, inspection windows, levers and separate controls',
  roles: ['bakery', 'cooking'],
  tags: ['industrial', 'metal'],
} as const

export const options = {
  decks: { type: 'integer', minimum: 2, maximum: 4, default: 3, description: 'Number of baking chambers' },
  metal: { type: 'string', means: 'color', format: 'color', default: '#3b3d40', description: 'Doors and frame' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Control knobs' },
  lit: { type: 'boolean', default: true, description: 'Firelight through the glass' },
} as const

export default function deckoven(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const box = (name: string, w: number, d: number, h: number, x: number, y: number, z: number, surface: string, rest = false) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y,z], surface, rest })
  const face = (name: string, diameter: number, d: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,d], at: [x,y,z], rotate: [90,0,0], surface })
  const steel = 'metal:#b4bdc1', dark = 'metal:' + set.metal
  return {
    name: 'Deck oven',
    parts: [
      part('legs', { shape: 'box', size: [0.09,0.09,0.48], at: [0.56,0.34,0], mirror: 'xy', surface: dark }),
      box('shelf',1.22,0.78,0.04,0,0,0.14,steel,true),
      box('base',1.36,0.91,0.12,0,0,0.46,dark),
      Array.from({ length: set.decks }, (_,i) => {
        const z = 0.58+0.38*i
        return [
          box('deck ' + i,1.34,0.88,0.38,0,0.02,z,steel),
          box('door ' + i,1.05,0.055,0.335,-0.109,-0.433,z+0.02,dark),
          box('pane ' + i,0.89,0.016,0.15,-0.109,-0.462,z+0.095,'#312321'),
          part('glow ' + i, { shape: 'box', size: [0.84,0.01,0.105], at: [-0.109,-0.47,z+0.115],
            glow: set.lit, surface: set.lit ? '#ed993b' : '#443932' }),
          part('handle ' + i, { shape: 'tube', thick: 0.029, surface: steel,
            path: [[-0.53,-0.46,z+0.3],[-0.53,-0.533,z+0.3],[0.31,-0.533,z+0.3],[0.31,-0.46,z+0.3]] }),
          box('controls ' + i,0.18,0.035,0.33,0.54,-0.43,z+0.025,dark),
          face('heat ' + i,0.092,0.032,0.54,-0.44,z+0.24,set.accent),
          face('timer ' + i,0.068,0.032,0.54,-0.44,z+0.104,steel),
        ]
      }),
      box('cap',1.4,0.99,0.07,0,-0.025,0.58+0.38*set.decks,dark,true),
    ],
  }
}
`

export default text
