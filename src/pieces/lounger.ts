/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.6,
    maximum: 0.9,
    multipleOf: 0.01,
    default: 0.72,
  },
  length: {
    type: 'number',
    minimum: 1.85,
    maximum: 2.2,
    multipleOf: 0.05,
    default: 1.95,
    axis: 'depth',
  },
  angle: {
    type: 'integer',
    minimum: 0,
    maximum: 65,
    default: 26,
    description: 'Degrees above the bed',
  },
  bolster: {
    type: 'boolean',
    default: true,
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  fabric: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#6f8a80',
  },
  cloth: {
    type: 'string',
    means: 'material',
    enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'],
    default: 'fabric',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Of the neck roll',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A slatted sun lounger with a propped back, two long pads and a neck roll',
  roles: ['chair'],
  tags: ['garden', 'coast', 'wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.6, maximum: 0.9, multipleOf: 0.01, default: 0.72 },
  length: { type: 'number', minimum: 1.85, maximum: 2.2, multipleOf: 0.05, default: 1.95, axis: 'depth' },
  angle: { type: 'integer', minimum: 0, maximum: 65, default: 26, description: 'Degrees above the bed' },
  bolster: { type: 'boolean', default: true },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  fabric: { type: 'string', means: 'color', format: 'color', default: '#6f8a80' },
  cloth: { type: 'string', means: 'material', enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'], default: 'fabric' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of the neck roll' },
} as const

export default function lounger(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, length, angle } = set
  const x = width / 2
  const hinge = length / 2 - 0.78
  const wood = 'wood:' + set.wood
  const fabric = set.cloth + ':' + set.fabric
  const side = { shape: 'box', surface: wood, round: 0.008, mirror: 'x' } as const
  const radians = angle * Math.PI / 180
  // The head pivots about the seam between the pads, leaving the full length of the rails on the ground.
  const link = (name: string, from: number, to: number) => part(name, {
    shape: 'tube', thick: 0.026, surface: 'brass', mirror: 'x', path: [
      [x - 0.056, hinge + from, 0.236],
      [x - 0.056, hinge + to * Math.cos(radians) + 0.11 * Math.sin(radians), 0.397 + to * Math.sin(radians) - 0.11 * Math.cos(radians)],
    ],
  })
  const deck = (span: number, back: boolean) => {
    const count = Math.round(span / 0.09)
    const gap = span / count
    const centre = (back ? 1 : -1) * (span / 2 + 0.006)
    return [
      part('runner', { ...side, size: [0.041, span, 0.038], at: [x - 0.082, centre, -0.13] }),
      part('slat', { shape: 'box', size: [width - 0.022, gap - 0.012, 0.022], at: [0, centre - (span - gap) / 2, -0.092],
        repeat: { count, step: [0, gap, 0] }, round: 0.006, surface: wood }),
      part('pad', { shape: 'cushion', size: [width - 0.05, span, 0.07], at: [0, centre, -0.07], surface: fabric, rest: !back }),
    ]
  }
  return {
    name: 'Sun lounger',
    parts: [
      part('rail', { ...side, size: [0.06, length, 0.079], at: [x - 0.03, 0, 0.188] }),
      part('leg', { ...side, size: [0.06, 0.075, 0.188], at: [x - 0.03, length / 2 - 0.15, 0], mirror: 'xy' }),
      part('tie', { shape: 'box', size: [width - 0.12, 0.06, 0.079], at: [0, length / 2 - 0.085, 0.188],
        mirror: 'y', round: 0.007, surface: wood }),
      part('crossbar', { shape: 'box', size: [width - 0.12, 0.08, 0.079], at: [0, hinge - 0.07, 0.188], surface: wood }),
      link('hinge', 0, 0.036),
      link('prop', 0.7, 0.46),
      group('bed', { at: [0, hinge, 0.397], parts: deck(length - 0.8, false) }),
      group('head', { at: [0, hinge, 0.397], rotate: [angle, 0, 0], parts: [
        deck(0.75, true),
        set.bolster && [
          part('roll', { shape: 'tube', path: [[-0.28 * width, 0.64, 0.067], [0.28 * width, 0.64, 0.067]],
            thick: 0.138, surface: 'fabric:' + set.accent }),
          part('strap', { shape: 'tube', path: [[0.19 * width, 0.64, 0.116], [0.19 * width, 0.778, 0.004], [0.19 * width, 0.737, -0.084]],
            thick: [0.036, 0.005], bend: 0.025, surface: 'fabric:' + set.accent, mirror: 'x' }),
          part('welt', { shape: 'ring', size: [0.009, 0.145, 0.145], at: [0.263 * width, 0.64, -0.0055],
            surface: fabric, mirror: 'x' }),
        ],
      ] }),
    ],
  }
}
`

export default text
