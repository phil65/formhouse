/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Deck',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Seats and skirt',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Rails and hub',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A low playground merry-go-round with a push rail behind each curved seat',
  roles: ['play'],
  tags: ['garden', 'wood', 'playful'],
} as const

export const options = {
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Deck' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Seats and skirt' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Rails and hub' },
} as const

export default function roundabout(_: Where, _dice: Dice, { wood, accent, metal }: OptionsOf<typeof options>) {
  const repeat = { count: 3, around: 'z' } as const
  const steel = 'metal:' + metal
  return {
    name: 'Roundabout',
    parts: [
      part('base', { shape: 'cylinder', size: [0.62, 0.62, 0.1], surface: steel }),
      part('skirt', { shape: 'cylinder', size: [2.16, 2.16, 0.095], surface: accent, at: [0, 0, 0.065] }),
      part('deck', { shape: 'cylinder', size: [2.12, 2.12, 0.035], at: [0, 0, 0.16], surface: 'planks:' + wood, rest: true }),
      part('hub', { shape: 'cylinder', size: [0.14, 0.14, 0.65], at: [0, 0, 0.19], surface: steel }),
      part('spoke', { shape: 'tube', path: [[0, 0, 0.79], [0, 0.32, 0.79]], thick: 0.04, surface: steel, repeat }),
      part('wheel', { shape: 'ring', size: [0.67, 0.67, 0.048], at: [0, 0, 0.766], surface: accent }),
      part('seat', { shape: 'outline', at: [0, 0, 0.53], flat: true, thick: 0.056, surface: accent, repeat, rest: true,
        outline: [[-0.39, 0.55], [0.39, 0.55], [0.48, 0.78], [0.24, 0.89], [0, 0.92], [-0.24, 0.89], [-0.48, 0.78]] }),
      [-1, 1].map(s => part('support ' + s, { shape: 'tube', thick: [0.044, 0.044], surface: steel, repeat,
        path: [[s*0.32, 0.66, 0.19], [s*0.32, 0.66, 0.51], [s*0.39, 0.89, 0.51]], bend: 0.05 })),
      part('rail', { shape: 'tube', path: [[-0.39, 0.89, 0.19], [-0.39, 0.89, 0.95], [0, 0.99, 0.95],
        [0.39, 0.89, 0.95], [0.39, 0.89, 0.19]], bend: 0.11, thick: 0.048, surface: steel, repeat }),
    ],
  }
}
`

export default text
