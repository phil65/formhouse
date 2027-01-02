/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.725,
    maximum: 1.425,
    multipleOf: 0.025,
    default: 0.825,
    description: 'Including the arms and cup holder',
  },
  height: {
    type: 'number',
    minimum: 0.8,
    maximum: 1.1,
    multipleOf: 0.05,
    default: 0.95,
    description: 'Of its back',
  },
  cup: {
    type: 'boolean',
    default: true,
    description: 'In one of its arms',
  },
  fabric: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#6f8a80',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'A band across the back, the cup',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A folding chair for a camp: cloth between crossed rods',
  roles: ['chair'],
  tags: ['camp', 'garden', 'cloth'],
  mass: 3.5,
} as const

export const options = {
  width: { type: 'number', minimum: 0.725, maximum: 1.425, multipleOf: 0.025, default: 0.825, description: 'Including the arms and cup holder' },
  height: { type: 'number', minimum: 0.8, maximum: 1.1, multipleOf: 0.05, default: 0.95, description: 'Of its back' },
  cup: { type: 'boolean', default: true, description: 'In one of its arms' },
  fabric: { type: 'string', means: 'color', format: 'color', default: '#6f8a80' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'A band across the back, the cup' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
} as const

export default function campchair(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { height } = set
  const width = set.width - (set.cup ? 2 * 0.07 + 0.085 : 0.075)
  const x = width / 2
  const cloth = \`fabric:\${set.fabric}\`
  const rod = { shape: 'tube', thick: 0.022, surface: \`metal:\${set.metal}\` } as const
  const [front, back] = [-0.25, 0.23]
  const arm = 0.62
  /** Down in the middle where one sits. */
  const sag = (from: [number, number], to: [number, number], deep: number) =>
    [-1, -0.6, 0, 0.6, 1].map((t): [number, number, number] => [t * (x - 0.01), (from[0] + to[0]) / 2, (from[1] + to[1]) / 2 - deep * (1 - t * t)])
  const cup = dice.pick('side', [-1, 1])
  return {
    name: 'Folding chair',
    parts: [
      part('front legs', { ...rod, path: [[-x, front, 0.01], [x, front, 0.41]] }),
      part('front legs 2', { ...rod, path: [[x, front - 0.024, 0.01], [-x, front - 0.024, 0.41]] }),
      part('rear legs', { ...rod, path: [[-x, back, 0.01], [x, back, 0.4]] }),
      part('rear legs 2', { ...rod, path: [[x, back + 0.024, 0.01], [-x, back + 0.024, 0.4]] }),
      part('side legs', { ...rod, path: [[x, front, 0.01], [x, back, 0.39]], mirror: 'x' }),
      part('side legs 2', { ...rod, path: [[x + 0.022, back, 0.01], [x + 0.022, front, 0.41]], mirror: 'x' }),
      part('back rod', { ...rod, path: [[x, back, 0.36], [x, back + 0.11, height]], mirror: 'x' }),
      part('front rod', { ...rod, path: [[x, front, 0.38], [x, front, arm]], mirror: 'x' }),
      part('foot', { shape: 'sphere', size: [0.045, 0.045, 0.03], at: [x, front, 0], surface: '#26282a', mirror: 'x' }),
      part('rear foot', { shape: 'sphere', size: [0.045, 0.045, 0.03], at: [x, back, 0], surface: '#26282a', mirror: 'x' }),
      // Cloth hangs between the rods: a wide strip, and one that stands.
      part('seat', { shape: 'tube', path: sag([front, 0.43], [back, 0.4], 0.05), thick: [0.5, 0.018], surface: cloth }),
      part('back', { shape: 'body', square: 0.9, surface: cloth, sections: [[0.41, width - 0.03, 0.02, 0, back + 0.05], [0.62, width - 0.02, 0.02, 0, back + 0.085], [height, width, 0.02, 0, back + 0.112]] }),
      part('band', { shape: 'body', square: 0.9, surface: \`fabric:\${set.accent}\`, sections: [[height - 0.17, width + 0.008, 0.03, 0, back + 0.09], [height - 0.07, width + 0.01, 0.03, 0, back + 0.104]] }),
      part('arm', { shape: 'tube', path: [[x, front - 0.03, arm], [x, back + 0.06, arm - 0.03]], thick: [0.075, 0.014], surface: cloth, mirror: 'x' }),
      set.cup && [
        part('holder', { shape: 'cylinder', size: [0.085, 0.085, 0.09], at: [cup * (x + 0.07), front + 0.06, arm - 0.08], surface: cloth }),
        part('cup', { shape: 'cylinder', size: [0.068, 0.068, 0.11], at: [cup * (x + 0.07), front + 0.06, arm - 0.05], top: 1.15, surface: set.accent }),
      ],
    ],
  }
}
`

export default text
