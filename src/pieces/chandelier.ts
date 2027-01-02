/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  arms: {
    type: 'integer',
    minimum: 4,
    maximum: 16,
    default: 8,
    description: 'Candles on the lower tier',
  },
  tiers: {
    type: 'integer',
    minimum: 1,
    maximum: 2,
    default: 1,
  },
  diameter: {
    type: 'number',
    minimum: 0.6,
    maximum: 1.8,
    default: 0.9,
  },
  drop: {
    type: 'number',
    minimum: 0.8,
    maximum: 1.8,
    default: 1,
    axis: 'height',
  },
  crystals: {
    type: 'boolean',
    default: true,
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    means: 'color',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Candle sleeves',
  },
  light: {
    type: 'string',
    format: 'color',
    default: '#ffe2ad',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A chandelier with sweeping arms, candle sockets and optional crystal drops',
  roles: ['pendant'],
  tags: ['victorian', 'metal', 'elegant'],
} as const

export const options = {
  arms: { type: 'integer', minimum: 4, maximum: 16, default: 8, description: 'Candles on the lower tier' },
  tiers: { type: 'integer', minimum: 1, maximum: 2, default: 1 },
  diameter: { type: 'number', minimum: 0.6, maximum: 1.8, default: 0.9 },
  drop: { type: 'number', minimum: 0.8, maximum: 1.8, default: 1, axis: 'height' },
  crystals: { type: 'boolean', default: true },
  metal: { type: 'string', format: 'color', default: '#3b3d40', means: 'color' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Candle sleeves' },
  light: { type: 'string', format: 'color', default: '#ffe2ad' },
} as const

export default function chandelier(where: Where, _: Dice, set: OptionsOf<typeof options>) {
  const { arms, tiers, diameter, drop } = set
  const metal = 'metal:' + set.metal
  const crown = tiers === 2 ? 0.64 : 0.48
  const tier = (upper: boolean) => {
    const radius = (diameter / 2 - 0.044) * (upper ? 0.61 : 1)
    const repeat = { count: upper ? Math.max(3, Math.round(arms / 2)) : arms, around: 'z' } as const
    const z = upper ? 0.52 : 0.265
    const name = upper ? 'upper ' : 'lower '
    const low = z - (upper ? 0.092 : 0.145)
    return [
      part(name + 'arm', {
        shape: 'tube', thick: 0.018, surface: metal, repeat,
        path: [[0.052, 0, z - 0.058], [radius * 0.53, 0, low], [radius * 0.88, 0, low + 0.03], [radius, 0, z]],
      }),
      part(name + 'scroll', {
        shape: 'tube', thick: 0.009, surface: metal, repeat,
        path: [[0.032, 0, z + 0.084], [radius * 0.55, 0, z - 0.012], [radius, 0, z + 0.008]],
      }),
      part(name + 'cup', {
        shape: 'turned', size: [0.088, 0.088, 0.044], at: [radius, 0, z], surface: metal, repeat,
        profile: [[0.28, 0], [0.5, 0.19], [1, 0.35], [1, 0.46], [0.48, 0.5], [0.38, 0.94], [0.45, 1]],
      }),
      part(name + 'sleeve', { shape: 'cylinder', size: [0.029, 0.029, 0.105], at: [radius, 0, z + 0.044], surface: set.soft, repeat }),
      part(name + 'flame', {
        shape: 'turned', size: [0.034, 0.034, 0.067], at: [radius, 0, z + 0.149], repeat,
        profile: [[0.36, 0], [0.88, 0.12], [1, 0.32], [0.82, 0.55], [0, 1]], glow: true, surface: set.light,
      }),
      set.crystals && [
        part(name + 'pin', { shape: 'cylinder', size: [0.006, 0.006, 0.023], at: [radius * 0.53, 0, low - 0.023], surface: metal, repeat }),
        part(name + 'drop', {
          shape: 'turned', size: [0.035, 0.035, 0.074], at: [radius * 0.53, 0, low - 0.097],
          profile: [[0, 0], [1, 0.33], [0.25, 1]], surface: 'glass', repeat,
        }),
      ],
    ]
  }
  return {
    name: 'Chandelier', lift: Math.max(0, where.high - drop),
    parts: [
      part('rose', {
        shape: 'turned', size: [0.15, 0.15, 0.065], at: [0, 0, drop - 0.065], surface: metal,
        profile: [[0.26, 0], [0.26, 0.24], [0.86, 0.6], [1, 0.76], [1, 1]],
      }),
      part('rod', { shape: 'cylinder', size: [0.017, 0.017, drop - crown - 0.065], at: [0, 0, crown], surface: metal }),
      part('finial', { shape: 'sphere', size: [0.068, 0.068, 0.085], surface: metal }),
      part('stem', {
        shape: 'turned', size: [0.15, 0.15, crown - 0.075], at: [0, 0, 0.075], surface: metal,
        profile: [[0.32, 0], [0.32, 0.08], [0.82, 0.15], [1, 0.24], [0.92, 0.34], [0.5, 0.46],
          [0.42, 0.57], [0.86, 0.66], [0.84, 0.72], [0.4, 0.82], [0.54, 0.91], [0.24, 1]],
      }),
      tier(false), tiers === 2 && tier(true),
    ],
  }
}
`

export default text
