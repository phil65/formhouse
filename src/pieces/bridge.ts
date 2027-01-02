/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  long: {
    type: 'number',
    minimum: 6,
    maximum: 99,
    multipleOf: 0.01,
    default: 16,
  },
  wide: {
    type: 'number',
    minimum: 1.5,
    maximum: 21,
    multipleOf: 0.1,
    default: 5,
  },
  high: {
    type: 'number',
    minimum: 1.2,
    maximum: 5,
    multipleOf: 0.01,
    default: 2.5,
    description: 'Its ends above the foot of its posts',
  },
  rise: {
    type: 'number',
    minimum: 0,
    maximum: 2.5,
    multipleOf: 0.01,
    default: 0.7,
    description: 'How much higher its middle is: an arch',
  },
  stuff: {
    type: 'string',
    means: 'material',
    enum: ['wood', 'stone'],
    default: 'wood',
  },
  railing: {
    type: 'boolean',
    default: true,
    description: 'Or a wall of stone',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  stone: {
    type: 'string',
    format: 'color',
    default: '#b3a894',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A bridge for a way, from left to right: of boards on posts, or of stone with an arch below',
  roles: ['bridge'],
  tags: ['wood', 'stone'],
} as const

export const options = {
  long: { type: 'number', minimum: 6, maximum: 99, multipleOf: 0.01, default: 16 },
  wide: { type: 'number', minimum: 1.5, maximum: 21, multipleOf: 0.1, default: 5 },
  high: { type: 'number', minimum: 1.2, maximum: 5, multipleOf: 0.01, default: 2.5, description: 'Its ends above the foot of its posts' },
  rise: { type: 'number', minimum: 0, maximum: 2.5, multipleOf: 0.01, default: 0.7, description: 'How much higher its middle is: an arch' },
  stuff: { type: 'string', means: 'material', enum: ['wood', 'stone'], default: 'wood' },
  railing: { type: 'boolean', default: true, description: 'Or a wall of stone' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  stone: { type: 'string', format: 'color', default: '#b3a894' },
} as const

type V2 = [number, number]

export default function bridge(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { long, wide, high, rise, railing } = set
  const half = long / 2
  /** How high one walks, so far from its middle. */
  const top = (x: number) => high + rise * (1 - (x / half) * (x / half))
  const spots = (count: number) => Array.from({ length: count + 1 }, (_, i) => -half + (i * long) / count)
  const wood = \`wood:\${set.wood}\`

  if (set.stuff === 'stone') {
    const stone = \`stone:\${set.stone}\`
    const smoothed = \`concrete:\${set.stone}\`
    const all = spots(24)
    // One arch, or three where it is long, as wide as leaves a pier between them.
    const arches = long > 21 ? 3 : 1
    const pier = 1
    const span = (long * 0.66 - (arches - 1) * pier) / arches
    const arch = (n: number): V2[] => {
      const middle = (n - (arches - 1) / 2) * (span + pier)
      const crown = Math.min(top(Math.abs(middle) + span * 0.2) - 0.45, high * 0.35 + span / 2)
      const foot = Math.max(0.3, crown - span / 2)
      return [
        [middle - span / 2, 0.001],
        ...Array.from({ length: 13 }, (_, i): V2 => {
          const angle = Math.PI * (1 - i / 12)
          return [middle + (Math.cos(angle) * span) / 2, foot + Math.sin(angle) * (crown - foot)]
        }),
        [middle + span / 2, 0.001],
      ]
    }
    // From the left along the bottom, up and down through each arch, and back over the top.
    const under: V2[] = [[-half, 0], ...Array.from({ length: arches }, (_, n) => arch(n)).flat(), [half, 0]]
    const face = (up: number): V2[] => [...under, ...all.toReversed().map((x): V2 => [x, top(x) + up])]
    const wall = 0.36
    return {
      name: 'Stone bridge',
      parts: [
        // Two faces, and the vaults between them.
        part('face', { shape: 'outline', outline: face(-0.06), thick: 0.4, at: [0, wide / 2 - 0.25, 0], surface: stone, mirror: 'y' }),
        Array.from({ length: arches }, (_, n) => {
          const line = arch(n)
          return line.slice(1).map((b, i) => {
            const a = line[i]!
            const long = Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1]))
            const tilt = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
            const middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const
            return part(\`vault \${n + 1}-\${i + 1}\`, {
              shape: 'box', size: [long + (i && i < line.length - 2 ? 0.02 : 0), wide - 0.8, 0.02], at: [middle[0], 0, middle[1]], rotate: [0, -tilt, 0], surface: smoothed,
            })
          })
        }),
        all.slice(1).map((b, i) => {
          const a = all[i]!
          const slope = (Math.atan2(top(b) - top(a), b - a) * 180) / Math.PI
          return part(\`road \${i + 1}\`, {
            shape: 'box', size: [Math.sqrt((b - a) * (b - a) + (top(b) - top(a)) * (top(b) - top(a))) + 0.01, wide - 0.2, 0.1],
            at: [(a + b) / 2, 0, (top(a) + top(b)) / 2 - 0.1], rotate: [0, -slope, 0], surface: \`paving:\${set.stone}\`,
          })
        }),
        railing && [
          part('wall', {
            shape: 'outline', thick: wall, at: [0, wide / 2 - wall / 2, 0], surface: stone, mirror: 'y',
            outline: [...all.map((x): V2 => [x, top(x) - 0.3]), ...all.toReversed().map((x): V2 => [x, top(x) + 0.72])],
          }),
          part('cap', {
            shape: 'outline', thick: wall + 0.12, at: [0, wide / 2 - wall / 2, 0], surface: smoothed, mirror: 'y',
            outline: [...all.map((x): V2 => [x, top(x) + 0.7]), ...all.toReversed().map((x): V2 => [x, top(x) + 0.84])],
          }),
          part('end', { shape: 'box', size: [0.55, wall + 0.2, 1.3], at: [half - 0.27, wide / 2 - wall / 2, high - 0.3], surface: stone, mirror: 'xy' }),
          part('end cap', { shape: 'box', size: [0.65, wall + 0.3, 0.1], at: [half - 0.27, wide / 2 - wall / 2, high + 1], surface: smoothed, mirror: 'xy' }),
        ],
      ],
    }
  }

  const boards = Math.round(long / 0.34)
  const posts = spots(Math.max(2, Math.round(long / 3.4)))
  const side = wide / 2 - 0.12
  const curve = (up: number) => spots(12).map((x) => [x, 0, top(x) + up] as [number, number, number])
  return {
    name: 'Wooden bridge',
    parts: [
      Array.from({ length: boards }, (_, i) => {
        const x = -half + ((i + 0.5) * long) / boards
        const slope = (Math.atan2(-2 * rise * x, half * half) * 180) / Math.PI
        return part(\`board \${i + 1}\`, {
          shape: 'box', size: [long / boards - 0.02, wide, 0.07], at: [x, dice.between(\`board \${i}\`, -0.03, 0.03), top(x) - 0.07], rotate: [0, -slope, 0], surface: wood,
        })
      }),
      part('beam', { shape: 'tube', path: curve(-0.22), thick: [0.2, 0.32], at: [0, side - 0.2, 0], surface: wood, mirror: 'y' }),
      part('middle beam', { shape: 'tube', path: curve(-0.22), thick: [0.2, 0.32], surface: wood }),
      posts.map((x, i) => [
        part(\`post \${i + 1}\`, { shape: 'box', size: [0.2, 0.2, top(x) + (railing ? 1.05 : -0.08)], at: [x * 0.985, side, 0], surface: wood, mirror: 'y' }),
        i > 0 && i < posts.length - 1 && top(x) > 0.75 && part(\`tie \${i + 1}\`, { shape: 'box', size: [0.16, 2 * side, 0.2], at: [x * 0.985, 0, top(x) - 0.62], surface: wood }),
      ]),
      railing && [
        part('rail', { shape: 'tube', path: curve(1), thick: [0.13, 0.09], at: [0, side, 0], surface: wood, mirror: 'y' }),
        part('lower rail', { shape: 'tube', path: curve(0.52), thick: [0.07, 0.11], at: [0, side, 0], surface: wood, mirror: 'y' }),
      ],
    ],
  }
}
`

export default text
