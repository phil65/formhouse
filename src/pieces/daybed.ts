/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  pillows: {
    type: 'integer',
    minimum: 0,
    maximum: 3,
    default: 2,
    description: 'Loose cushions against the back',
  },
  bolsters: {
    type: 'boolean',
    default: true,
    description: 'Round cushions at both ends',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Frame and spindles',
  },
  fabric: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#6f8a80',
    description: 'Mattress cover',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Bolster covers',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Contrasting cushion',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A single bed with a slatted back, bolsters and loose cushions for daytime',
  roles: ['bed', 'sofa'],
  tags: ['cosy', 'wood'],
} as const

export const options = {
  pillows: { type: 'integer', minimum: 0, maximum: 3, default: 2, description: 'Loose cushions against the back' },
  bolsters: { type: 'boolean', default: true, description: 'Round cushions at both ends' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Frame and spindles' },
  fabric: { type: 'string', means: 'color', format: 'color', default: '#6f8a80', description: 'Mattress cover' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Bolster covers' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Contrasting cushion' },
} as const

export default function daybed(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const wood = \`wood:\${set.wood}\`
  return {
    name: 'Daybed',
    parts: [
      part('post', { shape: 'box', size: [0.05, 0.05, 0.73], at: [1.025, 0.43, 0], mirror: 'xy', bevel: 0.004, surface: wood }),
      part('rail', { shape: 'box', size: [2, 0.029, 0.14], at: [0, 0.43, 0.19], mirror: 'y', surface: wood }),
      part('end', { shape: 'box', size: [0.028, 0.84, 0.51], at: [1.025, 0, 0.19], mirror: 'x', surface: wood }),
      part('deck', { shape: 'box', size: [2, 0.84, 0.022], at: [0, 0, 0.268], surface: wood }),
      part('spindle', {
        shape: 'box', size: [0.027, 0.02, 0.41], at: [-0.92, 0.43, 0.33], repeat: { count: 17, step: [0.115, 0, 0] }, surface: wood,
      }),
      part('crest', { shape: 'box', size: [2.1, 0.05, 0.057], at: [0, 0.43, 0.73], round: 0.009, surface: wood }),
      part('seat', { shape: 'box', size: [2, 0.84, 0.17], at: [0, 0, 0.29], round: 0.047, surface: \`fabric:\${set.fabric}\`, material: 'foam', rest: true }),
      set.bolsters && [
        part('bolster', { shape: 'cylinder', size: [0.235, 0.235, 0.78], at: [0.875, 0.39, 0.576], rotate: [90, 0, 0], mirror: 'x', surface: \`fabric:\${set.soft}\`, material: 'foam' }),
        part('button', { shape: 'sphere', size: [0.047, 0.025, 0.047], at: [0.875, -0.39, 0.553], mirror: 'x', surface: set.accent }),
      ],
      Array.from({ length: set.pillows }, (_, i) => part('pillow ' + (i + 1), {
        shape: 'cushion', size: [0.47, 0.18, 0.43], at: [(i - (set.pillows - 1) / 2) * 0.49, 0.2, 0.44],
        rotate: [-17, dice.whole('tilt ' + i, -6, 6), 0], surface: i % 2 ? \`checked:\${set.soft}\` : \`fabric:\${set.accent}\`,
      })),
    ],
  }
}
`

export default text
