/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 3,
    maximum: 7.43,
    multipleOf: 0.01,
    default: 6.03,
  },
  arm: {
    type: 'number',
    minimum: 0,
    maximum: 7,
    multipleOf: 0.1,
    default: 4.2,
    description: 'How far it goes out; 0: the lamps are on the pole',
  },
  lit: {
    type: 'string',
    enum: ['red', 'yellow', 'green', 'none'],
    default: 'red',
  },
  case: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#d6a21e',
    description: 'Around the lamps',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A traffic light at a corner, with an arm over the road to the left; its lamps look to the front',
  roles: ['trafficlight'],
  tags: ['city', 'contemporary', 'metal'],
  mass: 400,
} as const

export const options = {
  height: { type: 'number', minimum: 3, maximum: 7.43, multipleOf: 0.01, default: 6.03 },
  arm: { type: 'number', minimum: 0, maximum: 7, multipleOf: 0.1, default: 4.2, description: 'How far it goes out; 0: the lamps are on the pole' },
  lit: { type: 'string', enum: ['red', 'yellow', 'green', 'none'], default: 'red' },
  case: { type: 'string', means: 'color', format: 'color', default: '#d6a21e', description: 'Around the lamps' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
} as const

const LAMPS = [
  { name: 'red', on: '#ff3b2a', off: '#5a1c17' },
  { name: 'yellow', on: '#ffc02e', off: '#5e4715' },
  { name: 'green', on: '#35e07a', off: '#17492c' },
]

/** With few corners: a city has hundreds of them. */
const ROUND = Array.from({ length: 7 }, (_, i): [number, number] => [0.125 * Math.sin((i * 2 * Math.PI) / 7), 0.125 * Math.cos((i * 2 * Math.PI) / 7)])

export default function trafficlight(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { arm, metal } = set
  // The shield reaches 1.11 m above the bottom of its case.
  const height = set.height - (arm > 1 ? 0.43 : 0)
  // The middle of all is in the middle of the arm.
  const x = arm / 2
  const lamps = (which: string, at: number, y: number, low: number) => [
    part(\`\${which} case\`, { shape: 'box', size: [0.34, 0.2, 1.02], at: [at, y, low], surface: set.case }),
    part(\`\${which} shield\`, { shape: 'box', size: [0.52, 0.02, 1.2], at: [at, y + 0.07, low - 0.09], surface: '#1d1e20' }),
    LAMPS.map(({ name, on, off }, i) => {
      const z = low + 0.84 - i * 0.33
      const isOn = set.lit === name
      return [
        part(\`\${which} \${name}\`, { shape: 'outline', outline: ROUND, thick: 0.03, at: [at, y - 0.105, z], surface: isOn ? on : off, ...(isOn && { glow: true }) }),
        part(\`\${which} \${name} hood\`, { shape: 'box', size: [0.27, 0.14, 0.015], at: [at, y - 0.16, z + 0.125], surface: set.case }),
      ]
    }),
  ]
  return {
    name: 'Traffic light',
    parts: [
      part('foot', { shape: 'box', size: [0.34, 0.34, 0.5], at: [x, 0, 0], top: 0.7, surface: metal }),
      part('pole', { shape: 'cylinder', size: [0.18, 0.18, height - 0.5], at: [x, 0, 0.5], top: 0.75, surface: metal }),
      arm > 0 && [
        part('arm', { shape: 'outline', outline: [[x + 0.04, height - 0.5], [x + 0.04, height - 0.3], [x - arm * 0.35, height - 0.14], [x - arm, height - 0.06], [x - arm, height - 0.14], [x - arm * 0.35, height - 0.25]], thick: 0.09, surface: metal }),
        arm > 1 && lamps('far', x - arm + 0.2, -0.14, height - 0.68),
      ],
      lamps('near', x, -0.16, arm > 1 ? Math.min(2.7, set.height - 1.11) : height - 1.11),
      // For those on foot, at both sides of the corner.
      part('box', { shape: 'box', size: [0.3, 0.16, 0.34], at: [x, 0.17, 2.3], surface: '#1d1e20' }),
      part('hand', { shape: 'box', size: [0.14, 0.02, 0.18], at: [x, 0.255, 2.38], surface: '#e8803a' }),
      part('button', { shape: 'box', size: [0.12, 0.06, 0.2], at: [x, -0.1, 1.05], surface: set.case }),
    ],
  }
}
`

export default text
