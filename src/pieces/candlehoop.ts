/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  candles: {
    type: 'integer',
    minimum: 5,
    maximum: 16,
    default: 10,
  },
  tiers: {
    type: 'integer',
    minimum: 1,
    maximum: 2,
    default: 2,
  },
  diameter: {
    type: 'number',
    minimum: 0.7,
    maximum: 1.9,
    default: 1.2,
  },
  drop: {
    type: 'number',
    minimum: 0.85,
    maximum: 1.8,
    default: 1.1,
    axis: 'height',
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
    description: 'Wax',
  },
  light: {
    type: 'string',
    format: 'color',
    default: '#ffe2ad',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'One or two hoops of candles hung from a common stem on three stays apiece',
  roles: ['pendant'],
  tags: ['medieval', 'rustic', 'metal', 'festive'],
} as const

export const options = {
  candles: { type: 'integer', minimum: 5, maximum: 16, default: 10 },
  tiers: { type: 'integer', minimum: 1, maximum: 2, default: 2 },
  diameter: { type: 'number', minimum: 0.7, maximum: 1.9, default: 1.2 },
  drop: { type: 'number', minimum: 0.85, maximum: 1.8, default: 1.1, axis: 'height' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', means: 'color' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Wax' },
  light: { type: 'string', format: 'color', default: '#ffe2ad' },
} as const

export default function candlehoop(where: Where, _: Dice, set: OptionsOf<typeof options>) {
  const { candles, diameter, drop, tiers } = set
  const metal = 'metal:' + set.metal
  const hoop = (upper: boolean) => {
    const name = upper ? 'upper ' : 'lower '
    const r = (diameter / 2 - 0.042) * (upper ? 0.58 : 1)
    const z = upper ? 0.32 : 0
    const hub = z + 0.3
    const repeat = { count: upper ? Math.round(candles * 0.6) : candles, around: 'z' } as const
    return [
      part(name + 'band', {
        shape: 'ring', size: [2 * r + 0.028, 2 * r + 0.028, 0.046], thick: 0.028, at: [0, 0, z], surface: metal,
      }),
      part(name + 'bead', {
        shape: 'ring', size: [2 * r + 0.036, 2 * r + 0.036, 0.009], at: [0, 0, z + 0.006], surface: metal,
      }),
      part(name + 'stay', {
        shape: 'tube', path: [[r - 0.01, 0, z + 0.014], [r - 0.052, 0, z + 0.035], [0.018, 0, hub]], bend: 0.016, thick: 0.012,
        repeat: { count: 3, around: 'z' }, surface: metal,
      }),
      part(name + 'boss', { shape: 'sphere', size: [0.079, 0.079, 0.079], at: [0, 0, hub - 0.04], surface: metal }),
      part(name + 'rivet', {
        shape: 'sphere', size: [0.017, 0.017, 0.017], at: [r + 0.014, 0, z + 0.021], surface: metal, repeat,
      }),
      part(name + 'pan', {
        shape: 'turned', size: [0.084, 0.084, 0.032], at: [r, 0, z + 0.046], repeat, surface: metal,
        profile: [[0.32, 0], [0.52, 0.31], [1, 0.48], [1, 0.62], [0.68, 0.65], [0.63, 1]],
      }),
      part(name + 'wax', {
        shape: 'turned', size: [0.044, 0.044, 0.131], at: [r, 0, z + 0.078], repeat, surface: set.soft,
        profile: [[1, 0], [1, 0.95], [0.92, 0.99], [0.6, 1]],
      }),
      part(name + 'wick', { shape: 'cylinder', size: [0.005, 0.005, 0.014], at: [r, 0, z + 0.209], surface: '#493b32', repeat }),
      part(name + 'flame', {
        shape: 'body', at: [r, 0, z + 0.217], surface: set.light, glow: true, repeat,
        sections: [[0, 0.012, 0.012], [0.021, 0.034, 0.034], [0.052, 0.016, 0.016, 0.004, 0], [0.074, 0.002, 0.002, 0.012, 0]],
      }),
    ]
  }
  return {
    name: 'Candle hoop', lift: Math.max(0, where.high - drop),
    parts: [
      part('rose', { shape: 'cylinder', size: [0.115, 0.115, 0.051], top: 1.35, at: [0, 0, drop - 0.051], surface: metal }),
      part('stem', { shape: 'cylinder', size: [0.022, 0.022, drop - 0.351], at: [0, 0, 0.3], surface: metal }),
      hoop(false), tiers === 2 && hoop(true),
    ],
  }
}
`

export default text
