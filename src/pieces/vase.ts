/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  bodyHeight: {
    type: 'number',
    minimum: 0.1,
    maximum: 0.4,
    multipleOf: 0.01,
    default: 0.2,
    description: 'Without what is in it',
  },
  twigs: {
    type: 'integer',
    minimum: 0,
    maximum: 7,
    default: 0,
    description: 'With small flowers',
  },
  accent: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#cf8a3c',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A small vase, to stand on something',
  roles: ['vase'],
  tags: [],
} as const

export const options = {
  bodyHeight: { type: 'number', minimum: 0.1, maximum: 0.4, multipleOf: 0.01, default: 0.2, description: 'Without what is in it' },
  twigs: { type: 'integer', minimum: 0, maximum: 7, default: 0, description: 'With small flowers' },
  accent: { type: 'string', means: 'color', format: 'color', default: '#cf8a3c' },
} as const

export default function vase(_: Where, dice: Dice, { bodyHeight: height, twigs, accent }: OptionsOf<typeof options>) {
  const wide = height * 0.55
  const belly = dice.between('belly', 0.3, 0.55)
  return {
    name: 'Vase',
    parts: [
      part('vase', {
        shape: 'body', hollow: 0.004, surface: \`ceramic:\${accent}\`,
        sections: [[0, wide * 0.55, wide * 0.55], [height * belly, wide, wide], [height * 0.84, wide * 0.42, wide * 0.42], [height, wide * 0.52, wide * 0.52]],
      }),
      Array.from({ length: twigs }, (_, i) => {
        const turn = ((i * 137.5 + dice.between(\`turn \${i}\`, -25, 25)) * Math.PI) / 180
        const out = height * dice.between(\`out \${i}\`, 0.25, 0.6)
        const [x, y, z] = [Math.cos(turn) * out, Math.sin(turn) * out, height * dice.between(\`up \${i}\`, 1.7, 2.3)]
        return [
          part(\`twig \${i + 1}\`, { shape: 'tube', path: [[0, 0, height * 0.5], [x * 0.3, y * 0.3, height * 1.3], [x, y, z]], thick: 0.004, surface: '#5f6f3f' }),
          part(\`flower \${i + 1}\`, {
            shape: 'sphere', size: [0.035, 0.035, 0.03], at: [x, y, z - 0.01], surface: dice.pick(\`flower \${i}\`, ['#f3ead6', '#e8b9a8', '#e6c35c']),
          }),
        ]
      }),
    ],
  }
}
`

export default text
