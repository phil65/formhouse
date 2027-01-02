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
    description: 'Low arms, rolled arms or square arms, with matching feet',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Of its feet',
  },
  fabric: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#6f8a80',
  },
  cloth: {
    type: 'string',
    means: 'material',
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
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Low arms, rolled arms or square arms, with matching feet' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Of its feet' },
  fabric: { type: 'string', means: 'color', format: 'color', default: '#6f8a80' },
  cloth: { type: 'string', means: 'material', enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'], default: 'fabric' },
  pillows: { type: 'integer', minimum: 0, maximum: 5, default: 3 },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of some pillows' },
} as const

const FEET: Record<string, PartFields> = {
  modern: { shape: 'cylinder', size: [0.044, 0.044, 0.16], top: 1.6 },
  classic: { shape: 'turned', size: [0.06, 0.06, 0.16], profile: [[0.5, 0], [1, 0.35], [0.6, 0.6], [1, 0.85], [1, 1]] },
  rustic: { shape: 'box', size: [0.07, 0.07, 0.16], round: 0.008 },
}

export default function sofa(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, arms, pillows } = set
  const cover = \`\${set.cloth}:\${set.fabric}\`
  const inside = width - 2 * arms
  const classic = set.era === 'classic'
  const x = (width - arms) / 2
  const seats = Math.max(1, Math.round(inside / 0.68))
  const wide = inside / seats
  const cushions = Array.from({ length: seats }, (_, i) => {
    const x = -inside / 2 + (i + 0.5) * wide
    return [
      part(\`seat \${i + 1}\`, {
        shape: 'cushion', size: [wide - 0.002, 0.7, 0.19], at: [x, -0.08, 0.27], rotate: dice.between(\`seat \${i}\`, -0.8, 0.8), surface: cover, rest: true,
      }),
      part(\`back \${i + 1}\`, {
        shape: 'cushion', size: [wide - 0.01, 0.225, 0.465], at: [x, 0.193, 0.417], rotate: [-12, 0, dice.between(\`back \${i}\`, -1.5, 1.5)],
        surface: cover,
      }),
    ]
  })
  // A second row of smaller pillows leans against the first on a short sofa.
  const across = Math.min(pillows, Math.max(2, Math.floor(inside / 0.38)))
  const thrown = Array.from({ length: pillows }, (_, i) => {
    const front = i >= across
    const count = front ? pillows - across : across
    const slot = front ? i - across : i
    const place = count === 1 ? (front ? 0.5 : 0) : slot / (count - 1)
    const size = Math.min((inside - 0.06) / count, front ? 0.32 : 0.42) * dice.between(\`size \${i}\`, 0.88, 1)
    const offset = count === 3 && slot === 1 ? Math.max(0, inside - 1.4) * 0.35 : 0
    return part(\`pillow \${i + 1}\`, {
      shape: 'cushion', size: [size, 0.15, size * 0.9], at: [(place - 0.5) * (inside - size - 0.04) - offset, front ? -0.17 : -0.01, 0.441],
      rotate: [-18, dice.between(\`tilt \${i}\`, -7, 7), (0.5 - place) * 30 + dice.between(\`turn \${i}\`, -6, 6)],
      surface: i % 2 ? \`knit:\${set.accent}\` : dice.pick(\`pillow \${i}\`, [\`fabric:\${set.accent}\`, \`stripes:\${set.accent}\`, 'knit']),
    })
  })
  return {
    name: 'Sofa',
    parts: [
      part('foot', { ...FEET[set.era]!, at: [width / 2 - 0.09, 0.34, 0], mirror: 'xy', surface: \`wood:\${set.wood}\` }),
      part('base', { shape: 'box', size: [width - 0.04, 0.86, 0.14], at: [0, 0.01, 0.14], round: 0.03, surface: cover, material: 'upholstery' }),
      part('shell', { shape: 'box', size: [width - 0.04, 0.14, 0.55], at: [0, 0.35, 0.2], round: 0.03, rotate: [-5, 0, 0], surface: cover, material: 'upholstery' }),
      part('arm', {
        shape: 'box', size: [arms, 0.88, classic ? 0.49 - arms / 2 : 0.46], at: [x, 0, 0.16], mirror: 'x',
        round: set.era === 'rustic' ? 0.018 : Math.min(0.065, arms * 0.46), surface: cover, material: 'upholstery',
      }),
      classic && part('roll', {
        shape: 'cylinder', size: [arms, arms, 0.9], at: [x, 0.44, 0.65 - arms * 0.25], rotate: [90, 0, 0], mirror: 'x', surface: cover, material: 'upholstery',
      }),
      cushions,
      thrown,
    ],
  }
}
`

export default text
