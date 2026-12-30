/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A pair of swings on a timber frame with steel brackets and painted seats',
  roles: ['play'],
  tags: ['garden', 'wood', 'playful'],
} as const

export const options = {
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c' },
} as const

export default function swing(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const wood = 'wood:' + set.wood
  const iron = 'metal:' + set.metal
  return {
    name: 'Swings',
    parts: [
      [-1, 1].map((side) =>
        part('leg ' + side, {
          shape: 'tube',
          path: [
            [1.82, side * 1.12, 0],
            [1.82, 0, 2.64],
          ],
          thick: 0.14,
          foot: true,
          surface: wood,
          mirror: 'x',
        }),
      ),
      part('brace', {
        shape: 'tube',
        path: [
          [1.82, -0.57, 1.28],
          [1.82, 0.57, 1.28],
        ],
        thick: 0.09,
        surface: wood,
        mirror: 'x',
      }),
      part('beam', {
        shape: 'tube',
        path: [
          [-2.04, 0, 2.7],
          [2.04, 0, 2.7],
        ],
        thick: 0.18,
        surface: wood,
      }),
      part('socket', { shape: 'box', at: [1.82, 0, 2.45], size: [0.2, 0.31, 0.36], surface: iron, mirror: 'x' }),
      part('seat', {
        shape: 'box',
        size: [0.56, 0.24, 0.058],
        at: [0.78, 0, 0.48],
        surface: set.accent,
        round: 0.02,
        mirror: 'x',
      }),
      [-1, 1].map((side) => {
        const x = 0.78 + side * 0.26
        const top = 0.78 + side * 0.38
        return [
          part('hook ' + side, {
            shape: 'box',
            at: [top, 0, 2.56],
            size: [0.07, 0.1, 0.09],
            surface: iron,
            mirror: 'x',
          }),
          part('chain ' + side, {
            shape: 'tube',
            path: [
              [x, 0, 0.53],
              [top, 0, 2.56],
            ],
            thick: 0.022,
            surface: iron,
            mirror: 'x',
          }),
        ]
      }),
    ],
  }
}
`

export default text
