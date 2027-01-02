/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  paint: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#165da4',
    description: 'Paint on the chairs and the table frame',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Boards of the table top',
  },
  rush: {
    type: 'string',
    format: 'color',
    default: '#deb572',
    description: 'Rush woven from the edges inwards',
  },
  round: {
    type: 'boolean',
    default: false,
    description: 'A round top instead of a square one',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A little Greek café table between two painted ladder-back chairs with woven rush seats',
  roles: ['table', 'chair'],
  tags: ['mediterranean', 'coast', 'village', 'wood'],
} as const

export const options = {
  paint: { type: 'string', means: 'color', format: 'color', default: '#165da4', description: 'Paint on the chairs and the table frame' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Boards of the table top' },
  rush: { type: 'string', format: 'color', default: '#deb572', description: 'Rush woven from the edges inwards' },
  round: { type: 'boolean', default: false, description: 'A round top instead of a square one' },
} as const

export default function tavernset(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const blue = 'wood:' + set.paint
  const chair = dice.between('apart', 0.62, 0.69)
  const back = chair + 0.192
  const both = { mirror: 'x', surface: blue } as const
  const four = { mirror: 'xy', surface: blue } as const
  return {
    name: 'Café table and chairs',
    parts: [
      part('top', { shape: set.round ? 'cylinder' : 'box', at: [0, 0, 0.72], size: [0.68, 0.68, 0.04], surface: 'wood:' + set.wood, rest: true }),
      part('leg', { shape: 'box', at: [0.18, 0.18, 0], size: [0.048, 0.048, 0.72], ...four }),
      part('apron', { shape: 'box', at: [0, 0.18, 0.63], size: [0.36, 0.03, 0.09], surface: blue, repeat: { count: 4, around: 'z' } }),
      part('back post', { shape: 'box', at: [back, 0.188, 0], size: [0.039, 0.039, 0.89], ...four }),
      part('front post', { shape: 'box', at: [chair - 0.183, 0.188, 0], size: [0.039, 0.039, 0.415], ...four }),
      part('rungs', { shape: 'box', at: [back, 0, 0.57], size: [0.023, 0.36, 0.065], ...both, repeat: { count: 3, step: [0, 0, 0.113] } }),
      part('stretcher', { shape: 'box', at: [chair, 0.188, 0.17], size: [0.37, 0.024, 0.027], ...four }),
      part('seat', { shape: 'box', at: [chair, 0, 0.406], size: [0.413, 0.41, 0.041], surface: set.rush, material: 'wicker', mirror: 'x', rest: true }),
      // Each turn leaves a ridge on the four diagonals.
      [-1, 1].map(side => part('braid ' + side, { shape: 'box', at: [chair, 0, 0.446], size: [0.52, 0.014, 0.005],
        rotate: side * 45, mirror: 'x', surface: 'wood:' + set.wood })),
    ],
  }
}
`

export default text
