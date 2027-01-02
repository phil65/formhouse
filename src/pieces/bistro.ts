/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.44,
    maximum: 0.6,
    multipleOf: 0.01,
    default: 0.51,
  },
  height: {
    type: 'number',
    minimum: 0.76,
    maximum: 0.96,
    multipleOf: 0.01,
    default: 0.86,
  },
  arms: {
    type: 'boolean',
    default: true,
  },
  backrest: {
    type: 'string',
    enum: ['cords', 'panel'],
    default: 'cords',
  },
  pad: {
    type: 'boolean',
    default: true,
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Of the seat board',
  },
  fabric: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#6f8a80',
    description: 'Of the back and seat',
  },
}

const text: string = `import type { Dice, OptionsOf, P3, Where } from 'formhouse/piece'

export const meta = {
  about: 'A tubular garden chair with a bowed panel or rows of cord across its back',
  roles: ['chair'],
  tags: ['garden', 'mediterranean', 'metal'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.44, maximum: 0.6, multipleOf: 0.01, default: 0.51 },
  height: { type: 'number', minimum: 0.76, maximum: 0.96, multipleOf: 0.01, default: 0.86 },
  arms: { type: 'boolean', default: true },
  backrest: { type: 'string', enum: ['cords', 'panel'], default: 'cords' },
  pad: { type: 'boolean', default: true },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Of the seat board' },
  fabric: { type: 'string', means: 'color', format: 'color', default: '#6f8a80', description: 'Of the back and seat' },
} as const

export default function bistro(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const x = set.width / 2 - 0.012
  const z = set.height - 0.012
  const seat = set.pad ? 0.424 : 0.44
  const frame = { shape: 'tube', thick: 0.024, surface: 'metal:' + set.metal } as const
  const fabric = 'fabric:' + set.fabric
  const rear = (h: number) => 0.19 + (h - seat) * 0.16
  const bow = (h: number): P3[] => [[-x, rear(h), h], [0, rear(h) + 0.044, h], [x, rear(h), h]]
  return {
    name: 'Bistro chair',
    parts: [
      part('back leg', { ...frame, foot: true, bend: 0.06, mirror: 'x',
        path: [[x, 0.244, 0], [x, 0.19, seat], [x, rear(z), z]] }),
      part('front leg', { ...frame, foot: true, bend: 0.048, mirror: 'x',
        path: set.arms ? [[x, -0.226, 0], [x, -0.19, 0.635], [x, rear(0.66), 0.66]]
          : [[x, -0.226, 0], [x, -0.19, seat], [x, 0.19, seat]] }),
      [-1, 1].map(s => part('crossbar ' + s, { ...frame, path: [[-x, s * 0.19, seat - 0.012], [x, s * 0.19, seat - 0.012]] })),
      part('seat', { shape: 'box', size: [2 * x - 0.023, 0.43, 0.023], round: 0.01, at: [0, -0.01, seat],
        surface: 'wood:' + set.wood }),
      !set.pad && part('facing', { shape: 'box', size: [2 * x - 0.032, 0.42, 0.007], at: [0, -0.01, seat + 0.023],
        round: 0.003, surface: set.fabric, rest: true }),
      set.pad && part('pad', { shape: 'cushion', size: [2 * x - 0.032, 0.418, 0.049], at: [0, -0.01, seat + 0.023],
        surface: fabric, rest: true }),
      part('top rail', { ...frame, path: bow(z) }),
      part('cap', { shape: 'sphere', size: [0.024, 0.024, 0.024], at: [x, rear(z), z - 0.012], mirror: 'x', surface: frame.surface }),
      set.backrest === 'panel'
        ? part('panel', { shape: 'sheet', thick: 0.016, lines: [bow(z - 0.16), bow(z - 0.026)], surface: set.fabric })
        : [1, 2, 3, 4].map(i => part('cord ' + i, { shape: 'tube', path: bow(z - i * 0.044), thick: 0.018, surface: fabric })),
    ],
  }
}
`

export default text
