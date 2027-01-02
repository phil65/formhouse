/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  bays: {
    type: 'integer',
    minimum: 1,
    maximum: 6,
    default: 2,
  },
  span: {
    type: 'number',
    minimum: 2,
    maximum: 12,
    default: 3,
    description: 'Metres between supports',
  },
  sag: {
    type: 'number',
    minimum: 0.08,
    maximum: 0.9,
    default: 0.32,
  },
  lights: {
    type: 'integer',
    minimum: 3,
    maximum: 15,
    default: 7,
    description: 'Bulbs in each bay',
  },
  posts: {
    type: 'boolean',
    default: false,
  },
  stars: {
    type: 'boolean',
    default: false,
  },
  multi: {
    type: 'boolean',
    default: false,
    description: 'Alternate the light color with rose, ice blue and mint',
  },
  light: {
    type: 'string',
    format: 'color',
    default: '#ffe2ad',
    means: 'color',
  },
}

const text: string = `import type { Dice, OptionsOf, P2, P3, Where } from 'formhouse/piece'

export const meta = {
  about: 'A string of lights in hanging bays, with optional stars and posts',
  roles: ['lamp'],
  tags: ['festive', 'garden', 'playful'],
} as const

export const options = {
  bays: { type: 'integer', minimum: 1, maximum: 6, default: 2 },
  span: { type: 'number', minimum: 2, maximum: 12, default: 3, description: 'Metres between supports' },
  sag: { type: 'number', minimum: 0.08, maximum: 0.9, default: 0.32 },
  lights: { type: 'integer', minimum: 3, maximum: 15, default: 7, description: 'Bulbs in each bay' },
  posts: { type: 'boolean', default: false },
  stars: { type: 'boolean', default: false },
  multi: { type: 'boolean', default: false, description: 'Alternate the light color with rose, ice blue and mint' },
  light: { type: 'string', format: 'color', default: '#ffe2ad', means: 'color' },
} as const

export default function garland(where: Where, _: Dice, set: OptionsOf<typeof options>) {
  const { span, bays, lights, sag, posts } = set
  const high = posts ? 2.9 : sag + 0.14
  const first = -span * bays / 2
  const cord = '#353237'
  const repeat = bays === 1 ? undefined : { count: bays, step: [span, 0, 0] as P3 }
  const supports = { count: bays + 1, step: [span, 0, 0] as P3 }
  const palette = [set.light, '#ff95a8', '#95d5ff', '#97ecbc']
  const point = (t: number): P3 => [first + t * span, 0, high - 4 * sag * t * (1 - t)]
  const path = Array.from({ length: 2 * lights + 3 }, (_, i) => point(i / (2 * lights + 2)))
  const star = Array.from({ length: 10 }, (_, i): P2 => {
    const r = i % 2 ? 0.053 : 0.12
    return [r * Math.sin(i * Math.PI / 5), r * Math.cos(i * Math.PI / 5)]
  })
  return {
    name: 'String of lights', lift: posts ? 0 : Math.max(0, where.high - high - (set.stars ? 0.12 : 0.023)),
    parts: [
      posts && [
        part('post', { shape: 'cylinder', size: [0.068, 0.068, high - 0.025], surface: 'metal:#454549', at: [first, 0, 0], repeat: supports }),
        part('foot', { shape: 'cylinder', size: [0.16, 0.16, 0.1], top: 0.6, surface: cord, at: [first, 0, 0], repeat: supports }),
      ],
      part('eye', { shape: 'cylinder', size: [0.076, 0.076, 0.048], surface: cord, at: [first, 0, high - 0.025], repeat: supports }),
      set.stars && part('star', {
        shape: 'outline', outline: star, thick: 0.02, bevel: 0.004, at: [first, -0.046, high],
        repeat: supports, surface: set.light, glow: true,
      }),
      part('cord', { shape: 'tube', path, thick: 0.012, surface: cord, repeat }),
      Array.from({ length: lights }, (_, i) => {
        const [x, y, z] = path[2 * i + 2]!
        return [
          part('socket ' + i, {
            shape: 'turned', size: [0.047, 0.047, 0.052], at: [x, y, z - 0.048], repeat, surface: cord,
            profile: [[1, 0], [1, 0.18], [0.8, 0.25], [0.8, 0.67], [0.44, 0.8], [0.44, 1]],
          }),
          part('bulb ' + i, {
            shape: 'sphere', size: [0.092, 0.092, 0.099], at: [x, y, z - 0.14], repeat,
            glow: true, surface: set.multi ? palette[i % 4]! : set.light,
          }),
        ]
      }),
    ],
  }
}
`

export default text
