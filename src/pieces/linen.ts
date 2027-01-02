/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  count: {
    type: 'integer',
    minimum: 2,
    maximum: 6,
    default: 4,
    description: 'Number of towels',
  },
  soft: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#e6dac4',
    description: 'Light towels',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Coloured towels',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A stack of folded towels with contrasting woven bands',
  roles: ['laundry'],
  tags: ['cloth', 'plain'],
} as const

export const options = {
  count: { type: 'integer', minimum: 2, maximum: 6, default: 4, description: 'Number of towels' },
  soft: { type: 'string', means: 'color', format: 'color', default: '#e6dac4', description: 'Light towels' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Coloured towels' },
} as const

export default function linen(_: Where, dice: Dice, set: OptionsOf<typeof options>) {

  return {
    name: 'Folded linen',
    parts: Array.from({ length: set.count }, (_,i) => {
      const x = dice.between('fold ' + i,-0.016,0.016)
      const z = i*0.065
      return [
        part('towel ' + i, { shape: 'box', size: [0.44,0.33,0.065], at: [x,0,z],
          round: 0.022, surface: 'fabric:' + (i%2 ? set.soft : set.accent), rest: true }),
        part('selvedge ' + i, { shape: 'box', size: [0.028,0.331,0.066], at: [x+0.15,0,z],
          round: 0.01, surface: 'fabric:' + (i%2 ? set.accent : set.soft) }),
      ]
    }),
  }
}
`

export default text
