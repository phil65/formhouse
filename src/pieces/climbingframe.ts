/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Posts',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Top rails and rungs',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Sockets and ropes',
  },
  bars: {
    type: 'integer',
    minimum: 5,
    maximum: 8,
    default: 6,
    description: 'Rungs between the ladders',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Monkey bars with a rung ladder at one end and a rope net at the other',
  roles: ['play'],
  tags: ['garden', 'wood', 'playful'],
} as const

export const options = {
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Posts' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Top rails and rungs' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Sockets and ropes' },
  bars: { type: 'integer', minimum: 5, maximum: 8, default: 6, description: 'Rungs between the ladders' },
} as const

export default function climbingframe(_: Where, _dice: Dice, { wood, metal, accent, bars }: OptionsOf<typeof options>) {
  const top = 1.86
  const x = 0.16 * (bars + 1)
  const steel = 'metal:' + metal
  return {
    name: 'Climbing frame',
    parts: [
      part('post', { shape: 'box', at: [x, 0.48, 0], size: [0.12, 0.12, top], bevel: 0.01,
        mirror: 'xy', surface: 'wood:' + wood }),
      part('cap', { shape: 'box', at: [x, 0.48, top - 0.13], size: [0.14, 0.14, 0.21],
        mirror: 'xy', surface: accent, rest: true }),
      part('rail', { shape: 'tube', path: [[-x, 0.48, top], [x, 0.48, top]], thick: 0.1, surface: steel, mirror: 'y' }),
      part('bar', { shape: 'tube', path: [[-x + 0.32, -0.48, top], [-x + 0.32, 0.48, top]], thick: 0.036,
        surface: accent, repeat: { count: bars, step: [0.32, 0, 0] } }),
      part('ladder', { shape: 'tube', path: [[-x, -0.48, 0.31], [-x, 0.48, 0.31]], thick: 0.041,
        surface: steel, repeat: { count: 6, step: [0, 0, 0.31] } }),
      part('anchor', { shape: 'tube', path: [[x, -0.48, 0.18], [x, 0.48, 0.18]], thick: [0.055, 0.055],
        surface: steel, repeat: { count: 2, step: [0, 0, top - 0.18] } }),
      part('cord', { shape: 'tube', path: [[x, -0.24, 0.18], [x, -0.24, top]], thick: [0.03, 0.03],
        surface: accent, repeat: { count: 3, step: [0, 0.24, 0] } }),
      part('rope', { shape: 'tube', path: [[x, -0.45, 0.46], [x, 0.45, 0.46]], thick: [0.03, 0.03],
        surface: accent, repeat: { count: 5, step: [0, 0, 0.28] } }),
    ],
  }
}
`

export default text
