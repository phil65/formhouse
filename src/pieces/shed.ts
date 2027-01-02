/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  trim: {
    type: 'string',
    format: 'color',
    default: '#e5ddc8',
  },
  felt: {
    type: 'string',
    format: 'color',
    default: '#454a45',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A timber garden shed with a felt roof, a little window and a braced door',
  roles: ['shelter'],
  tags: ['garden', 'wood'],
} as const

export const options = {
  trim: { type: 'string', format: 'color', default: '#e5ddc8' },
  felt: { type: 'string', format: 'color', default: '#454a45' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
} as const

export default function shed(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const wood = 'wood:' + set.wood
  const trim = 'wood:' + set.trim
  return {
    name: 'Garden shed',
    parts: [
      part('boards', { shape: 'box', size: [2.6, 1.9, 2], at: [0, 0, 0], surface: wood }),
      part('gable', {
        shape: 'outline',
        outline: [
          [-1.3, 0],
          [1.3, 0],
          [0, 0.46],
        ],
        thick: 1.9,
        at: [0, 0, 2],
        surface: wood,
      }),
      [-1, 1].map((side) =>
        part('roof ' + side, {
          shape: 'box',
          size: [1.52, 2.16, 0.08],
          at: [side * 0.7, 0, 2.23],
          rotate: [0, side * 19.5, 0],
          surface: set.felt,
        }),
      ),
      part('door', { shape: 'box', size: [0.9, 0.06, 1.85], at: [-0.52, -0.98, 0.04], surface: 'wood:#604d3b' }),
      part('brace', {
        shape: 'box',
        size: [0.1, 0.04, 1.8],
        at: [-0.52, -1.03, 0.17],
        rotate: [0, 26, 0],
        surface: wood,
      }),
      [0.14, 1.7].map((z, i) =>
        part('rail ' + i, { shape: 'box', size: [0.86, 0.04, 0.1], at: [-0.52, -1.03, z], surface: wood }),
      ),
      part('frame', { shape: 'box', size: [0.9, 0.06, 0.72], at: [0.61, -0.98, 1], surface: trim }),
      [0.41, 0.81].map((x, i) =>
        part('pane ' + i, { shape: 'box', size: [0.35, 0.02, 0.6], at: [x, -1.02, 1.06], surface: '#354650' }),
      ),
    ],
  }
}
`

export default text
