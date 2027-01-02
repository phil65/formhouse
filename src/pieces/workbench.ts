/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1.2,
    maximum: 2.6,
    default: 1.85,
  },
  trade: {
    type: 'string',
    enum: ['wood', 'smith', 'potter', 'bicycle'],
    default: 'wood',
  },
  machine: {
    type: 'boolean',
    default: true,
  },
  wood: {
    type: 'string',
    means: 'color',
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
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A workbench with work in hand and a pillar drill, anvil, throwing wheel or wheel truing stand',
  roles: ['workbench'],
  tags: ['wood', 'metal', 'industrial'],
} as const

export const options = {
  width: { type: 'number', minimum: 1.2, maximum: 2.6, default: 1.85 },
  trade: { type: 'string', enum: ['wood', 'smith', 'potter', 'bicycle'], default: 'wood' },
  machine: { type: 'boolean', default: true },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c' },
} as const

export default function workbench(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, trade, machine, accent } = set
  const wood = \`wood:\${set.wood}\`
  const metal = \`metal:\${set.metal}\`
  const steel = 'metal:#adaeaa'
  const x = -width / 2 + 0.37
  const box = (name: string, a: number, b: number, z: number, w: number, d: number, h: number, surface: string) =>
    part(name, { shape: 'box', size: [w, d, h], at: [a, b, z], surface, round: 0.008 })
  const disc = (name: string, a: number, b: number, z: number, d: number, h: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [d, d, h], at: [a, b, z], surface })
  const pot = (name: string, a: number, b: number, z: number, size: number) =>
    part(name, {
      shape: 'turned',
      profile: [
        [0.6, 0],
        [1, 0.28],
        [0.97, 0.64],
        [0.65, 0.89],
        [0.74, 1],
        [0.62, 1],
        [0.55, 0.88],
        [0.87, 0.61],
        [0.77, 0.24],
      ],
      at: [a, b, z],
      size: [size, size, size * 1.18],
      surface: 'ceramic:#c56d45',
    })
  const project = () => {
    if (trade === 'potter')
      return [
        machine && [
          disc('motor', x, 0, 0.86, 0.32, 0.11, accent),
          disc('wheel', x, 0, 0.97, 0.49, 0.045, steel),
          pot('wet clay', x, 0, 1.015, 0.25),
        ],
        [0, 1, 2].map((i) =>
          pot('drying ' + i, -x + (i - 1) * 0.1, i % 2 ? -0.12 : 0.1, 0.86, dice.between('pot ' + i, 0.12, 0.19)),
        ),
        part('coil', { shape: 'ring', size: [0.14, 0.14, 0.022], at: [0, -0.23, 0.86], surface: '#ba653f' }),
      ]
    if (trade === 'smith')
      return [
        machine &&
          part('anvil', {
            shape: 'outline',
            outline: [
              [-0.18, 0],
              [0.18, 0],
              [0.18, 0.045],
              [0.08, 0.09],
              [0.07, 0.16],
              [0.21, 0.24],
              [0.21, 0.31],
              [-0.16, 0.31],
              [-0.16, 0.29],
              [-0.34, 0.29],
              [-0.2, 0.23],
              [-0.08, 0.17],
              [-0.08, 0.09],
              [-0.18, 0.045],
            ],
            thick: 0.18,
            at: [x, 0, 0.86],
            surface: metal,
            bevel: 0.01,
          }),
        part('shoe', {
          shape: 'tube',
          path: [
            [-x - 0.08, 0.09, 0.871],
            [-x - 0.12, -0.04, 0.871],
            [-x, -0.14, 0.871],
            [-x + 0.12, -0.04, 0.871],
            [-x + 0.08, 0.09, 0.871],
          ],
          thick: [0.036, 0.022],
          surface: metal,
        }),
        box('sledge', 0, 0.19, 0.86, 0.095, 0.18, 0.09, metal),
        box('haft', 0.21, 0.19, 0.89, 0.42, 0.035, 0.035, wood),
      ]
    if (trade === 'bicycle')
      return [
        machine && [
          box('base', x, 0, 0.86, 0.26, 0.33, 0.04, metal),
          [-1, 1].map((side) => box('fork ' + side, x, side * 0.096, 0.9, 0.045, 0.038, 0.42, accent)),
          part('wheel', {
            shape: 'wheel',
            size: [0.65, 0.04, 0.65],
            at: [x, 0, 0.97],
            spokes: 24,
            thick: 0.03,
            surface: '#282628',
            accent: steel,
          }),
          part('axle', {
            shape: 'tube',
            path: [
              [x, -0.14, 1.295],
              [x, 0.14, 1.295],
            ],
            thick: 0.028,
            surface: metal,
          }),
        ],
        part('chainring', {
          shape: 'wheel',
          size: [0.21, 0.21, 0.023],
          at: [-x, -0.08, 0.86],
          spokes: 5,
          thick: 0.02,
          surface: metal,
          accent: steel,
        }),
        box('crank', -x, 0, 0.883, 0.032, 0.19, 0.025, steel),
        box('pedal', -x, 0.1, 0.908, 0.14, 0.075, 0.025, metal),
      ]
    return [
      machine && [
        box('base', x, 0, 0.86, 0.33, 0.42, 0.045, metal),
        disc('pillar', x, 0.15, 0.9, 0.059, 0.63, steel),
        box('head', x, 0.01, 1.39, 0.21, 0.48, 0.17, accent),
        disc('chuck', x, -0.14, 1.29, 0.069, 0.1, metal),
        disc('bit', x, -0.14, 1.19, 0.013, 0.1, steel),
        box('bed', x, -0.025, 1.07, 0.29, 0.4, 0.04, metal),
        box('offcut', x, -0.12, 1.11, 0.43, 0.11, 0.055, 'wood:#dfb077'),
      ],
      [0, 1, 2].map((i) =>
        part('board ' + i, {
          shape: 'box',
          size: [machine ? width - 0.75 : width - 0.22, 0.17, 0.037],
          at: [machine ? 0.31 : 0, 0.07, 0.86 + i * 0.037],
          rotate: dice.whole('angle ' + i, -8, 8),
          surface: 'wood:#e0b583',
        }),
      ),
      box('plane', -x, -0.17, 0.86, 0.24, 0.085, 0.067, metal),
      disc('knob', -x - 0.07, -0.17, 0.927, 0.047, 0.05, wood),
    ]
  }
  return {
    name: 'Workbench',
    parts: [
      part('leg', {
        shape: 'box',
        size: [0.09, 0.09, 0.79],
        at: [width / 2 - 0.1, 0.27, 0],
        surface: wood,
        mirror: 'xy',
      }),
      box('shelf', 0, 0, 0.16, width - 0.14, 0.59, 0.045, wood),
      { ...box('top', 0, 0, 0.79, width, 0.73, 0.07, wood), rest: true },
      box('apron', 0, -0.29, 0.62, width - 0.2, 0.04, 0.17, wood),
      Array.from({ length: Math.floor((width - 0.32) / 0.42) }, (_, i) => {
        const a = -width / 2 + 0.38 + 0.42 * i
        return [
          box('bin ' + i, a, 0, 0.205, 0.38, 0.47, 0.24, i % 2 ? wood : accent),
          box('pull ' + i, a, -0.241, 0.36, 0.115, 0.02, 0.028, metal),
        ]
      }),
      project(),
    ],
  }
}
`

export default text
