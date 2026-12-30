/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1.3,
    maximum: 3,
    multipleOf: 0.1,
    default: 2.1,
    description: 'With its arms',
  },
  arms: {
    type: 'number',
    minimum: 0.08,
    maximum: 0.26,
    multipleOf: 0.02,
    default: 0.14,
    description: 'How wide each of them is',
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Slim, turned or square feet',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Of its feet',
  },
  fabric: {
    type: 'string',
    format: 'color',
    default: '#6f8a80',
  },
  cloth: {
    type: 'string',
    enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'],
    default: 'fabric',
  },
  pillows: {
    type: 'integer',
    minimum: 0,
    maximum: 5,
    default: 3,
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Of some pillows',
  },
}

const text: string = `import type { Dice, OptionsOf, PartFields, Where } from 'formhouse/piece'

export const meta = {
  about: 'A sofa with loose cushions; how many seats it has follows from its width',
  roles: ['sofa'],
  tags: [],
} as const

export const options = {
  width: { type: 'number', minimum: 1.3, maximum: 3, multipleOf: 0.1, default: 2.1, description: 'With its arms' },
  arms: { type: 'number', minimum: 0.08, maximum: 0.26, multipleOf: 0.02, default: 0.14, description: 'How wide each of them is' },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Slim, turned or square feet' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Of its feet' },
  fabric: { type: 'string', format: 'color', default: '#6f8a80' },
  cloth: { type: 'string', enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'], default: 'fabric' },
  pillows: { type: 'integer', minimum: 0, maximum: 5, default: 3 },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of some pillows' },
} as const

const FEET: Record<string, PartFields> = {
  modern: { shape: 'cylinder', size: [0.03, 0.03, 0.16], top: 1.6 },
  classic: { shape: 'turned', size: [0.06, 0.06, 0.16], profile: [[0.5, 0], [1, 0.35], [0.6, 0.6], [1, 0.85], [1, 1]] },
  rustic: { shape: 'box', size: [0.07, 0.07, 0.16], round: 0.008 },
}

export default function sofa(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, arms, pillows } = set
  const cover = \`\${set.cloth}:\${set.fabric}\`
  const inside = width - 2 * arms
  const seats = Math.max(2, Math.round(inside / 0.7))
  const wide = inside / seats
  const cushions = Array.from({ length: seats }, (_, i) => {
    const x = -inside / 2 + (i + 0.5) * wide
    return [
      part(\`seat \${i + 1}\`, {
        shape: 'cushion', size: [wide - 0.006, 0.68, 0.18], at: [x, -0.08, 0.27], rotate: dice.between(\`seat \${i}\`, -0.8, 0.8), surface: cover, rest: true,
      }),
      part(\`back \${i + 1}\`, {
        shape: 'cushion', size: [wide - 0.01, 0.2, 0.42], at: [x, 0.2, 0.41], rotate: [-12, 0, dice.between(\`back \${i}\`, -1.5, 1.5)],
        surface: cover,
      }),
    ]
  })
  // From both ends towards the middle, so one more moves no other.
  const thrown = Array.from({ length: pillows }, (_, i) => {
    const place = [0, 1, 0.24, 0.76, 0.5][i]!
    const size = dice.between(\`size \${i}\`, 0.36, 0.44)
    return part(\`pillow \${i + 1}\`, {
      shape: 'cushion', size: [size, 0.14, size], at: [(place - 0.5) * (inside - size - 0.02), i < 2 ? 0.04 : -0.01, 0.43],
      rotate: [-20, dice.between(\`tilt \${i}\`, -10, 10), dice.between(\`turn \${i}\`, -14, 14) + (place < 0.5 ? 10 : place > 0.5 ? -10 : 0)],
      surface: i % 2 ? \`knit:\${set.accent}\` : dice.pick(\`pillow \${i}\`, [\`fabric:\${set.accent}\`, \`stripes:\${set.accent}\`, 'knit']),
    })
  })
  return {
    name: 'Sofa',
    parts: [
      part('foot', { ...FEET[set.era]!, at: [width / 2 - 0.09, 0.34, 0], mirror: 'xy', surface: \`wood:\${set.wood}\` }),
      part('base', { shape: 'box', size: [width - 0.04, 0.86, 0.14], at: [0, 0.01, 0.14], round: 0.03, surface: cover }),
      part('shell', { shape: 'box', size: [width - 0.04, 0.14, 0.5], at: [0, 0.35, 0.2], round: 0.055, rotate: [-5, 0, 0], surface: cover }),
      part('arm', {
        shape: 'box', size: [arms, 0.88, 0.44], at: [width / 2 - arms / 2, 0, 0.17], round: Math.min(0.06, arms * 0.4), mirror: 'x',
        surface: cover,
      }),
      cushions,
      thrown,
    ],
  }
}
`

export default text
