/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  upright: {
    type: 'boolean',
    default: false,
    description: 'Stand the books side by side with their spines facing out',
  },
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
  about: 'A few books in a stack or standing side by side',
  roles: ['books'],
  tags: [],
} as const

export const options = {
  upright: { type: 'boolean', default: false, description: 'Stand the books side by side with their spines facing out' },
  count: { type: 'integer', minimum: 1, maximum: 6, default: 3 },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of the one on top' },
} as const

const COVERS = ['#33424f', '#8c4a3c', '#7f8c77', '#ddd2ba', '#5b4a57']

export default function books(_: Where, dice: Dice, { count, accent, upright }: OptionsOf<typeof options>) {
  let z = 0
  return {
    name: 'Books',
    parts: Array.from({ length: count }, (_, i) => {
      const [wide, high] = [dice.between(\`wide \${i}\`, 0.15, 0.2), dice.between(\`high \${i}\`, 0.018, 0.034)]
      const turn = dice.between(\`turn \${i}\`, -14, 14)
      const cover = i === count - 1 ? accent : dice.pick(\`cover \${i}\`, COVERS)
      if (upright) {
        const x = (i + 0.5 - count / 2) * 0.035
        const height = wide + 0.05
        return [
          part(\`cover \${i + 1}\`, {
            shape: 'box', size: [0.034, 0.172, height], at: [x, 0, 0], round: 0.002, surface: cover, material: 'paper',
          }),
          part(\`pages \${i + 1}\`, {
            shape: 'box', size: [0.028, 0.166, height], at: [x, 0.004, 0.001], surface: '#efe8d6', material: 'paper',
          }),
          part(\`band \${i + 1}\`, {
            shape: 'box', size: [0.03, 0.002, 0.007], at: [x, -0.086, height - 0.04], surface: '#e8d2a4', material: 'paper',
          }),
        ]
      }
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
