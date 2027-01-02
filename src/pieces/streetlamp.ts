/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 2.4,
    maximum: 5,
    multipleOf: 0.1,
    default: 3.4,
  },
  form: {
    type: 'string',
    enum: ['post', 'arm'],
    default: 'post',
    description: 'The lantern stands on the post, or hangs from an arm',
  },
  lantern: {
    type: 'number',
    minimum: 0.24,
    maximum: 0.5,
    multipleOf: 0.02,
    default: 0.34,
    description: 'How wide it is',
  },
  hexagonal: {
    type: 'boolean',
    default: false,
    description: 'A six-sided lantern that widens towards the roof',
  },
  metal: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#3b3d40',
  },
  light: {
    type: 'string',
    format: 'color',
    default: '#ffe2ad',
  },
}

const text: string = `import type { Dice, OptionsOf, P3, Where } from 'formhouse/piece'

export const meta = {
  about: 'A street lamp: a lantern on a post, or hanging from an arm to the front',
  roles: ['streetlamp'],
  tags: ['city', 'village', 'metal'],
  mass: 60,
} as const

export const options = {
  height: { type: 'number', minimum: 2.4, maximum: 5, multipleOf: 0.1, default: 3.4 },
  form: { type: 'string', enum: ['post', 'arm'], default: 'post', description: 'The lantern stands on the post, or hangs from an arm' },
  lantern: { type: 'number', minimum: 0.24, maximum: 0.5, multipleOf: 0.02, default: 0.34, description: 'How wide it is' },
  hexagonal: { type: 'boolean', default: false, description: 'A six-sided lantern that widens towards the roof' },
  metal: { type: 'string', means: 'color', format: 'color', default: '#3b3d40' },
  light: { type: 'string', format: 'color', default: '#ffe2ad' },
} as const

export default function streetlamp(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { height, metal, lantern: wide } = set
  const isPost = set.form === 'post'
  const high = wide * 1.18
  const roof = wide * 0.46
  // The lower end of the lantern, and where it is.
  const low = height - high - roof - (isPost ? 0.02 : 0.24)
  const [back, y] = isPost ? [0, 0] : [0.3, -0.25]
  const pole = isPost ? low : height
  const corner = wide * 0.41
  const hexagon = (radius: number, z: number) =>
    arcPoints({ center: [0, y], radius: wide * radius, steps: 6 }).map(([x, across]): P3 => [x, across, z])
  const lantern = () => {
    const bottom = hexagon(0.27, low + 0.02)
    const rim = hexagon(0.46, low + high)
    return [
      part('floor', { shape: 'cylinder', size: [wide * 0.58, wide * 0.58, 0.026], at: [0, y, low], surface: metal }),
      part('light', { shape: 'hull', points: [...bottom, ...rim], glow: true, surface: set.light }),
      bottom.map((point, i) => part('bar ' + i, { shape: 'tube', path: [point, rim[i]!], thick: 0.018, surface: metal })),
      part('roof', { shape: 'hull', points: [...hexagon(0.56, low + high), ...hexagon(0.08, low + high + roof + 0.02)], surface: metal }),
    ]
  }
  return {
    name: 'Street lamp',
    parts: [
      part('foot', { shape: 'cylinder', size: [0.26, 0.26, 0.4], at: [0, back, 0], top: 0.62, surface: metal }),
      part('pole', { shape: 'cylinder', size: [0.11, 0.11, pole - 0.4], at: [0, back, 0.4], top: 0.7, surface: metal }),
      !isPost && [
        part('arm', { shape: 'box', size: [0.05, 0.72, 0.05], at: [0, 0, height - 0.12], surface: metal }),
        part('brace', { shape: 'box', size: [0.035, 0.48, 0.035], at: [0, back - 0.17, height - 0.29], rotate: [-45, 0, 0], surface: metal }),
        part('hook', { shape: 'box', size: [0.03, 0.03, 0.14], at: [0, y, height - 0.24], surface: metal }),
      ],
      set.hexagonal ? lantern() : [
        part('floor', { shape: 'box', size: [wide * 0.96, wide * 0.96, 0.04], at: [0, y, low], surface: metal }),
        part('light', { shape: 'box', size: [wide * 0.82, wide * 0.82, high - 0.04], at: [0, y, low + 0.04], glow: true, surface: set.light }),
        part('bar', { shape: 'box', size: [0.024, 0.024, high], at: [corner, y - corner, low], surface: metal, mirror: 'x' }),
        part('rear bar', { shape: 'box', size: [0.024, 0.024, high], at: [corner, y + corner, low], surface: metal, mirror: 'x' }),
        part('eaves', { shape: 'box', size: [wide * 1.12, wide * 1.12, 0.03], at: [0, y, low + high - 0.01], surface: metal }),
        part('roof', { shape: 'box', size: [wide * 1.06, wide * 1.06, roof], at: [0, y, low + high + 0.02], top: 0.16, surface: metal }),
      ],
    ],
  }
}
`

export default text
