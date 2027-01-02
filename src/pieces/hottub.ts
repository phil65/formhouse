/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  diameter: {
    type: 'number',
    minimum: 1.6,
    maximum: 2.6,
    multipleOf: 0.05,
    default: 2,
    axis: 'width',
  },
  rimHeight: {
    type: 'number',
    minimum: 0.65,
    maximum: 1,
    multipleOf: 0.05,
    default: 0.85,
  },
  jets: {
    type: 'integer',
    minimum: 0,
    maximum: 12,
    default: 6,
  },
  steps: {
    type: 'boolean',
    default: true,
  },
  lined: {
    type: 'boolean',
    default: false,
    description: 'A glazed lip over the staves',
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
  water: {
    type: 'string',
    format: 'color',
    default: '#73bfc6',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A round wooden hot tub with two hoops, optional steps and bubbling jets',
  roles: ['bathtub'],
  tags: ['garden', 'wood', 'nordic'],
} as const

export const options = {
  diameter: { type: 'number', minimum: 1.6, maximum: 2.6, multipleOf: 0.05, default: 2, axis: 'width' },
  rimHeight: { type: 'number', minimum: 0.65, maximum: 1, multipleOf: 0.05, default: 0.85 },
  jets: { type: 'integer', minimum: 0, maximum: 12, default: 6 },
  steps: { type: 'boolean', default: true },
  lined: { type: 'boolean', default: false, description: 'A glazed lip over the staves' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  water: { type: 'string', format: 'color', default: '#73bfc6' },
} as const

export default function hottub(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { diameter: d, rimHeight: h } = set
  const wood = 'wood:' + set.wood
  const metal = 'metal:' + set.metal
  const lip = set.lined ? 'ceramic:#f4efe5' : wood
  const r = d / 2
  const count = Math.round(d * Math.PI / 0.119)
  const half = Math.tan(Math.PI / count)
  const outer = r - 0.027
  const inner = r - 0.072
  const step = h / 3
  const parts = [
    part('stave', { shape: 'outline', flat: true, thick: h - 0.06, bevel: 0.003, surface: wood, repeat: { count, around: 'z' },
      outline: [[-outer * half, outer], [-inner * half, inner], [inner * half, inner], [outer * half, outer]] }),
    part('floor', { shape: 'cylinder', size: [2 * inner, 2 * inner, 0.048], surface: wood }),
    [0.14, 0.74].map((share, i) => part('hoop ' + i, { shape: 'ring', size: [d - 0.02, d - 0.02, 0.058],
      thick: 0.022, at: [0, 0, share * h], surface: metal })),
    part('lip', { shape: 'turned', at: [0, 0, h - 0.06], size: [d, d, 0.06], surface: lip,
      profile: [[0.99, 0], [1, 0.25], [1, 0.76], [0.99, 1], [1 - 0.24 / d, 1], [1 - 0.26 / d, 0.76], [1 - 0.26 / d, 0]] }),
    part('water', { shape: 'cylinder', size: [d - 0.256, d - 0.256, 0.022], at: [0, 0, h - 0.059], surface: 'water:' + set.water }),
    set.steps && [
      [1, 2].map(i => group('step ' + i, { at: [0, -r - 0.26 * (2.5 - i), 0], parts: [
        part('side', { shape: 'box', at: [0.32, 0, 0], size: [0.052, 0.26, i * step - 0.04], mirror: 'x', surface: wood, round: 0.006 }),
        part('riser', { shape: 'box', at: [0, -0.105, (i - 1) * step], size: [0.59, 0.04, step - 0.04], surface: wood }),
        part('tread', { shape: 'box', at: [0, 0, i * step - 0.04], size: [0.78, 0.26, 0.04], surface: wood, round: 0.009 }),
      ] })),
      part('handrail', { shape: 'tube', thick: 0.039, bend: 0.08, surface: metal, path: [
        [0.32, -r - 0.43, step], [0.32, -r - 0.43, step + 0.65], [0.32, -r + 0.13, h + 0.31], [0.32, -r + 0.13, h],
      ] }),
    ],
    Array.from({ length: set.jets }, (_, i) => {
      const angle = i * 2 * Math.PI / set.jets
      const x = (r - 0.32) * Math.cos(angle)
      const y = (r - 0.32) * Math.sin(angle)
      return group('jet ' + i, { at: [x, y, h - 0.038], parts: [
        part('foam', { shape: 'sphere', half: true, size: [0.134, 0.13, 0.022], surface: '#c2edf1' }),
        Array.from({ length: 8 }, (_, j) => {
          const key = i + '-' + j
          const a = j * Math.PI / 4
          const radius = dice.between('spread' + key, 0.06, 0.155)
          const size = dice.between('bubble' + key, 0.022, 0.058)
          return part('bubble ' + j, { shape: 'sphere', half: true, size: [size, size, size / 2],
            at: [radius * Math.cos(a), radius * Math.sin(a), 0], surface: '#efffff' })
        }),
      ] })
    }),
  ]
  return { name: 'Hot tub', parts: group('tub', { at: [0, set.steps ? 0.26 : 0, 0], parts }) }
}
`

export default text
