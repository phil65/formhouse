/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1.6,
    maximum: 3,
    default: 2.2,
    description: 'Outside of the square in metres',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Boards of the surround',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Bucket',
  },
  castle: {
    type: 'boolean',
    default: true,
    description: 'Turrets of damp sand',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A sandpit with broad timber seats, a bucket and a little sandcastle',
  roles: ['play'],
  tags: ['garden', 'wood', 'playful'],
} as const

export const options = {
  width: { type: 'number', minimum: 1.6, maximum: 3, default: 2.2, description: 'Outside of the square in metres' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Boards of the surround' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Bucket' },
  castle: { type: 'boolean', default: true, description: 'Turrets of damp sand' },
} as const

export default function sandpit(_: Where, dice: Dice, { width, wood, accent, castle }: OptionsOf<typeof options>) {
  const x = width / 2
  const side = { count: 4, around: 'z' } as const
  const sand = 'sand:#e7ca8e'
  const wet = 'sand:#c9a264'
  const timber = 'wood:' + wood
  const a = x - 0.41
  return {
    name: 'Sandpit',
    parts: [
      part('wall', { shape: 'box', size: [width - 0.16, 0.065, 0.25], at: [0.0325, x - 0.08, 0],
        surface: timber, repeat: side }),
      part('rim', { shape: 'box', size: [width - 0.19, 0.19, 0.054], at: [0.095, x - 0.095, 0.25],
        bevel: 0.01, surface: timber, repeat: side, rest: true }),
      part('sand', { shape: 'box', size: [width - 0.21, width - 0.21, 0.18], surface: sand, rest: true }),
      part('bucket', { shape: 'body', sections: [[0, 0.16, 0.16], [0.21, 0.22, 0.22]], hollow: 0.012,
        at: [a, -a, 0.18], surface: accent }),
      part('handle', { shape: 'tube', path: [[-0.1, 0, 0], [-0.08, 0, 0.1], [0, 0, 0.13],
        [0.08, 0, 0.1], [0.1, 0, 0]], sharp: true, thick: [0.014, 0.014], surface: '#eee8d9', at: [a, -a, 0.37] }),
      castle && [
        part('keep', { shape: 'box', size: [0.43, 0.4, 0.17], top: 0.83, surface: wet, at: [-0.18, 0.12, 0.18], rest: true }),
        part('tower', { shape: 'cylinder', size: [0.22, 0.22, 0.21], top: 0.73, at: [-0.18, 0.12, 0.35], surface: wet, rest: true }),
        [-1, 1].map(s => part('turret ' + s, { shape: 'cylinder', top: 0.74, surface: wet,
          size: [0.21, 0.21, dice.between('height ' + s, 0.19, 0.27)], at: [-0.18 + s * 0.19, -0.07, 0.18],
          repeat: { count: 2, step: [0, 0.38, 0] }, rest: true })),
      ],
    ],
  }
}
`

export default text
