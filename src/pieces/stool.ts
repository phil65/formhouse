/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 0.4,
    maximum: 0.8,
    default: 0.68,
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
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A round wooden stool on four splayed legs with a hoop to rest the feet on',
  roles: ['stool'],
  tags: ['wood', 'rustic'],
} as const

export const options = {
  height: { type: 'number', minimum: 0.4, maximum: 0.8, default: 0.68 },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
} as const

export default function stool(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const h = set.height
  const wood = \`wood:\${set.wood}\`
  return {
    name: 'Stool',
    parts: [
      part('seat', {
        shape: 'turned',
        profile: [
          [0.85, 0],
          [1, 0.22],
          [1, 0.8],
          [0.94, 1],
        ],
        size: [0.365, 0.365, 0.055],
        at: [0, 0, h - 0.055],
        surface: wood,
        rest: true,
      }),
      part('leg', {
        shape: 'tube',
        path: [
          [0.14, 0.14, 0],
          [0.088, 0.088, h - 0.048],
        ],
        foot: true,
        mirror: 'xy',
        thick: 0.036,
        surface: wood,
      }),
      part('footrest', {
        shape: 'ring',
        size: [0.36, 0.36, 0.022],
        at: [0, 0, h * 0.31],
        surface: \`metal:\${set.metal}\`,
      }),
    ],
  }
}
`

export default text
