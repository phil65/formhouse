/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  count: {
    type: 'integer',
    minimum: 1,
    maximum: 6,
    default: 3,
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Of the one on top',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A few books on each other, to lie on something',
  roles: ['books'],
  tags: [],
} as const

export const options = {
  count: { type: 'integer', minimum: 1, maximum: 6, default: 3 },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of the one on top' },
} as const

const COVERS = ['#33424f', '#8c4a3c', '#7f8c77', '#ddd2ba', '#5b4a57']

export default function books(_: Where, dice: Dice, { count, accent }: OptionsOf<typeof options>) {
  let z = 0
  return {
    name: 'Books',
    parts: Array.from({ length: count }, (_, i) => {
      const [wide, high] = [dice.between(\`wide \${i}\`, 0.15, 0.2), dice.between(\`high \${i}\`, 0.018, 0.034)]
      const turn = dice.between(\`turn \${i}\`, -14, 14)
      const cover = i === count - 1 ? accent : dice.pick(\`cover \${i}\`, COVERS)
      z += high
      return [
        part(\`pages \${i + 1}\`, { shape: 'box', size: [wide - 0.01, 0.235, high - 0.002], at: [0, 0, z - high + 0.001], rotate: turn, surface: '#efe8d6', material: 'paper' }),
        part(\`below \${i + 1}\`, { shape: 'box', size: [wide, 0.245, 0.003], at: [0, 0, z - high], rotate: turn, surface: cover, material: 'paper' }),
        part(\`cover \${i + 1}\`, { shape: 'box', size: [wide, 0.245, 0.003], at: [0, 0, z - 0.003], rotate: turn, surface: cover, material: 'paper' }),
      ]
    }),
  }
}
`

export default text
