/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 0.35,
    maximum: 1.15,
    default: 0.75,
  },
  diameter: {
    type: 'number',
    minimum: 0.085,
    maximum: 0.18,
    default: 0.12,
  },
  louvres: {
    type: 'integer',
    minimum: 0,
    maximum: 4,
    default: 2,
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    means: 'color',
  },
  light: {
    type: 'string',
    format: 'color',
    default: '#ffe2ad',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A low path light with an overhanging cap and optional louvres',
  roles: ['streetlamp'],
  tags: ['garden', 'contemporary', 'metal'],
} as const

export const options = {
  height: { type: 'number', minimum: 0.35, maximum: 1.15, default: 0.75 },
  diameter: { type: 'number', minimum: 0.085, maximum: 0.18, default: 0.12 },
  louvres: { type: 'integer', minimum: 0, maximum: 4, default: 2 },
  metal: { type: 'string', format: 'color', default: '#3b3d40', means: 'color' },
  light: { type: 'string', format: 'color', default: '#ffe2ad' },
} as const

export default function bollard(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { height, diameter: d, louvres } = set
  const metal = 'metal:' + set.metal
  const post = height - d - 0.035
  return {
    name: 'Path light',
    parts: [
      part('foot', {
        shape: 'turned', size: [d * 1.36, d * 1.36, 0.048], surface: metal,
        profile: [[1, 0], [1, 0.24], [0.95, 0.34], [0.79, 0.4], [0.77, 1]],
      }),
      part('post', { shape: 'cylinder', size: [d, d, post - 0.048], at: [0, 0, 0.048], surface: metal }),
      part('diffuser', { shape: 'cylinder', size: [d * 0.84, d * 0.84, d], at: [0, 0, post], surface: set.light, glow: true }),
      Array.from({ length: louvres }, (_, i) => part('louvre ' + i, {
        shape: 'ring', size: [d * 1.21, d * 1.21, 0.007], thick: d * 0.19,
        at: [0, 0, post + d * (i + 1) / (louvres + 1) - 0.0035], surface: metal,
      })),
      part('cap', {
        shape: 'turned', size: [d * 1.5, d * 1.5, 0.035], at: [0, 0, height - 0.035], surface: metal,
        profile: [[0.72, 0], [0.72, 0.2], [1, 0.25], [1, 0.71], [0.96, 0.84], [0.61, 0.98], [0.23, 1]],
      }),
    ],
  }
}
`

export default text
