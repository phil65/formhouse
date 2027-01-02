/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Beam',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Stand and grips',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Seats and pivot caps',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A timber seesaw on steel cheeks with hand grips and rubber stops',
  roles: ['play'],
  tags: ['garden', 'wood', 'playful'],
} as const

export const options = {
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Beam' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Stand and grips' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Seats and pivot caps' },
} as const

export default function seesaw(_: Where, dice: Dice, { wood, metal, accent }: OptionsOf<typeof options>) {
  const steel = 'metal:' + metal
  const slope = dice.pick('tilt', [-8, -5, 5, 8])
  return {
    name: 'Seesaw',
    parts: [
      part('cheeks', { shape: 'outline', outline: [[-0.31, 0], [0.31, 0], [0.11, 0.7], [0, 0.76], [-0.11, 0.7]],
        thick: 0.062, at: [0, 0.14, 0], mirror: 'y', surface: steel }),
      part('pin', { shape: 'tube', path: [[0, -0.19, 0.63], [0, 0.19, 0.63]], thick: 0.14, surface: accent }),
      group('board', {
        rotate: [0, slope, 0],
        at: [0, 0, 0.63],
        parts: [
          part('beam', { shape: 'box', at: [0, 0, -0.09], size: [3.42, 0.2, 0.18], surface: 'wood:' + wood, rest: true }),
          group('end', {
            mirror: 'x',
            parts: [
              part('seat', { shape: 'box', at: [1.48, 0, 0.09], size: [0.45, 0.33, 0.065], round: 0.03, surface: accent, rest: true }),
              part('handle', { shape: 'tube', at: [1.09, 0, 0.072], thick: 0.038, bend: 0.08,
                path: [[0, -0.07, 0], [0, -0.19, 0.32], [0, 0.19, 0.32], [0, 0.07, 0]], surface: steel }),
              part('buffer', { shape: 'cylinder', at: [1.53, 0, -0.24], size: [0.17, 0.17, 0.16], surface: '#272537' }),
            ],
          }),
        ],
      }),
    ],
  }
}
`

export default text
