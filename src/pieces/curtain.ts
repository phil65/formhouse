/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.5,
    maximum: 3.6,
    multipleOf: 0.02,
    default: 1.86,
    description: 'From finial to finial',
  },
  drop: {
    type: 'number',
    minimum: 0.4,
    maximum: 4,
    multipleOf: 0.01,
    default: 2.1,
    description: 'From pole to hem',
  },
  open: {
    type: 'number',
    minimum: 0,
    maximum: 0.8,
    multipleOf: 0.1,
    default: 0.6,
    description: 'Share of the rail left open',
  },
  soft: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#e6dac4',
    description: 'Curtain fabric',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Pole and rings',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Finials',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A pair of curtains on a pole with rings, drawn together or gathered at the ends',
  roles: ['curtain'],
  tags: ['cloth', 'cosy'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.5, maximum: 3.6, multipleOf: 0.02, default: 1.86, description: 'From finial to finial' },
  drop: { type: 'number', minimum: 0.4, maximum: 4, multipleOf: 0.01, default: 2.1, description: 'From pole to hem' },
  open: { type: 'number', minimum: 0, maximum: 0.8, multipleOf: 0.1, default: 0.6, description: 'Share of the rail left open' },
  soft: { type: 'string', means: 'color', format: 'color', default: '#e6dac4', description: 'Curtain fabric' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Pole and rings' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Finials' },
} as const

export default function curtain(where: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { drop, open } = set
  const width = set.width - 0.058
  const metal = \`metal:\${set.metal}\`
  const end = width / 2
  const count = Math.ceil(width / 0.26)
  const span = (end - 0.064) * (1 - open)
  return {
    name: 'Curtains', lift: Math.max(0, Math.min(2.27, where.high - 0.08) - drop),
    parts: [
      part('pole', { shape: 'tube', path: [[-end, 0, drop], [end, 0, drop]], thick: 0.026, surface: metal }),
      part('finial', { shape: 'sphere', size: [0.058, 0.058, 0.058], at: [end, 0, drop - 0.029], mirror: 'x', surface: \`wood:\${set.wood}\` }),
      part('bracket', { shape: 'tube', path: [[end - 0.034, 0, drop], [end - 0.034, 0.083, drop]], thick: 0.015, mirror: 'x', surface: metal }),
      part('ring', {
        shape: 'ring', size: [0.007, 0.05, 0.05], at: [end - 0.064, 0, drop - 0.031],
        repeat: { count, step: [-span / (count - 1), 0, 0] }, mirror: 'x', surface: metal,
      }),
      part('cloth', {
        shape: 'sheet', folds: count, surface: \`fabric:\${set.soft}\`, mirror: 'x',
        lines: [
          [[end - 0.064 - span, 0, drop - 0.025], [end - 0.064, 0, drop - 0.025]],
          [[end - 0.064 - span, 0, 0], [end - 0.044, 0, 0]],
        ],
      }),
    ],
  }
}
`

export default text
