/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  length: {
    type: 'number',
    minimum: 1.5,
    maximum: 1.9,
    multipleOf: 0.1,
    default: 1.7,
    description: 'Overall length along the wall',
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Straight sides, rolled lip on feet or timber skirting',
  },
  filled: {
    type: 'boolean',
    default: true,
    description: 'Water up to the overflow',
  },
  bubbles: {
    type: 'boolean',
    default: false,
    description: 'Foam and a rubber duck when the bath is full',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Timber around the bath',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Feet and mixer',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A soaking bath with a mixer at the foot, on a plinth, on feet or in a wooden surround',
  roles: ['bathtub'],
  tags: ['metal', 'wood'],
} as const

export const options = {
  length: { type: 'number', minimum: 1.5, maximum: 1.9, multipleOf: 0.1, default: 1.7, description: 'Overall length along the wall' },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Straight sides, rolled lip on feet or timber skirting' },
  filled: { type: 'boolean', default: true, description: 'Water up to the overflow' },
  bubbles: { type: 'boolean', default: false, description: 'Foam and a rubber duck when the bath is full' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Timber around the bath' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Feet and mixer' },
} as const

export default function bathtub(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { length, era } = set
  const depth = length < 1.7 ? 0.7 : 0.78
  const feet = era === 'classic'
  const skirt = era === 'rustic'
  const base = feet ? 0.14 : 0.06
  const w = length - 0.12
  const d = depth - 0.08
  const square = feet ? 0 : skirt ? 1 : 0.7
  const metal = 'metal:' + set.metal
  const x = length / 2 - 0.026
  const tap: Joint = { name: 'tap', at: [x, 0, 0.68], turn: 65 }
  return {
    as: 'bathtub',
    parts: [
      feet ? part('feet', {
        shape: 'turned', at: [w * 0.28, d * 0.24, 0], mirror: 'xy', size: [0.105, 0.105, 0.19],
        profile: [[0.9, 0], [1, 0.16], [0.56, 0.4], [0.75, 0.73], [1, 1]], surface: metal,
      }) : part('plinth', { shape: 'box', size: [w - 0.14, d - 0.12, base], surface: metal }),
      skirt && [
        part('apron', { shape: 'box', size: [length - 0.02, 0.032, 0.44], at: [0, depth / 2 - 0.026, base], mirror: 'y', surface: 'planks:' + set.wood }),
        part('ends', { shape: 'box', size: [0.05, depth - 0.084, 0.44], at: [length / 2 - 0.035, 0, base], mirror: 'x', surface: 'planks:' + set.wood }),
        part('trim', { shape: 'box', size: [length, 0.044, 0.045], at: [0, depth / 2 - 0.022, base], mirror: 'y', repeat: { count: 2, step: [0, 0, 0.395] }, surface: 'wood:' + set.wood }),
      ],
      part('bath', {
        shape: 'body', sharp: true, hollow: 0.04, square, surface: 'ceramic:#d3dfe1', rest: true,
        sections: [[base, w * (feet ? 0.81 : 0.98), d * (feet ? 0.76 : 0.98)], [base + 0.065, feet ? w * 0.9 : w, feet ? d * 0.9 : d],
          [0.38, w, d], [0.46, w, d], [0.51, length, depth], [0.54, length, depth]],
      }),
      set.filled && part('water', { shape: 'body', sharp: true, square, sections: [[0.404, w - 0.06, d - 0.06], [0.41, w - 0.06, d - 0.06]], surface: 'water:#8bc9c9' }),
      set.filled && set.bubbles && [
        Array.from({ length: 15 }, (_, i) => {
          const size = dice.between('foam ' + i, 0.08, 0.16)
          return part('foam ' + i, { shape: 'sphere', size: [size, size, size * 0.6],
            at: [w * dice.between('across ' + i, -0.31, -0.09), d * dice.between('along ' + i, -0.2, 0.2), 0.4 - size * 0.2], surface: '#fcfdfe' })
        }),
        group('duck', { at: [w * 0.14, -0.045, 0.396], rotate: -25, parts: [
          part('body', { shape: 'sphere', size: [0.1, 0.08, 0.07], surface: '#f5bc29' }),
          part('head', { shape: 'sphere', size: [0.055, 0.055, 0.055], at: [0.025, 0, 0.052], surface: '#f5bc29' }),
          part('bill', { shape: 'box', size: [0.03, 0.03, 0.012], at: [0.055, 0, 0.066], round: 0.005, surface: '#db6726' }),
          part('eyes', { shape: 'sphere', size: [0.007, 0.007, 0.007], at: [0.04, 0.021, 0.082], mirror: 'y', surface: '#222222' }),
        ] }),
      ],
      !set.filled && part('plug', { shape: 'cylinder', size: [0.06, 0.06, 0.012], at: [w * 0.32, 0, base + 0.035], surface: metal }),
      part('mixer', { shape: 'tube', path: [[x, 0, 0.51], [x, 0, 0.665], [x - 0.18, 0, 0.665], [x - 0.18, 0, 0.61]], bend: 0.035, thick: 0.034, surface: feet ? 'brass' : 'chrome' }),
      part('valve', { shape: 'cylinder', size: [0.036, 0.036, 0.09], at: [x, 0, 0.6], surface: metal }),
      part('lever', { shape: 'box', size: [0.024, 0.12, 0.016], at: [x, 0.05, 0.68], surface: metal, joint: tap }),
    ],
  }
}
`

export default text
