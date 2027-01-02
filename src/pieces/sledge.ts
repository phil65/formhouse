/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  length: {
    type: 'number',
    minimum: 1,
    maximum: 1.6,
    default: 1.25,
    description: 'Length in metres including the horns',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Steam-bent runners and slats',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Steel below the runners',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Paint on the outer slats and crossbars',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A wooden mountain sledge with curled horns, steel runners and a rope between them',
  roles: ['vehicle', 'play'],
  tags: ['central-european', 'wood', 'village', 'playful'],
} as const

export const options = {
  length: { type: 'number', minimum: 1, maximum: 1.6, default: 1.25, description: 'Length in metres including the horns' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Steam-bent runners and slats' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Steel below the runners' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Paint on the outer slats and crossbars' },
} as const

export default function sledge(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const wood = 'wood:' + set.wood
  const paint = 'wood:' + set.accent
  const back = set.length / 2
  const seat = set.length - 0.33
  return {
    name: 'Horn sledge',
    parts: [
      [-1, 1].map(s => {
        const x = s * 0.215
        const y = 0.165 + s * (seat / 2 - 0.12)
        const run: [number, number][] = [[back, 0], [0.36 - back, 0], [0.19 - back, 0.036], [0.07 - back, 0.13],
          [0.012 - back, 0.29], [0.04 - back, 0.4], [0.13 - back, 0.47], [0.22 - back, 0.45], [0.26 - back, 0.39]]
        return [
          part('runner ' + s, { shape: 'tube', path: run.map(([a, b]) => [x, a, b + 0.043]),
            thick: [0.048, 0.062], bend: 0.09, surface: wood }),
          part('steel ' + s, { shape: 'tube', path: run.slice(0, 4).map(([a, b]) => [x, a, b + 0.007]),
            thick: [0.05, 0.014], bend: 0.09, surface: 'metal:' + set.metal }),
          part('bar ' + s, { shape: 'box', at: [0, y, 0.225], size: [0.51, 0.055, 0.055], surface: paint }),
          [-1, 1].map(t => part('leg ' + s + ' ' + t, { shape: 'box', at: [t * 0.215, y, 0.074],
            size: [0.046, 0.07, 0.151], surface: wood })),
        ]
      }),
      [-2, -1, 0, 1, 2].map(i => part('slat ' + i, { shape: 'box', at: [i * 0.098, 0.165, 0.28],
        size: [0.086, seat, 0.025], surface: Math.abs(i) === 2 ? paint : wood, rest: true })),
      part('rope', { shape: 'tube', thick: 0.019, surface: '#c4aa7e',
        path: [[-0.215, 0.13 - back, 0.513], [0, 0.18 - back, 0.31], [0.215, 0.13 - back, 0.513]] }),
    ],
  }
}
`

export default text
