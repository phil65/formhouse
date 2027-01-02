/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  long: {
    type: 'number',
    minimum: 3,
    maximum: 34,
    multipleOf: 0.01,
    default: 14,
  },
  wide: {
    type: 'number',
    minimum: 1,
    maximum: 4,
    multipleOf: 0.1,
    default: 2.2,
  },
  high: {
    type: 'number',
    minimum: 1.2,
    maximum: 4,
    multipleOf: 0.01,
    default: 2,
    description: 'Where one walks above the foot of its posts',
  },
  posts: {
    type: 'number',
    minimum: 1.5,
    maximum: 5,
    multipleOf: 0.1,
    default: 2.8,
    description: 'From one to the next',
  },
  ladder: {
    type: 'boolean',
    default: true,
    description: 'Down to the water at its end',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A jetty of boards on posts, from the shore on the left out into the water on the right',
  roles: ['jetty'],
  tags: ['coast', 'harbour', 'wood'],
} as const

export const options = {
  long: { type: 'number', minimum: 3, maximum: 34, multipleOf: 0.01, default: 14 },
  wide: { type: 'number', minimum: 1, maximum: 4, multipleOf: 0.1, default: 2.2 },
  high: { type: 'number', minimum: 1.2, maximum: 4, multipleOf: 0.01, default: 2, description: 'Where one walks above the foot of its posts' },
  posts: { type: 'number', minimum: 1.5, maximum: 5, multipleOf: 0.1, default: 2.8, description: 'From one to the next' },
  ladder: { type: 'boolean', default: true, description: 'Down to the water at its end' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
} as const

export default function jetty(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { long, wide, high } = set
  const wood = \`wood:\${set.wood}\`
  const half = long / 2
  const boards = Math.round(long / 0.2)
  const rows = Math.max(1, Math.round((long - 0.6) / set.posts))
  const side = wide / 2 - 0.02
  return {
    name: 'Jetty',
    parts: [
      Array.from({ length: boards }, (_, i) =>
        part(\`board \${i + 1}\`, {
          shape: 'box', size: [long / boards - 0.02, wide + dice.between(\`long \${i}\`, -0.08, 0.04), 0.05],
          at: [-half + ((i + 0.5) * long) / boards, dice.between(\`board \${i}\`, -0.03, 0.03), high - 0.05], surface: wood, rest: true,
        })),
      part('beam', { shape: 'box', size: [long - 0.1, 0.14, 0.2], at: [0, wide / 2 - 0.3, high - 0.25], surface: wood, mirror: 'y' }),
      Array.from({ length: rows + 1 }, (_, i) => {
        const x = -half + 0.3 + (i * (long - 0.6)) / rows
        // Every second pair stands up for a rope.
        const up = i % 2 || i === rows ? 0.55 : -0.06
        return [
          part(\`post \${i + 1}\`, { shape: 'cylinder', size: [0.2, 0.2, high + up], at: [x, side, 0], surface: wood, mirror: 'y' }),
          part(\`tie \${i + 1}\`, { shape: 'box', size: [0.12, 2 * side, 0.16], at: [x, 0, high - 0.42], surface: wood }),
        ]
      }),
      set.ladder && [
        part('ladder', { shape: 'box', size: [0.06, 0.06, 1.7], at: [half - 1.1, -wide / 2 + 0.02, high - 1.1], surface: wood }),
        part('ladder 2', { shape: 'box', size: [0.06, 0.06, 1.7], at: [half - 1.55, -wide / 2 + 0.02, high - 1.1], surface: wood }),
        [0, 1, 2, 3].map((i) =>
          part(\`rung \${i + 1}\`, { shape: 'box', size: [0.45, 0.045, 0.045], at: [half - 1.325, -wide / 2 + 0.02, high - 0.95 + i * 0.28], surface: wood })),
      ],
    ],
  }
}
`

export default text
