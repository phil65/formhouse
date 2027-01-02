/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  arms: {
    type: 'integer',
    minimum: 8,
    maximum: 24,
    default: 18,
  },
  radius: {
    type: 'number',
    minimum: 0.34,
    maximum: 0.68,
    default: 0.48,
    description: 'To the centres of the globes',
  },
  spread: {
    type: 'number',
    minimum: 0.52,
    maximum: 1,
    default: 0.85,
    description: 'From a flattened spray to a sphere',
  },
  stem: {
    type: 'number',
    minimum: 0.1,
    maximum: 0.8,
    default: 0.24,
    description: 'Clearance above the globes',
  },
  globe: {
    type: 'number',
    minimum: 0.07,
    maximum: 0.14,
    default: 0.1,
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    means: 'color',
  },
  light: {
    type: 'string',
    format: 'color',
    default: '#ffe2ad',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A Sputnik ceiling lamp with opal globes in flared sockets radiating from a ball',
  roles: ['pendant'],
  tags: ['midcentury', 'metal', 'glass'],
} as const

export const options = {
  arms: { type: 'integer', minimum: 8, maximum: 24, default: 18 },
  radius: { type: 'number', minimum: 0.34, maximum: 0.68, default: 0.48, description: 'To the centres of the globes' },
  spread: { type: 'number', minimum: 0.52, maximum: 1, default: 0.85, description: 'From a flattened spray to a sphere' },
  stem: { type: 'number', minimum: 0.1, maximum: 0.8, default: 0.24, description: 'Clearance above the globes' },
  globe: { type: 'number', minimum: 0.07, maximum: 0.14, default: 0.1 },
  metal: { type: 'string', format: 'color', default: '#3b3d40', means: 'color' },
  light: { type: 'string', format: 'color', default: '#ffe2ad' },
} as const

export default function sputnik(where: Where, _: Dice, set: OptionsOf<typeof options>) {
  const { arms, radius, spread, stem, globe } = set
  const metal = 'metal:' + set.metal
  const hub = radius * spread * (1 - 1 / arms) + globe / 2
  const drop = 2 * hub + stem
  return {
    name: 'Sputnik lamp', lift: Math.max(0, where.high - drop),
    parts: [
      part('rose', { shape: 'cylinder', size: [0.135, 0.135, 0.035], at: [0, 0, drop - 0.035], surface: metal }),
      part('neck', { shape: 'cylinder', size: [0.048, 0.048, 0.025], at: [0, 0, drop - 0.06], surface: metal }),
      part('stem', { shape: 'cylinder', size: [0.018, 0.018, drop - hub - 0.06], at: [0, 0, hub], surface: metal }),
      part('hub', { shape: 'sphere', size: [0.16, 0.16, 0.16], at: [0, 0, hub - 0.08], surface: metal }),
      Array.from({ length: arms }, (_, i) => {
        // Equal steps in height and the golden angle keep neighbouring sockets apart.
        const angle = Math.PI * (3 - Math.sqrt(5)) * i
        const rise = ((2 * i + 1) / arms - 1) * spread
        const reach = Math.sqrt(1 - rise * rise)
        const x = reach * Math.cos(angle), y = reach * Math.sin(angle), z = rise
        const length = radius - globe / 2
        return [
          group('ray ' + i, {
            toward: [x, y, z], at: [0, 0, hub],
            parts: [
              part('rod', { shape: 'cylinder', size: [0.012, 0.012, length - 0.036], surface: metal }),
              part('socket', {
                shape: 'turned', size: [0.045, 0.045, 0.043], at: [0, 0, length - 0.036], surface: metal,
                profile: [[0.45, 0], [0.45, 0.23], [0.86, 0.44], [0.86, 0.86], [1, 0.88], [1, 1]],
              }),
            ],
          }),
          part('globe ' + i, {
            shape: 'sphere', size: [globe, globe, globe], at: [radius * x, radius * y, hub + radius * z - globe / 2],
            surface: set.light, glow: true,
          }),
        ]
      }),
    ],
  }
}
`

export default text
