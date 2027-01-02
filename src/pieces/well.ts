/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1.94,
    maximum: 2.94,
    multipleOf: 0.02,
    default: 2.44,
  },
  covered: {
    type: 'boolean',
    default: true,
    description: 'With a roof, a winch and a bucket',
  },
  stone: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b3a894',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  roof: {
    type: 'string',
    format: 'color',
    default: '#8f4a38',
  },
  snow: {
    type: 'boolean',
    default: false,
    description: 'It lies on the roof and the ring',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A well: a ring of stones, with a bucket on a winch under a small roof',
  roles: ['well'],
  tags: ['village', 'medieval', 'stone', 'rustic'],
} as const

export const options = {
  width: { type: 'number', minimum: 1.94, maximum: 2.94, multipleOf: 0.02, default: 2.44 },
  covered: { type: 'boolean', default: true, description: 'With a roof, a winch and a bucket' },
  stone: { type: 'string', means: 'color', format: 'color', default: '#b3a894' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  roof: { type: 'string', format: 'color', default: '#8f4a38' },
  snow: { type: 'boolean', default: false, description: 'It lies on the roof and the ring' },
} as const

export default function well(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { covered, snow } = set
  // The handle of the winch reaches 37 cm past the stone ring.
  const width = set.width - (covered ? 0.74 : 0.1)
  const wood = \`wood:\${set.wood}\`
  const stone = \`stone:\${set.stone}\`
  const x = width / 2 + 0.02
  const [eaves, rise, half] = [2.05, 0.62, 0.72]
  const slope = (Math.atan2(rise, half) * 180) / Math.PI
  const long = Math.sqrt(rise * rise + half * half) + 0.22
  const roofLong = width + 0.66
  /** One board of the roof on each side, so high above the lower edge. */
  const pane = (name: string, thick: number, up: number, less: number, surface: string) =>
    [-1, 1].map((side) =>
      part(\`\${name} \${side}\`, {
        shape: 'box', size: [roofLong - less, long - less, thick], surface, round: snow ? 0.02 : 0,
        at: [0, side * (half / 2 + 0.06 + up * 0.62), eaves + rise / 2 - 0.05 + up * 0.75], rotate: [-side * slope, 0, 0],
      }))
  return {
    name: 'Well',
    parts: [
      part('ring', {
        shape: 'turned', size: [width, width, 0.82], at: [0, 0, 0], surface: stone,
        profile: [[1, 0], [0.985, 0.98], [0.7, 0.98], [0.7, 0.3]],
      }),
      part('rim', {
        shape: 'ring', size: [width + 0.1, width + 0.1, 0.09], thick: width * 0.16 + 0.05, at: [0, 0, 0.78],
        surface: snow ? '#f7fafd' : \`concrete:\${set.stone}\`,
      }),
      part('water', { shape: 'cylinder', size: [width * 0.7, width * 0.7, 0.01], at: [0, 0, 0.36], surface: '#2f4a4f' }),
      covered && [
        part('post', { shape: 'box', size: [0.12, 0.12, eaves + 0.12], at: [x, 0, 0], surface: wood, mirror: 'x' }),
        part('gable', {
          shape: 'outline', outline: [[-half - 0.02, 0], [half + 0.02, 0], [0, rise]], thick: 0.04, at: [x, 0, eaves], rotate: 90, surface: wood, mirror: 'x',
        }),
        pane('roof', 0.05, 0, 0, set.roof),
        snow ? pane('snow', 0.1, 0.06, 0.08, '#f7fafd') : part('ridge', { shape: 'box', size: [roofLong + 0.02, 0.12, 0.05], at: [0, 0, eaves + rise + 0.03], surface: set.roof }),
        part('winch', { shape: 'cylinder', size: [0.16, 0.16, width + 0.4], at: [-(width + 0.4) / 2, 0, 1.52], rotate: [0, 90, 0], surface: wood }),
        part('crank', { shape: 'box', size: [0.03, 0.03, 0.34], at: [x + 0.16, 0, 1.28], surface: '#3b3d40' }),
        part('handle', { shape: 'box', size: [0.2, 0.035, 0.035], at: [x + 0.25, 0, 1.27], surface: wood }),
        part('rope', { shape: 'box', size: [0.022, 0.022, 0.42], at: [dice.between('rope', -0.12, 0.12), -0.07, 1.12], surface: '#c8b48a' }),
        part('bucket', { shape: 'cylinder', size: [0.26, 0.26, 0.28], at: [0, -0.07, 0.9], top: 1.18, surface: wood }),
      ],
    ],
  }
}
`

export default text
