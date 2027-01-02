/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  lights: {
    type: 'integer',
    minimum: 1,
    maximum: 4,
    default: 2,
    description: 'Lamps on 46 cm centres',
  },
  drop: {
    type: 'number',
    minimum: 0.45,
    maximum: 1.35,
    multipleOf: 0.05,
    default: 0.85,
    description: 'From ceiling to rim',
  },
  shade: {
    type: 'string',
    enum: ['dome', 'cone', 'cage'],
    default: 'dome',
    description: 'Profile of the shade',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Ceiling plate and cords',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Turned collars',
  },
  soft: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#e6dac4',
    description: 'Outside of the shade',
  },
  lit: {
    type: 'boolean',
    default: true,
    description: 'Warm light inside',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A row of pendant lamps on one ceiling plate with spun shades and wooden collars',
  roles: ['pendant'],
  tags: ['contemporary', 'metal'],
} as const

export const options = {
  lights: { type: 'integer', minimum: 1, maximum: 4, default: 2, description: 'Lamps on 46 cm centres' },
  drop: { type: 'number', minimum: 0.45, maximum: 1.35, multipleOf: 0.05, default: 0.85, description: 'From ceiling to rim' },
  shade: { type: 'string', enum: ['dome', 'cone', 'cage'], default: 'dome', description: 'Profile of the shade' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Ceiling plate and cords' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Turned collars' },
  soft: { type: 'string', means: 'color', format: 'color', default: '#e6dac4', description: 'Outside of the shade' },
  lit: { type: 'boolean', default: true, description: 'Warm light inside' },
} as const

export default function pendant(where: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { drop, lights, lit } = set
  const metal = \`metal:\${set.metal}\`
  const span = (lights - 1) * 0.46
  const cage = (x: number, i: number) => [
    part('cord ' + i, { shape: 'cylinder', size: [0.008, 0.008, drop - 0.398], at: [x, 0, 0.362], surface: metal }),
    part('collar ' + i, { shape: 'cylinder', size: [0.071, 0.071, 0.039], at: [x, 0, 0.323], surface: 'wood:' + set.wood }),
    part('cap ' + i, {
      shape: 'turned', size: [0.143, 0.143, 0.038], at: [x, 0, 0.285], surface: metal,
      profile: [[1, 0], [1, 0.43], [0.92, 0.52], [0.77, 0.91], [0.56, 1]],
    }),
    part('glass ' + i, {
      shape: 'body', at: [x, 0, 0.019], glow: lit, surface: set.soft,
      sections: [[0, 0.083, 0.083], [0.057, 0.156, 0.156], [0.178, 0.177, 0.177], [0.238, 0.148, 0.148], [0.266, 0.105, 0.105]],
    }),
    part('wire ' + i, {
      shape: 'tube', thick: 0.008, surface: metal, repeat: { count: 6, around: 'z', center: [x, 0, 0] },
      path: [[x + 0.045, 0, 0.01], [x + 0.097, 0, 0.07], [x + 0.106, 0, 0.21], [x + 0.062, 0, 0.29]],
    }),
    part('guard ' + i, { shape: 'ring', size: [0.224, 0.224, 0.008], at: [x, 0, 0.153], surface: metal }),
    part('heel ' + i, { shape: 'cylinder', size: [0.1, 0.1, 0.019], at: [x, 0, 0], surface: metal }),
  ]
  return {
    name: 'Pendant lamp', lift: Math.max(0, where.high - drop),
    parts: [
      part('plate', { shape: 'box', size: [span + 0.13, 0.087, 0.036], at: [0, 0, drop - 0.036], bevel: 0.005, surface: metal }),
      Array.from({ length: lights }, (_, i) => {
        const x = 0.46 * i - span / 2
        if (set.shade === 'cage') return cage(x, i)
        return [
          part('cord ' + i, { shape: 'cylinder', size: [0.008, 0.008, drop - 0.29], at: [x, 0, 0.26], surface: metal }),
          part('collar ' + i, {
            shape: 'turned', size: [0.076, 0.076, 0.12], at: [x, 0, 0.15],
            profile: [[1, 0], [1, 0.63], [0.76, 0.78], [0.76, 1]], surface: \`wood:\${set.wood}\`,
          }),
          part('shade ' + i, {
            shape: 'body', at: [x, 0, 0.19], rotate: [180, 0, 0], hollow: 0.005, surface: \`metal:\${set.soft}\`,
            sections: set.shade === 'dome' ? [[0, 0.06, 0.06], [0.04, 0.233, 0.233], [0.115, 0.33, 0.33], [0.19, 0.36, 0.36]]
              : [[0, 0.064, 0.064], [0.19, 0.36, 0.36]],
          }),
          part('bulb ' + i, { shape: 'sphere', size: [0.103, 0.103, 0.15], at: [x, 0, 0.006], surface: lit ? '#ffe4ad' : '#f8f2e7', glow: lit && 1.3 }),
        ]
      }),
    ],
  }
}
`

export default text
