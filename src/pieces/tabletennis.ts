/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Net and brackets',
  },
  paint: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#206d83',
    description: 'Playing surface',
  },
  bats: {
    type: 'boolean',
    default: true,
    description: 'Two bats and a ball on the table',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'An outdoor table tennis table on concrete trestles with a steel net',
  roles: ['play'],
  tags: ['city', 'suburb', 'metal'],
} as const

export const options = {
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Net and brackets' },
  paint: { type: 'string', means: 'color', format: 'color', default: '#206d83', description: 'Playing surface' },
  bats: { type: 'boolean', default: true, description: 'Two bats and a ball on the table' },
} as const

export default function tabletennis(_: Where, _dice: Dice, { metal, paint, bats }: OptionsOf<typeof options>) {
  const white = '#faf9f0'
  const steel = 'metal:' + metal
  return {
    name: 'Table tennis',
    parts: [
      part('trestle', { shape: 'outline', thick: 0.18, at: [0.81, 0, 0], rotate: 90, surface: 'concrete', mirror: 'x',
        outline: [[-0.56, 0], [0.56, 0], [0.56, 0.09], [0.31, 0.24], [0.6, 0.63],
          [0.6, 0.67], [-0.6, 0.67], [-0.6, 0.63], [-0.31, 0.24], [-0.56, 0.09]] }),
      part('stretcher', { shape: 'box', size: [1.62, 0.22, 0.2], at: [0, 0, 0.35], surface: 'concrete', rest: true }),
      part('top', { shape: 'box', size: [2.74, 1.525, 0.09], at: [0, 0, 0.67], surface: paint, material: 'concrete', rest: true }),
      part('line', { shape: 'box', size: [2.74, 0.02, 0.003], at: [0, 0.7525, 0.76], mirror: 'y', surface: white }),
      part('end', { shape: 'box', size: [0.02, 1.485, 0.003], at: [1.36, 0, 0.76], mirror: 'x', surface: white }),
      part('centre', { shape: 'box', size: [2.7, 0.009, 0.003], at: [0, 0, 0.76], surface: white }),
      part('bracket', { shape: 'box', size: [0.044, 0.13, 0.065], at: [0, 0.82, 0.69], mirror: 'y', surface: steel }),
      part('post', { shape: 'box', size: [0.03, 0.03, 0.18], at: [0, 0.868, 0.74], mirror: 'y', surface: steel }),
      part('net', { shape: 'box', size: [0.015, 1.74, 0.014], at: [0, 0, 0.767],
        repeat: { count: 5, step: [0, 0, 0.03] }, surface: steel }),
      part('tape', { shape: 'box', size: [0.02, 1.74, 0.019], at: [0, 0, 0.901], surface: white }),
      bats && [
        [-1, 1].map(s => [
          part('bat ' + s, { shape: 'cylinder', size: [0.17, 0.15, 0.015], at: [s, s * 0.39, 0.76],
            surface: s > 0 ? '#d94432' : '#21212b' }),
          part('grip ' + s, { shape: 'box', size: [0.13, 0.034, 0.02], at: [1.135*s, s*0.39, 0.76], surface: 'wood' }),
        ]),
        part('ball', { shape: 'sphere', size: [0.04, 0.04, 0.04], at: [0.91, 0.25, 0.76], surface: white }),
      ],
    ],
  }
}
`

export default text
