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
    anyOf: [
      {
        enum: ['any'],
      },
      {
        format: 'color',
      },
    ],
    default: 'any',
    description: 'Of the glaze; "any" gives each its own',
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
  accent: {
    type: 'string', means: 'color', anyOf: [{ enum: ['any'] }, { format: 'color' }], default: 'any',
    description: 'Of the glaze; "any" gives each its own',
  },
} as const

const GLAZES = ['#cf8a3c', '#b5654a', '#e6dcc6', '#8d9c7c', '#5f788c', '#4b4a47', '#d9b25f']
/** Outline of half the body: how far up and how wide, both as shares. */
const SHAPES = [
  [[0, 0.55], [0.42, 1], [0.84, 0.42], [1, 0.52]],
  [[0, 0.5], [0.12, 0.62], [0.62, 0.66], [0.86, 0.3], [1, 0.36]],
  [[0, 0.5], [0.1, 0.84], [0.36, 1.2], [0.62, 1], [0.8, 0.44], [1, 0.5]],
  [[0, 0.72], [0.3, 1], [0.5, 0.72], [0.62, 0.3], [0.92, 0.26], [1, 0.34]],
  [[0, 0.48], [0.5, 0.72], [0.78, 0.98], [0.92, 0.72], [1, 0.76]],
]

export default function vase(_: Where, dice: Dice, { bodyHeight: height, twigs, accent }: OptionsOf<typeof options>) {
  const wide = height * 0.55 * dice.between('girth', 0.9, 1.08)
  const glaze = accent === 'any' ? dice.pick('glaze', GLAZES) : accent
  return {
    name: 'Vase',
    parts: [
      part('vase', {
        shape: 'body', hollow: 0.004, surface: \`ceramic:\${glaze}\`,
        sections: dice.pick('shape', SHAPES).map(([up, out]): [number, number, number] => [height * up!, wide * out!, wide * out!]),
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
