/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Split doors, curved enamel or a wooden icebox',
  },
  enamel: {
    type: 'string',
    format: 'color',
    default: '#bccacb',
    description: 'Outside finish',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Icebox panels',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Handles and hinges',
  },
  notes: {
    type: 'boolean',
    default: false,
    description: 'Pin three notes to the refrigerator door',
  },
  right: {
    type: 'boolean',
    default: true,
    description: 'Hinges on the right',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A refrigerator with a separate freezer, rounded single door or panelled ice chest',
  roles: ['fridge'],
  tags: ['metal', 'wood'],
} as const

export const options = {
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Split doors, curved enamel or a wooden icebox' },
  enamel: { type: 'string', format: 'color', default: '#bccacb', description: 'Outside finish' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Icebox panels' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Handles and hinges' },
  notes: { type: 'boolean', default: false, description: 'Pin three notes to the refrigerator door' },
  right: { type: 'boolean', default: true, description: 'Hinges on the right' },
} as const

export default function fridge(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const ice = set.era === 'rustic'
  const single = set.era === 'classic'
  const skin = ice ? 'wood:' + set.wood : 'lacquer:' + set.enamel
  const handle = 'metal:' + set.metal
  const side = set.right ? 1 : -1
  const height = single ? 1.65 : ice ? 1.47 : 1.9
  const split = ice ? 0.95 : 0.68
  const door = (name: string, bottom: number, top: number, z: number) => {
    const joint: Joint = { name, at: [side * 0.32, -0.29, bottom], turn: side * 90 }
    const h = top - bottom - 0.008
    return [
      part(name, { shape: 'box', size: [0.646, 0.065, h], at: [0, -0.258, bottom + 0.004], round: single ? 0.031 : 0.006, surface: skin, joint }),
      ice && [
        part(name + ' panel', { shape: 'box', size: [0.5, 0.016, h - 0.15], at: [0, -0.298, bottom + 0.078], bevel: 0.007, surface: 'planks:' + set.wood, joint }),
        part(name + ' straps', { shape: 'box', size: [0.16, 0.024, 0.036], at: [side * 0.242, -0.305, bottom + 0.125], repeat: { count: 2, step: [0, 0, h - 0.25] }, surface: handle, joint }),
      ],
      set.notes && name === 'door' && ['#abc2be', '#f9e3a9', '#efaf96'].map((surface, i) => {
        const x = side * (i === 0 ? -0.07 : 0.09)
        const y = ice ? -0.307 : -0.292
        const base = bottom + h * 0.46 + [0, 0.065, -0.095][i]!
        return [
          part('note ' + i, { shape: 'box', size: [i ? 0.09 : 0.125, 0.003, i ? 0.095 : 0.155],
            at: [x, y, base], rotate: [0, i === 1 ? -7 : 6, 0], surface, material: 'paper', joint }),
          part('magnet ' + i, { shape: 'cylinder', size: [0.029, 0.029, 0.012], at: [x, y, base + (i ? 0.073 : 0.13)],
            rotate: [90, 0, 0], surface: handle, joint }),
        ]
      }),
      single && part('band', { shape: 'box', size: [0.61, 0.012, 0.019], at: [0, -0.294, top - 0.23], surface: 'chrome', joint }),
      part(name + ' pull', { shape: 'box', size: single || ice ? [0.18, 0.038, 0.035] : [0.026, 0.038, 0.36],
        at: [-side * (single || ice ? 0.19 : 0.26), -0.306, z], round: 0.009, surface: single ? 'chrome' : handle, joint }),
    ]
  }
  return {
    as: 'fridge',
    parts: [
      part('foot', { shape: 'box', size: [0.59, 0.52, 0.08], surface: handle }),
      part('case', { shape: 'box', size: [0.65, 0.55, height - 0.08], at: [0, 0.05, 0.08], round: single ? 0.038 : 0.009, surface: skin, rest: true,
        cut: [{ shape: 'box', size: [0.564, 0.56, height - 0.18], at: [0, 0, 0.13] }] }),
      part('floor', { shape: 'box', size: [0.564, 0.49, 0.014], at: [0, 0.025, 0.116], surface: skin, rest: true }),
      !ice && part('bottles', { shape: 'turned', size: [0.078, 0.078, 0.192], at: [-0.2, -0.08, 0.906],
        profile: [[1, 0], [1, 0.65], [0.42, 0.82], [0.42, 1]], repeat: { count: 3, step: [0.095, 0, 0] }, surface: 'ceramic' }),
      part('shelves', { shape: 'box', size: [0.57, 0.46, 0.016], at: [0, 0.034, 0.39], repeat: { count: ice ? 2 : 5, step: [0, 0, 0.25] }, surface: ice ? 'metal' : 'glass', rest: true }),
      part('bin', { shape: 'box', size: [0.55, 0.44, 0.19], at: [0, 0.015, 0.13], surface: ice ? 'metal' : 'glass:#acc7cd',
        cut: [{ shape: 'box', size: [0.53, 0.42, 0.2], at: [0, 0.015, 0.14] }] }),
      !single && [
        part('divider', { shape: 'box', size: [0.57, 0.5, 0.034], at: [0, 0.025, split - 0.017], surface: skin, rest: true }),
        door('freezer', ice ? split : 0.08, ice ? height : split, ice ? 1.12 : 0.24),
      ],
      door('door', single || ice ? 0.08 : split, ice ? split : height, ice ? 0.74 : single ? 0.98 : 0.72),
    ],
  }
}
`

export default text
