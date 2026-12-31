/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 2.4,
    maximum: 5,
    multipleOf: 0.1,
    default: 3.6,
  },
  depth: {
    type: 'number',
    minimum: 1,
    maximum: 1.8,
    multipleOf: 0.1,
    default: 1.3,
  },
  shelter: {
    type: 'boolean',
    default: true,
    description: 'A glass shelter with roof; false leaves only the stop post and sign',
  },
  mode: {
    type: 'string',
    enum: ['bus', 'tram', 'rail'],
    default: 'bus',
    description: 'What stops here, shown on the sign',
  },
  poster: {
    type: 'boolean',
    default: true,
    description: 'A picture at one end instead of glass',
  },
  seat: {
    type: 'boolean',
    default: true,
    description: 'A bench for those who wait',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'The sign and the poster',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A bus stop: a shelter of glass that is open to the front, with a bench in it and a sign',
  roles: ['busstop', 'bench'],
  tags: ['city', 'suburb', 'contemporary', 'glass'],
} as const

export const options = {
  width: { type: 'number', minimum: 2.4, maximum: 5, multipleOf: 0.1, default: 3.6 },
  depth: { type: 'number', minimum: 1, maximum: 1.8, multipleOf: 0.1, default: 1.3 },
  shelter: {
    type: 'boolean',
    default: true,
    description: 'A glass shelter with roof; false leaves only the stop post and sign',
  },
  mode: {
    type: 'string',
    enum: ['bus', 'tram', 'rail'],
    default: 'bus',
    description: 'What stops here, shown on the sign',
  },
  poster: { type: 'boolean', default: true, description: 'A picture at one end instead of glass' },
  seat: { type: 'boolean', default: true, description: 'A bench for those who wait' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'The sign and the poster' },
} as const

const HIGH = 2.45

export default function busstop(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, depth, metal, accent } = set
  const label = set.mode.toUpperCase()
  if (!set.shelter) {
    return {
      name: 'Bus stop',
      parts: [
        part('pole', { shape: 'box', size: [0.06, 0.06, 2.9], at: [0, 0, 0], surface: metal }),
        part('sign', { shape: 'box', size: [0.44, 0.03, 0.5], at: [0, -0.02, 2.75], surface: accent }),
        part('word', { shape: 'text', text: label, size: [0.34, 0.012, 0.16], at: [0, -0.042, 2.92], surface: '#fbf7ec' }),
      ],
    }
  }
  const [x, back] = [width / 2 - 0.04, depth / 2 - 0.06]
  const count = Math.round(width / 1.2)
  const long = (2 * x) / count
  return {
    name: 'Bus stop',
    parts: [
      part('post', { shape: 'box', size: [0.08, 0.08, HIGH], at: [x, back, 0], surface: metal, mirror: 'x' }),
      part('front post', { shape: 'box', size: [0.08, 0.08, HIGH], at: [x, -back * 0.35, 0], surface: metal, mirror: 'x' }),
      part('roof', { shape: 'box', size: [width + 0.1, depth + 0.1, 0.1], at: [0, 0, HIGH], surface: metal }),
      part('edge', { shape: 'box', size: [width + 0.12, 0.05, 0.2], at: [0, -depth / 2 - 0.06, HIGH - 0.06], surface: accent }),
      Array.from({ length: count }, (_, i) => [
        part(\`glass \${i + 1}\`, { shape: 'box', size: [long - 0.05, 0.02, 1.85], at: [-x + (i + 0.5) * long, back, 0.35], surface: 'glass' }),
        i > 0 && part(\`bar \${i}\`, { shape: 'box', size: [0.05, 0.05, HIGH], at: [-x + i * long, back, 0], surface: metal }),
      ]),
      part('rail', { shape: 'box', size: [2 * x, 0.05, 0.05], at: [0, back, 0.3], surface: metal }),
      part('upper rail', { shape: 'box', size: [2 * x, 0.05, 0.05], at: [0, back, 2.2], surface: metal }),
      part('end glass', { shape: 'box', size: [0.02, back * 1.35 - 0.08, 1.85], at: [x, back * 0.325, 0.35], surface: 'glass' }),
      set.poster
        ? [
            part('frame', { shape: 'box', size: [0.1, back * 1.35 - 0.08, 1.95], at: [-x, back * 0.325, 0.3], surface: metal }),
            part('poster', { shape: 'box', size: [0.112, back * 1.35 - 0.2, 1.75], at: [-x, back * 0.325, 0.4], surface: '#efe8d8' }),
            part('picture', { shape: 'box', size: [0.12, back * 1.35 - 0.32, 0.95], at: [-x, back * 0.325, 1], surface: accent }),
          ]
        : part('other glass', { shape: 'box', size: [0.02, back * 1.35 - 0.08, 1.85], at: [-x, back * 0.325, 0.35], surface: 'glass' }),
      set.seat && [
        [0, 1, 2].map((i) => part(\`board \${i + 1}\`, { shape: 'box', size: [width - 0.9, 0.1, 0.035], at: [0.12, back - 0.2 - i * 0.12, 0.44], surface: \`wood:\${set.wood}\`, rest: true })),
        [-1, 1].map((side) => part(side < 0 ? 'left leg' : 'right leg', { shape: 'box', size: [0.05, 0.32, 0.44], at: [0.12 + side * (width / 2 - 0.75), back - 0.32, 0], surface: metal })),
      ],
      part('pole', { shape: 'box', size: [0.05, 0.05, 2.9], at: [x - 0.1, -depth / 2 + 0.04, 0], surface: metal }),
      part('sign', { shape: 'box', size: [0.44, 0.03, 0.5], at: [x - 0.1, -depth / 2 - 0.0, 2.75], surface: accent }),
      part('word', { shape: 'text', text: label, size: [0.34, 0.012, 0.16], at: [x - 0.1, -depth / 2 - 0.022, 2.92], surface: '#fbf7ec' }),
    ],
  }
}
`

export default text
