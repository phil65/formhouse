/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.9,
    maximum: 2.4,
    multipleOf: 0.1,
    default: 1.5,
  },
  back: {
    type: 'boolean',
    default: true,
    description: 'Something to lean on, with arms',
  },
  boards: {
    type: 'integer',
    minimum: 2,
    maximum: 5,
    default: 4,
    description: 'Of its seat',
  },
  frame: {
    type: 'string',
    enum: ['wood', 'metal'],
    default: 'metal',
    description: 'What its feet are made of',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
  pads: {
    type: 'boolean',
    default: false,
    description: 'A long cushion on it',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Of that cushion',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A bench of boards, for a garden or a hall',
  roles: ['bench'],
  tags: ['garden', 'wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.9, maximum: 2.4, multipleOf: 0.1, default: 1.5 },
  back: { type: 'boolean', default: true, description: 'Something to lean on, with arms' },
  boards: { type: 'integer', minimum: 2, maximum: 5, default: 4, description: 'Of its seat' },
  frame: { type: 'string', enum: ['wood', 'metal'], default: 'metal', description: 'What its feet are made of' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  pads: { type: 'boolean', default: false, description: 'A long cushion on it' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Of that cushion' },
} as const

const DEEP = 0.42

export default function bench(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, back, boards } = set
  const wood = \`wood:\${set.wood}\`
  const isMetal = set.frame === 'metal'
  const stuff = { surface: isMetal ? \`metal:\${set.metal}\` : wood, thick: isMetal ? 0.035 : 0.06, mirror: 'x' } as const
  const x = width / 2 - 0.12
  const board = (DEEP - (boards - 1) * 0.012) / boards
  return {
    name: 'Bench',
    parts: [
      part('front foot', { shape: 'tube', path: [[x, -0.21, 0], [x, -0.17, 0.4]], ...stuff }),
      part('rear foot', {
        shape: 'tube', path: back ? [[x, 0.27, 0.008], [x, 0.2, 0.42], [x, 0.31, 0.88]] : [[x, 0.21, 0], [x, 0.17, 0.4]], ...stuff,
      }),
      part('bearer', { shape: 'tube', path: [[x, -0.19, 0.395], [x, 0.2, 0.395]], ...stuff }),
      Array.from({ length: boards }, (_, i) =>
        part(\`board \${i + 1}\`, {
          shape: 'box', size: [width, board, 0.032], at: [0, -DEEP / 2 + board / 2 + i * (board + 0.012), 0.412], round: 0.007,
          rotate: dice.between(\`board \${i}\`, -0.15, 0.15), surface: wood, rest: !set.pads,
        })),
      back && [
        [0.55, 0.67, 0.79].map((z, i) =>
          part(\`back \${i + 1}\`, {
            shape: 'box', size: [width, 0.022, 0.09], at: [0, 0.188 + (z - 0.5) * 0.24, z], rotate: [-13, 0, 0], round: 0.007, surface: wood,
          })),
        part('arm', { shape: 'tube', path: [[x, -0.17, 0.4], [x, -0.19, 0.6], [x, -0.12, 0.64], [x, 0.24, 0.63]], ...stuff }),
      ],
      set.pads &&
        part('pad', { shape: 'cushion', size: [width - 0.3, DEEP - 0.02, 0.07], at: [0, 0, 0.436], surface: \`stripes:\${set.soft}\`, rest: true }),
    ],
  }
}
`

export default text
