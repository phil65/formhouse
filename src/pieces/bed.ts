/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.8,
    maximum: 2,
    multipleOf: 0.1,
    default: 1.6,
    description: 'Of the mattress; two pillows from 1.4',
  },
  head: {
    type: 'number',
    minimum: 0.6,
    maximum: 1.4,
    multipleOf: 0.05,
    default: 0.95,
    description: 'How high its headboard is',
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Slim, turned or square feet and posts',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Of the blanket',
  },
  cover: {
    type: 'string',
    enum: ['fabric', 'knit', 'checked', 'floral', 'patchwork'],
    default: 'fabric',
    description: 'Of the blanket',
  },
  throw: {
    type: 'boolean',
    default: true,
    description: 'A second blanket over the foot',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Of that one',
  },
}

const text: string = `import type { Dice, OptionsOf, PartFields, Where } from 'formhouse/piece'

export const meta = {
  about: 'A bed with its head at the back, for one or two',
  roles: ['bed'],
  tags: [],
} as const

export const options = {
  width: { type: 'number', minimum: 0.8, maximum: 2, multipleOf: 0.1, default: 1.6, description: 'Of the mattress; two pillows from 1.4' },
  head: { type: 'number', minimum: 0.6, maximum: 1.4, multipleOf: 0.05, default: 0.95, description: 'How high its headboard is' },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Slim, turned or square feet and posts' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Of the blanket' },
  cover: { type: 'string', enum: ['fabric', 'knit', 'checked', 'floral', 'patchwork'], default: 'fabric', description: 'Of the blanket' },
  throw: { type: 'boolean', default: true, description: 'A second blanket over the foot' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of that one' },
} as const

const LONG = 2.0
const POST: Record<string, PartFields> = {
  modern: { shape: 'cylinder', size: [0.035, 0.035, 0.2], top: 1.5 },
  classic: { shape: 'turned', size: [0.08, 0.08, 0.2], profile: [[0.5, 0], [0.9, 0.3], [0.55, 0.5], [1, 0.7], [1, 1]] },
  rustic: { shape: 'box', size: [0.09, 0.09, 0.2], round: 0.01 },
}

export default function bed(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, head, era } = set
  const wood = \`wood:\${set.wood}\`
  const post = POST[era]!
  const sheet = '#f7f4ec'
  const x = width / 2 + 0.01
  // Of the two at the head as high as the headboard, with a knob.
  const isPosted = era !== 'modern'
  const sleepers = width >= 1.4 ? 2 : 1
  const pillow = Math.min(0.75, (width - 0.1) / sleepers)
  return {
    name: 'Bed',
    parts: [
      part('foot', { ...post, at: [x - 0.03, LONG / 2 - 0.02, 0], mirror: 'xy', surface: wood }),
      part('side', { shape: 'box', size: [0.03, LONG, 0.16], at: [x, 0, 0.18], round: 0.006, mirror: 'x', surface: wood }),
      part('end', { shape: 'box', size: [width + 0.05, 0.03, 0.16], at: [0, -LONG / 2, 0.18], round: 0.006, surface: wood }),
      part('slats', { shape: 'box', size: [width, LONG - 0.02, 0.02], at: [0, 0, 0.26], surface: wood }),
      part('headboard', {
        shape: 'box', size: [width + 0.05, 0.035, head - 0.18], at: [0, LONG / 2 + 0.01, 0.18], round: era === 'modern' ? 0.015 : 0.006, surface: wood,
      }),
      isPosted && [
        part('post', { shape: 'box', size: [0.07, 0.07, head - 0.1], at: [x, LONG / 2 + 0.01, 0.15], round: 0.012, mirror: 'x', surface: wood }),
        part('knob', { shape: 'sphere', size: [0.08, 0.08, 0.08], at: [x, LONG / 2 + 0.01, head + 0.035], mirror: 'x', surface: wood }),
      ],
      part('mattress', { shape: 'box', size: [width - 0.02, LONG - 0.05, 0.22], at: [0, 0, 0.28], round: 0.06, surface: sheet, rest: true }),
      Array.from({ length: sleepers }, (_, i) =>
        part(\`pillow \${i + 1}\`, {
          shape: 'cushion', size: [pillow - 0.04, 0.42, 0.14], at: [(i - (sleepers - 1) / 2) * pillow, LONG / 2 - 0.27, 0.485],
          rotate: [10, 0, dice.between(\`pillow \${i}\`, -5, 5)], surface: sheet,
        })),
      part('blanket', {
        shape: 'box', size: [width + 0.06, 1.42, 0.26], at: [0, -0.31, 0.285], round: 0.05, surface: \`\${set.cover}:\${set.soft}\`, rest: true,
      }),
      part('fold', { shape: 'box', size: [width + 0.07, 0.24, 0.24], at: [0, 0.35, 0.315], round: 0.04, surface: sheet }),
      set.throw &&
        part('throw', {
          shape: 'box', size: [width + 0.08, dice.between('throw', 0.42, 0.55), 0.2], at: [0, -0.6, 0.353], rotate: dice.between('askew', -1.5, 1.5),
          round: 0.03, surface: \`knit:\${set.accent}\`,
        }),
    ],
  }
}
`

export default text
