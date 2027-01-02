/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.8,
    maximum: 2.14,
    multipleOf: 0.02,
    default: 1.74,
    description: 'Including the bedding. Two pillows from 1.54',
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
    means: 'color',
    format: 'color',
    default: '#e6dac4',
    description: 'Of the blanket',
  },
  cover: {
    type: 'string',
    means: 'material',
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
  width: { type: 'number', minimum: 0.8, maximum: 2.14, multipleOf: 0.02, default: 1.74, description: 'Including the bedding. Two pillows from 1.54' },
  head: { type: 'number', minimum: 0.6, maximum: 1.4, multipleOf: 0.05, default: 0.95, description: 'How high its headboard is' },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Slim, turned or square feet and posts' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  soft: { type: 'string', means: 'color', format: 'color', default: '#e6dac4', description: 'Of the blanket' },
  cover: { type: 'string', means: 'material', enum: ['fabric', 'knit', 'checked', 'floral', 'patchwork'], default: 'fabric', description: 'Of the blanket' },
  throw: { type: 'boolean', default: true, description: 'A second blanket over the foot' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of that one' },
} as const

const LONG = 2.0
const POST: Record<string, PartFields> = {
  modern: { shape: 'cylinder', size: [0.052, 0.052, 0.2], top: 1.5 },
  classic: { shape: 'turned', size: [0.08, 0.08, 0.2], profile: [[0.5, 0], [0.9, 0.3], [0.55, 0.5], [1, 0.7], [1, 1]] },
  rustic: { shape: 'box', size: [0.09, 0.09, 0.2], round: 0.01 },
}

export default function bed(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { head, era } = set
  // The fold hangs 51 mm over each side, plus half its thickness.
  const width = set.width - 0.14
  const wood = \`wood:\${set.wood}\`
  const post = POST[era]!
  const sheet = '#f7f4ec'
  const x = width / 2 + 0.01
  // Two edges of the same cloth, falling a little further at the foot.
  const drape = (y: number, z: number, drop: number, over = 0): [number, number, number][] => {
    const w = width / 2 + over
    const half: [number, number, number][] = [[w + 0.014, y, z - drop], [w + 0.002, y, z - 0.04], [w - 0.085, y, z]]
    return [...half, [0, y, z + 0.009], ...half.toReversed().map(([x, y, z]): [number, number, number] => [-x, y, z])]
  }
  const isPosted = era !== 'modern'
  const sleepers = set.width >= 1.54 ? 2 : 1
  const pillow = Math.min(0.75, (width - 0.1) / sleepers)
  return {
    name: 'Bed',
    parts: [
      part('foot', { ...post, at: [x - 0.03, LONG / 2 - 0.02, 0], mirror: 'xy', surface: wood }),
      part('side', { shape: 'box', size: [0.03, LONG, 0.16], at: [x, 0, 0.18], mirror: 'x', surface: wood }),
      part('end', { shape: 'box', size: [width + 0.05, 0.03, 0.16], at: [0, -LONG / 2, 0.18], surface: wood }),
      part('slats', { shape: 'box', size: [width, LONG - 0.02, 0.02], at: [0, 0, 0.26], surface: wood }),
      part('headboard', {
        shape: 'outline', thick: 0.045, at: [0, LONG / 2 + 0.01, 0.18], surface: wood,
        outline: [[-x, 0], [x, 0], [x, head - 0.28], [x - 0.09, head - 0.18], [0.09 - x, head - 0.18], [-x, head - 0.28]], round: 0.018,
      }),
      isPosted && [
        part('post', { shape: 'box', size: [0.07, 0.07, head - 0.1], at: [x, LONG / 2 + 0.01, 0.15], round: 0.012, mirror: 'x', surface: wood }),
        part('knob', { shape: 'sphere', size: [0.08, 0.08, 0.08], at: [x, LONG / 2 + 0.01, head + 0.035], mirror: 'x', surface: wood }),
      ],
      part('mattress', { shape: 'box', size: [width - 0.02, LONG - 0.02, 0.22], at: [0, 0, 0.28], round: 0.06, surface: sheet, material: 'foam', rest: true }),
      Array.from({ length: sleepers }, (_, i) =>
        part(\`pillow \${i + 1}\`, {
          shape: 'cushion', size: [pillow - 0.04, 0.46, 0.17], at: [(i - (sleepers - 1) / 2) * pillow, LONG / 2 - 0.258, 0.459],
          rotate: [13, 0, dice.between(\`pillow \${i}\`, -5, 5)], surface: sheet, material: 'foam',
        })),
      part('blanket', {
        shape: 'sheet', thick: 0.052, lines: [drape(-0.983, 0.514, 0.22), drape(0.44, 0.514, 0.16)], surface: \`\${set.cover}:\${set.soft}\`, rest: true,
      }),
      part('fold', {
        shape: 'sheet', thick: 0.038, lines: [drape(0.22, 0.55, 0.13, 0.037), drape(0.45, 0.55, 0.12, 0.037)], surface: sheet,
      }),
      set.throw && part('throw', {
        shape: 'sheet', thick: 0.03, lines: [drape(-0.88, 0.548, 0.27, 0.038), drape(dice.between('throw', -0.48, -0.35), 0.548, 0.25, 0.038)],
        surface: \`knit:\${set.accent}\`,
      }),
    ],
  }
}
`

export default text
