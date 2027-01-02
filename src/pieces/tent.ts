/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 2.314,
    maximum: 4.354,
    multipleOf: 0.002,
    default: 2.926,
    description: 'Across the pegs, or the groundsheet without ropes',
  },
  height: {
    type: 'number',
    minimum: 1.035,
    maximum: 2.035,
    multipleOf: 0.005,
    default: 1.335,
  },
  open: {
    type: 'boolean',
    default: true,
    description: 'The door is rolled up, a mat and a sleeping bag lie behind it',
  },
  porch: {
    type: 'boolean',
    default: true,
    description: 'A roof before the door',
  },
  ropes: {
    type: 'boolean',
    default: true,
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
    description: 'Of the front, the back and the door',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Of the poles',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A dome tent for a garden or a camp: two poles cross over it, one goes in from its front',
  roles: ['tent'],
  tags: ['camp', 'garden', 'cloth'],
  mass: 12,
} as const

export const options = {
  width: { type: 'number', minimum: 2.314, maximum: 4.354, multipleOf: 0.002, default: 2.926, description: 'Across the pegs, or the groundsheet without ropes' },
  height: { type: 'number', minimum: 1.035, maximum: 2.035, multipleOf: 0.005, default: 1.335 },
  open: { type: 'boolean', default: true, description: 'The door is rolled up, a mat and a sleeping bag lie behind it' },
  porch: { type: 'boolean', default: true, description: 'A roof before the door' },
  ropes: { type: 'boolean', default: true },
  fabric: { type: 'string', means: 'color', format: 'color', default: '#6f8a80' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of the front, the back and the door' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Of the poles' },
} as const

type V3 = [number, number, number]

/** How wide it is at a share of its height. */
const bulge = (t: number) => Math.pow(1 - Math.pow(t, 1.9), 0.56)
const STEPS = [0.06, 0.2, 0.36, 0.52, 0.66, 0.78, 0.88, 0.95, 0.99]

export default function tent(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { open, porch } = set
  // The pegs stand beyond the groundsheet and the poles cross above the dome.
  const width = set.ropes ? (set.width - 0.682) / 1.02 : set.width / 1.01
  const height = set.height - 0.035
  const cloth = \`fabric:\${set.fabric}\`
  const bright = \`fabric:\${set.accent}\`
  const half = width / 2
  /** A skin like the dome, some shares wider and deeper. */
  const dome = (name: string, wide: number, deep: number, high: number, square: number, surface: string) =>
    part(name, { shape: 'body', square, surface, sections: STEPS.map((t) => [high * t, Math.max(0.02, width * wide * bulge(t)), Math.max(0.02, width * deep * bulge(t))]) })
  /** An arch that lies on the front: \`from\` and \`wide\` in metres, \`out\` in front of the cloth. */
  const front = (name: string, wide: number, high: number, out: number, surface: string, deep = width * 1.07) =>
    part(name, {
      shape: 'body', square: 0.6, surface,
      sections: [0, 0.2, 0.45, 0.68, 0.85, 0.96, 1].map((t) => {
        const z = 0.07 + (high - 0.07) * t
        return [z, Math.max(0.02, wide * Math.sqrt(1 - Math.pow(t, 2.6))), 0.05, 0, -(deep / 2) * bulge(z / height) - out + 0.025]
      }),
    })
  // Where the diagonal of a rounded square of that \`square\` meets its edge.
  const corner = 0.5 * Math.pow(2, -1 / 5.2) * 1.015
  const pole = [0, ...STEPS].map((t): V3 => [corner * width * bulge(t), corner * width * bulge(t), t * height + 0.012])
  const over = (turn: number): V3[] => [
    ...pole.map(([x, y, z]): V3 => [-x * turn, -y, z]),
    [0, 0, height + 0.022],
    ...pole.toReversed().map(([x, y, z]): V3 => [x * turn, y, z]),
  ]
  const wide = Math.min(1.25, width * 0.5)
  const door = Math.min(1.45, height * 0.74)
  const far = porch ? 0.75 : 0
  /** Of the porch: a bow over the door that stands on the ground, \`y\` before the middle of the tent. */
  const arch = (y: number, out: number, low: number) =>
    Array.from({ length: 13 }, (_, i): V3 => {
      const [c, s] = [-Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12)]
      return [c * (wide / 2 + 0.15 + out), y, low + Math.max(0, s) * (door + 0.11 + out)]
    })
  // Only an open one shows what chance has put there.
  const side = open ? dice.pick('side', [-1, 1]) : 1
  const bag = open ? dice.pick('bag', ['#3f5f8a', '#8a3f4a', '#4f6b3f', '#5a4a78']) : ''
  return {
    name: 'Tent',
    parts: [
      part('sheet', { shape: 'body', square: 0.42, surface: '#4a5054', sections: [[0, width * 1.01, width * 1.01], [0.1, width * 0.985, width * 0.985]] }),
      dome('cloth', 1, 1, height, 0.4, cloth),
      dome('front and back', 0.78, 1.07, height * 0.985, 0.24, bright),
      part('pole 1', { shape: 'tube', path: over(1), thick: 0.026, surface: \`metal:\${set.metal}\` }),
      part('pole 2', { shape: 'tube', path: over(-1), thick: 0.026, surface: \`metal:\${set.metal}\` }),
      front('zip', wide, door, 0.006, open ? '#2b2925' : '#e9e4d6'),
      !open && front('door', wide - 0.07, door - 0.04, 0.012, cloth),
      open && [
        part('rolled door', { shape: 'tube', thick: 0.1, top: 0.7, surface: bright, path: [0.1, 0.4, 0.7, 0.95].map((t): V3 => {
          const z = 0.05 + door * t
          return [side * (wide / 2 + 0.03) * Math.sqrt(1 - Math.pow(Math.min(0.96, t), 2.6)), -(width * 0.535) * bulge(z / height) - 0.03, z]
        }) }),
        part('mat', { shape: 'box', size: [0.56, 0.95, 0.05], at: [-side * wide * 0.12, -half - 0.12, 0.03], round: 0.02, rotate: side * 5, surface: '#7fa3b5' }),
        part('sleeping bag', { shape: 'cushion', size: [0.52, 0.8, 0.16], at: [-side * wide * 0.12, -half - 0.1, 0.08], rotate: side * 7, surface: bag }),
      ],
      porch && [
        // A wide strip of cloth, from the dome to the hoop.
        part('porch', { shape: 'sheet', lines: [arch(-half - far, 0, 0.075), arch(-half * 0.6, 0, 0.075)], thick: 0.016, surface: bright }),
        part('hoop', { shape: 'tube', path: arch(-half - far, 0.012, 0.02), thick: 0.034, surface: \`metal:\${set.metal}\` }),
        part('porch floor', { shape: 'box', size: [wide * 0.98, far + 0.1, 0.03], at: [0, -half - far / 2, 0], surface: '#5d6468' }),
      ],
      set.ropes && [
        part('rope', { shape: 'tube', path: [[half * 0.74, half * 0.74, height * 0.52], [half * 1.02 + 0.3, half * 1.02 + 0.3, 0.05]], thick: 0.012, surface: '#e8e2c8', mirror: 'xy' }),
        part('peg', { shape: 'tube', path: [[half * 1.02 + 0.28, half * 1.02 + 0.28, 0.015], [half * 1.02 + 0.33, half * 1.02 + 0.33, 0.1]], thick: 0.025, surface: set.accent, mirror: 'xy' }),
      ],
    ],
  }
}
`

export default text
