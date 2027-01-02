/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  seatHeight: {
    type: 'number',
    minimum: 0.6,
    maximum: 0.85,
    multipleOf: 0.01,
    default: 0.72,
  },
  base: {
    type: 'string',
    enum: ['pedestal', 'legs'],
    default: 'pedestal',
  },
  back: {
    type: 'boolean',
    default: true,
  },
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
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A padded bar stool with a low curved back and a foot rail',
  roles: ['stool'],
  tags: ['metal', 'midcentury', 'elegant'],
} as const

export const options = {
  seatHeight: { type: 'number', minimum: 0.6, maximum: 0.85, multipleOf: 0.01, default: 0.72 },
  base: { type: 'string', enum: ['pedestal', 'legs'], default: 'pedestal' },
  back: { type: 'boolean', default: true },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  fabric: { type: 'string', means: 'color', format: 'color', default: '#6f8a80' },
  cloth: { type: 'string', means: 'material', enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'], default: 'fabric' },
} as const

export default function barstool(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const h = set.seatHeight - 0.11
  const rail = h - 0.335
  const metal = 'metal:' + set.metal
  const wood = 'wood:' + set.wood
  const rod = { shape: 'tube', surface: metal } as const
  const x = 0.18 - 0.076 * rail / h
  return {
    name: 'Bar stool',
    parts: [
      set.base === 'legs' ? [
        part('leg', { ...rod, path: [[0.18, 0.18, 0], [0.104, 0.104, h]], foot: true, mirror: 'xy', thick: 0.027 }),
        part('rail', { ...rod, thick: 0.018, closed: true, bend: 0.018,
          path: [[x, x, rail], [-x, x, rail], [-x, -x, rail], [x, -x, rail]] }),
      ] : [
        part('base', { shape: 'turned', surface: metal, size: [0.42, 0.42, 0.059],
          profile: [[0.95, 0], [1, 0.16], [0.98, 0.32], [0.25, 0.67], [0.18, 1]] }),
        part('column', { shape: 'cylinder', size: [0.06, 0.06, h - 0.059], at: [0, 0, 0.059], surface: metal }),
        part('flange', { shape: 'cylinder', size: [0.077, 0.077, 0.04], top: 2, at: [0, 0, h - 0.04], surface: metal }),
        part('ring', { shape: 'ring', size: [0.38, 0.38, 0.022], at: [0, 0, rail - 0.011], surface: metal }),
        part('spoke', { ...rod, thick: 0.018, path: [[0, 0.026, rail], [0, 0.179, rail]], repeat: { count: 3, around: 'z' } }),
      ],
      part('seat', { shape: 'turned', size: [0.4, 0.4, 0.035], at: [0, 0, h], surface: wood,
        profile: [[0.89, 0], [0.99, 0.5], [1, 0.9], [0.98, 1]] }),
      part('pad', { shape: 'body', square: set.base === 'legs' ? 0.65 : 0, at: [0, 0, h + 0.035],
        sections: [[0, 0.34, 0.34], [0.03, 0.392, 0.392], [0.064, 0.37, 0.37], [0.075, 0.28, 0.28]],
        surface: set.cloth + ':' + set.fabric, rest: true }),
      set.back && [
        part('stay', { ...rod, thick: 0.018, mirror: 'x',
          path: [[0.12, 0.132, h + 0.017], [0.14, 0.174, h + 0.017], [0.148, 0.181, h + 0.202]], bend: 0.02 }),
        part('back', { shape: 'tube', ...arc({ radius: 0.234, from: 36, to: 144, z: h + 0.208 }),
          thick: [0.026, 0.116], surface: wood }),
      ],
    ],
  }
}
`

export default text
