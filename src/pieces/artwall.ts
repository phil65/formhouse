/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1.4,
    maximum: 2.6,
    default: 2,
    description: 'Length of partition',
  },
  paint: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#efece4',
    description: 'Wall colour',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Picture frames',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A freestanding gallery wall with a print on either side',
  roles: ['screen', 'picture'],
  tags: ['plain', 'contemporary'],
} as const

export const options = {
  width: { type: 'number', minimum: 1.4, maximum: 2.6, default: 2, description: 'Length of partition' },
  paint: { type: 'string', means: 'color', format: 'color', default: '#efece4', description: 'Wall colour' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Picture frames' },
} as const

export default function artwall(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const width = set.width * 0.68
  return {
    name: 'Gallery wall',
    parts: [
      part('feet', { shape: 'box', size: [0.12,0.57,0.026], at: [set.width*0.38,0,0], mirror: 'x', surface: '#484442' }),
      part('panel', { shape: 'box', size: [set.width,0.14,2.24], at: [0,0,0.026], surface: set.paint }),
      [-1,1].map(side => put('print' + side, {
        from: 'picture', options: { width, wood: set.wood, night: side === 1 },
        at: [0,side*0.09,1.52-width*0.36], turn: side === 1 ? 180 : 0,
      })),
    ],
  }
}
`

export default text
