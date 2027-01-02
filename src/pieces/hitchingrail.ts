/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  length: {
    type: 'number',
    minimum: 1.6,
    maximum: 3,
    default: 2.2,
    description: 'Length of the crossbar in metres',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Posts and crossbar',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Post straps and rings',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A stout timber rail between two posts, with iron rings for tying horses',
  roles: ['street'],
  tags: ['american', 'wood', 'rustic'],
} as const

export const options = {
  length: { type: 'number', minimum: 1.6, maximum: 3, default: 2.2, description: 'Length of the crossbar in metres' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Posts and crossbar' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Post straps and rings' },
} as const

export default function rail(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const wood = 'wood:' + set.wood
  const iron = 'metal:' + set.metal
  return {
    name: 'Hitching rail',
    parts: [
      part('rail', { shape: 'box', size: [set.length, 0.13, 0.15], at: [0, 0, 1], surface: wood, rest: true }),
      [-1, 1].map(s => {
        const x = s * (set.length / 2 - 0.18)
        return [
          part('post ' + s, { shape: 'box', size: [0.16, 0.16, 1], at: [x, 0, 0], surface: wood }),
          part('strap ' + s, { shape: 'box', size: [0.17, 0.17, 0.06], at: [x, 0, 0.88], surface: iron }),
          part('bolt ' + s, { shape: 'box', size: [0.04, 0.05, 0.04], at: [x, -0.078, 1.05], surface: iron }),
          part('ring ' + s, { shape: 'ring', size: [0.14, 0.018, 0.14], at: [x, -0.095, 0.94], surface: iron }),
        ]
      }),
    ],
  }
}
`

export default text
