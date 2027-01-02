/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 0.3,
    maximum: 1.8,
    multipleOf: 0.1,
    default: 1,
  },
  upright: {
    type: 'boolean',
    default: false,
    description: 'Short leaves grow along one upright stem',
  },
  leaves: {
    type: 'integer',
    minimum: 8,
    maximum: 30,
    default: 18,
  },
  broad: {
    type: 'number',
    minimum: 0.1,
    maximum: 0.7,
    multipleOf: 0.05,
    default: 0.45,
    description: 'A leaf: its width as a share of its length',
  },
  green: {
    type: 'string',
    format: 'color',
    default: '#4f7f45',
  },
  pot: {
    type: 'string',
    enum: ['ceramic', 'wicker', 'wood'],
    default: 'ceramic',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Of a ceramic pot',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A plant with large leaves in a pot: each seed grows in its own way',
  roles: ['plant'],
  tags: [],
} as const

export const options = {
  height: { type: 'number', minimum: 0.3, maximum: 1.8, multipleOf: 0.1, default: 1 },
  upright: { type: 'boolean', default: false, description: 'Short leaves grow along one upright stem' },
  leaves: { type: 'integer', minimum: 8, maximum: 30, default: 18 },
  broad: { type: 'number', minimum: 0.1, maximum: 0.7, multipleOf: 0.05, default: 0.45, description: 'A leaf: its width as a share of its length' },
  green: { type: 'string', format: 'color', default: '#4f7f45' },
  pot: { type: 'string', enum: ['ceramic', 'wicker', 'wood'], default: 'ceramic' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of a ceramic pot' },
} as const

export default function plant(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { height, leaves, broad, green } = set
  const wide = set.upright ? 0.06 + height * 0.2 : 0.11 + height * 0.2
  const high = 0.065 + height * 0.2
  const top = high * 0.86
  const long = (height - high) * (set.upright ? 0.29 : 0.5)
  // No stem goes through the pot.
  const rim = high + 0.01
  const leaf = (i: number) => {
    const degrees = (i * 137.5 + dice.between(\`turn \${i}\`, -12, 12)) % 360
    const turn = (degrees * Math.PI) / 180
    const up = (i + 0.5) / leaves
    const size = long * dice.between(\`size \${i}\`, 0.85, 1.05)
    const out = wide * (0.68 - up * 0.5)
    const tilt = (set.upright ? 78 - 62 * up ** 4 : 74 - up * 62) + dice.between(\`tilt \${i}\`, -7, 7)
    // The edges rise together at the stem and turn down at the tip.
    const edge = (side: number): [number, number, number][] =>
      [[0.02, 0, 0], [0.42, 0.07, 0.28], [0.48, 0.08, 0.56], [0.27, 0, 0.81], [0.01, -0.15, 0.98]]
        .map(([x, y, h]) => [side * x! * size * broad, y! * size, h! * size])
    const blade = part(\`leaf \${i + 1}\`, {
      shape: 'sheet', lines: [edge(-1), edge(1)], thick: 0.003, rotate: [tilt, 0, degrees], surface: green,
    })
    // Extend the last stem until the tilted leaf reaches the requested height.
    const last = i === leaves - 1
    const z = last ? height - box(blade).top : rim + (height - rim - size) * (0.25 + 0.75 * up)
    if (set.upright) return [
      last && part('stem', { shape: 'cylinder', size: [0.018, 0.018, z - top], at: [0, 0, top], top: 0.5, surface: green }),
      { ...blade, at: [0, 0, last ? z : rim + (height - rim - long * 1.06) * up] as [number, number, number] },
    ]
    return [
      part(\`stem \${i + 1}\`, {
        shape: 'tube', path: [[0, -wide * 0.08, top], [0, -out * 0.45, rim], [0, -out, z]],
        thick: 0.0015 + height * 0.008, bend: 0.025, top: 0.6, rotate: degrees, surface: green,
      }),
      { ...blade, at: [out * Math.sin(turn), -out * Math.cos(turn), z] as [number, number, number] },
    ]
  }
  return {
    name: 'Plant',
    parts: [
      part('pot', {
        shape: 'body', sections: [[0, wide * 0.72, wide * 0.72], [high * 0.6, wide * 0.94, wide * 0.94], [high, wide, wide]], sharp: true, hollow: wide * 0.036,
        surface: { ceramic: \`ceramic:\${set.accent}\`, wicker: 'wicker', wood: 'wood' }[set.pot],
      }),
      part('earth', { shape: 'cylinder', size: [wide * 0.86, wide * 0.86, 0.02], at: [0, 0, top - 0.02], surface: '#4a3a2c' }),
      Array.from({ length: leaves }, (_, i) => leaf(i)),
    ],
  }
}
`

export default text
