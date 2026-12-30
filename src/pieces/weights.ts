/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  pairs: {
    type: 'integer',
    minimum: 2,
    maximum: 5,
    default: 4,
    description: 'Pairs of increasing weight',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Frame and shelves',
  },
  mirror: {
    type: 'boolean',
    default: true,
    description: 'A mirror behind the rack',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Two tiers of dumbbells with a full height mirror behind them',
  roles: ['weights'],
  tags: ['metal', 'contemporary'],
} as const

export const options = {
  pairs: { type: 'integer', minimum: 2, maximum: 5, default: 4, description: 'Pairs of increasing weight' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Frame and shelves' },
  mirror: { type: 'boolean', default: true, description: 'A mirror behind the rack' },
} as const

export default function weights(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const w = 0.35 * set.pairs + 0.13
  const surface = 'metal:' + set.metal
  return {
    name: 'Weight rack',
    parts: [
      part('feet', { shape: 'box', size: [0.06,0.56,0.045], at: [w/2-0.045,0,0], mirror: 'x', surface }),
      part('posts', { shape: 'box', size: [0.05,0.13,0.68], at: [w/2-0.045,0,0.04], mirror: 'x', surface }),
      set.mirror && [
        part('frame', { shape: 'box', size: [w,0.035,2.1], at: [0,0.26,0], surface }),
        part('mirror', { shape: 'box', size: [w-0.05,0.01,2.04], at: [0,0.24,0.03], surface: 'mirror' }),
      ],
      [0.3,0.74].map((z, j) => {
        const y = j ? 0.06 : -0.1
        return [
          part('tier ' + j, { shape: 'box', size: [w,0.28,0.04], at: [0,y,z-0.04], surface, rest: true }),
          Array.from({ length: set.pairs }, (_, i) => {
            const id = j + '-' + i
            const x = (i - (set.pairs - 1) / 2) * 0.35
            const r = 0.055 + i * 0.011
            return [
              part('handle ' + id, { shape: 'tube', path: [[x-0.13,y,z+r],[x+0.13,y,z+r]], thick: 0.033, surface: 'chrome' }),
              [-1,1].map(side => part('plate ' + id + '-' + side, {
                shape: 'box', size: [0.074,2*r,2*r], at: [x+side*0.11,y,z], bevel: 0.022, surface: '#232635',
              })),
            ]
          }),
        ]
      }),
    ],
  }
}
`

export default text
