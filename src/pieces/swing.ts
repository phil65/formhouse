/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  compact: {
    type: 'boolean',
    default: false,
    description: 'A lower garden frame with rope swings on a 2.4 metre beam',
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
  compact: { type: 'boolean', default: false, description: 'A lower garden frame with rope swings on a 2.4 metre beam' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c' },
} as const

export default function swing(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const wood = 'wood:' + set.wood
  const iron = 'metal:' + set.metal
  const small = set.compact
  const post = small ? 1.12 : 1.82
  const half = small ? 1.2 : 2.04
  const spread = small ? 0.65 : 1.12
  const beam = small ? 2.14 : 2.7
  const hook = small ? 2.05 : 2.56
  const seat = small ? 0.4 : 0.78
  return {
    name: 'Swings',
    parts: [
      [-1, 1].map((side) =>
        part('leg ' + side, {
          shape: 'tube',
          path: [
            [post, side * spread, 0],
            [post, 0, small ? 2.1 : 2.64],
          ],
          thick: small ? 0.09 : 0.14,
          foot: true,
          surface: wood,
          mirror: 'x',
        }),
      ),
      part('brace', {
        shape: 'tube',
        path: small ? [[post, -0.38, 0.9], [post, 0.38, 0.9]] : [[post, -0.57, 1.28], [post, 0.57, 1.28]],
        thick: small ? 0.06 : 0.09,
        surface: wood,
        mirror: 'x',
      }),
      part('beam', {
        shape: 'tube',
        path: [[-half, 0, beam], [half, 0, beam]],
        thick: small ? 0.11 : 0.18,
        surface: wood,
      }),
      !small && part('socket', { shape: 'box', at: [1.82, 0, 2.45], size: [0.2, 0.31, 0.36], surface: iron, mirror: 'x' }),
      part('seat', {
        shape: 'box',
        size: small ? [0.46, 0.19, 0.036] : [0.56, 0.24, 0.058],
        at: [seat, 0, 0.48],
        surface: set.accent,
        round: small ? 0.012 : 0.02,
        mirror: 'x',
      }),
      [-1, 1].map((side) => {
        const x = seat + side * (small ? 0.2 : 0.26)
        const top = small ? x : seat + side * 0.38
        return [
          part('hook ' + side, {
            shape: 'box',
            at: [top, 0, hook],
            size: [0.07, 0.1, 0.09],
            surface: iron,
            mirror: 'x',
          }),
          part((small ? 'rope ' : 'chain ') + side, {
            shape: 'tube',
            path: [[x, 0, small ? 0.5 : 0.53], [top, 0, hook]],
            thick: small ? 0.016 : 0.022,
            surface: small ? '#d9c69c' : iron,
            mirror: 'x',
          }),
        ]
      }),
    ],
  }
}
`

export default text
