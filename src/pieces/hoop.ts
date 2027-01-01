/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Post and brackets',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Rim and markings',
  },
  rimHeight: {
    type: 'number',
    minimum: 2.45,
    maximum: 3.05,
    default: 3.05,
    description: 'Height of the rim',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A basketball hoop with a marked backboard and a chain net on a cantilevered post',
  roles: ['play'],
  tags: ['city', 'suburb', 'metal'],
} as const

export const options = {
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Post and brackets' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Rim and markings' },
  rimHeight: { type: 'number', minimum: 2.45, maximum: 3.05, default: 3.05, description: 'Height of the rim' },
} as const

export default function hoop(_: Where, _dice: Dice, { metal, accent, rimHeight: h }: OptionsOf<typeof options>) {
  const steel = 'metal:' + metal
  const rim = 'metal:' + accent
  const net = '#eceae2'
  return {
    name: 'Basketball hoop',
    parts: [
      part('post', { shape: 'tube', path: [[0, 0.65, 0], [0, 0.65, h - 0.23], [0, 0.32, h + 0.14],
        [0, -0.18, h + 0.14]], thick: 0.14, bend: 0.16, surface: steel }),
      part('bracket', { shape: 'tube', path: [[0, 0.62, h - 0.31], [0.46, -0.17, h + 0.32]],
        thick: [0.062, 0.062], mirror: 'x', surface: steel }),
      part('board', { shape: 'box', size: [1.8, 0.07, 1.05], at: [0, -0.2, h - 0.15], surface: '#eeeade', material: 'plywood' }),
      part('border', { shape: 'outline', thick: 0.009, at: [0, -0.237, h], surface: steel,
        outline: [[-0.88, -0.13], [0.88, -0.13], [0.88, 0.88], [-0.88, 0.88]],
        holes: [[[-0.84, -0.09], [0.84, -0.09], [0.84, 0.84], [-0.84, 0.84]]] }),
      part('target', { shape: 'outline', thick: 0.009, at: [0, -0.237, h], surface: accent,
        outline: [[-0.3, 0], [0.3, 0], [0.3, 0.45], [-0.3, 0.45]],
        holes: [[[-0.26, 0.04], [0.26, 0.04], [0.26, 0.41], [-0.26, 0.41]]] }),
      part('mount', { shape: 'box', size: [0.14, 0.14, 0.09], at: [0, -0.3, h - 0.09], surface: rim }),
      part('rim', { shape: 'ring', size: [0.5, 0.5, 0.026], at: [0, -0.59, h - 0.026], surface: rim }),
      [-1, 1].map(s => part('chain ' + s, { shape: 'tube', thick: [0.011, 0.011], surface: net, sharp: true,
        path: [[0.237, -0.59, h - 0.02], [0.144, -0.59 + s * 0.09, h - 0.21], [0.074, -0.59 + s * 0.123, h - 0.41]],
        repeat: { count: 12, around: 'z', center: [0, -0.59, 0] } })),
    ],
  }
}
`

export default text
