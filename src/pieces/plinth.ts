/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  baseHeight: {
    type: 'number',
    minimum: 0.65,
    maximum: 1.15,
    default: 0.9,
    description: 'Height of plinth',
  },
  case: {
    type: 'boolean',
    default: false,
    description: 'Glass cover over the exhibit',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Enamel on the sculpture',
  },
  form: {
    type: 'string',
    enum: ['loop', 'balance', 'twist', 'spires', 'empty', 'globe', 'vase', 'jug', 'lantern', 'scales'],
    default: 'loop',
    means: 'piece',
    description: 'Sculpture form, bare plinth, or any piece to exhibit',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'An abstract sculpture on a plinth, optionally under glass',
  roles: ['sculpture', 'display'],
  tags: ['contemporary', 'glass'],
} as const

export const options = {
  baseHeight: { type: 'number', minimum: 0.65, maximum: 1.15, default: 0.9, description: 'Height of plinth' },
  case: { type: 'boolean', default: false, description: 'Glass cover over the exhibit' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Enamel on the sculpture' },
  form: {
    type: 'string',
    enum: ['loop', 'balance', 'twist', 'spires', 'empty', 'globe', 'vase', 'jug', 'lantern', 'scales'],
    default: 'loop',
    means: 'piece',
    description: 'Sculpture form, bare plinth, or any piece to exhibit',
  },
} as const

const BUILTIN = ['loop', 'balance', 'twist', 'spires', 'empty']

export default function plinth(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const z = set.baseHeight
  const surface = 'metal:' + set.accent
  const size = dice.between('size', 0.38, 0.53)
  const builtin = typeof set.form === 'string' && BUILTIN.includes(set.form)
  return {
    name: 'Plinth',
    parts: [
      part('foot', { shape: 'box', size: [0.58,0.58,0.05], surface: '#514c46' }),
      part('plinth', { shape: 'box', size: [0.68,0.68,z-0.05], at: [0,0,0.05], surface: '#f6f2e8', rest: true }),
      !builtin
        ? put('exhibit', {
            from: set.form,
            at: [0, 0, z],
            within: set.case ? [0.6, 0.6, 0.78] : [0.66, 0.66, Math.max(0.8, where.high - z - 0.1)],
          })
        : set.form !== 'empty' && [
        part('base', { shape: 'box', size: [0.36,0.26,0.05], at: [0,0,z], surface: '#393332', rest: true }),
        set.form === 'loop' ? [
          part('loop', { shape: 'ring', size: [size,0.14,0.65], thick: 0.083, at: [0,0,z+0.05], rotate: 28, surface }),
          part('heart', { shape: 'sphere', size: [0.18,0.22,0.27], at: [0,0,z+0.12], surface: '#3b5557' }),
        ] : set.form === 'twist' ? Array.from({ length: 9 }, (_, i) =>
          part('plate ' + i, {
            shape: 'box', size: [size,0.21,0.072], at: [0,0,z+0.05+i*0.072], rotate: i*16,
            surface: i%2 ? '#383233' : surface, rest: true,
          })
        ) : set.form === 'spires' ? [-1,0,1].map(i =>
          part('spire ' + i, {
            shape: 'cylinder', size: [0.14,0.14,i === 0 ? 0.68 : 0.41+i*0.09], top: 0.08,
            at: [i*0.145,i*0.044,z+0.05], surface: i ? surface : '#284643',
          })
        ) : [
          part('column', { shape: 'cylinder', size: [0.22,0.22,0.35], top: 0.48, at: [0,0,z+0.05], surface: '#25434a' }),
          part('beam', { shape: 'box', size: [size,0.15,0.07], at: [0,0,z+0.4], rotate: -22, surface }),
          part('ball', { shape: 'sphere', size: [0.22,0.22,0.22], at: [0.095,-0.04,z+0.47], surface }),
        ],
      ],
      set.case && [
        part('front', { shape: 'box', size: [0.64,0.01,0.8], at: [0,0.315,z], mirror: 'y', surface: 'glass' }),
        part('sides', { shape: 'box', size: [0.01,0.62,0.8], at: [0.315,0,z], mirror: 'x', surface: 'glass' }),
        part('cover', { shape: 'box', size: [0.64,0.64,0.01], at: [0,0,z+0.8], surface: 'glass', rest: true }),
      ],
    ],
  }
}
`

export default text
