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
  leaves: { type: 'integer', minimum: 8, maximum: 30, default: 18 },
  broad: { type: 'number', minimum: 0.1, maximum: 0.7, multipleOf: 0.05, default: 0.45, description: 'A leaf: its width as a share of its length' },
  green: { type: 'string', format: 'color', default: '#4f7f45' },
  pot: { type: 'string', enum: ['ceramic', 'wicker', 'wood'], default: 'ceramic' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of a ceramic pot' },
} as const

export default function plant(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { height, leaves, broad, green } = set
  const wide = 0.16 + height * 0.16
  const high = 0.1 + height * 0.17
  const top = high * 0.86
  const long = 0.06 + height * 0.3
  // No stem goes through the pot.
  const rim = high + 0.01
  const leaf = (i: number) => {
    const degrees = (i * 137.5 + dice.between(\`turn \${i}\`, -12, 12)) % 360
    const turn = (degrees * Math.PI) / 180
    // The first ones hang out low, the last ones stand up in the middle.
    const up = (i + 0.5) / leaves
    const z = rim + (height - rim - long * 0.8) * (0.25 + 0.75 * up + dice.between(\`up \${i}\`, -0.06, 0.06))
    const out = wide * (0.8 - up * 0.65) + height * 0.04
    const [c, s] = [Math.cos(turn), Math.sin(turn)]
    const size = long * dice.between(\`size \${i}\`, 0.8, 1.1)
    const tilt = 58 - up * 44 + dice.between(\`tilt \${i}\`, -8, 8)
    return [
      part(\`stem \${i + 1}\`, {
        shape: 'tube', path: [[c * wide * 0.1, s * wide * 0.1, top - 0.02], [c * out * 0.4, s * out * 0.4, Math.max(rim, top + (z - top) * 0.6)], [c * out, s * out, z]],
        thick: 0.005 + height * 0.006, top: 0.6, surface: green,
      }),
      part(\`leaf \${i + 1}\`, {
        shape: 'outline', smooth: true, thick: 0.004, at: [c * out, s * out, z],
        outline: [[0, 0], [0.34, 0.22], [0.5, 0.5], [0.3, 0.8], [0, 1], [-0.3, 0.8], [-0.5, 0.5], [-0.34, 0.22]]
          .map(([x, y]): [number, number] => [x! * size * broad, y! * size]),
        rotate: [tilt, 0, degrees + 90], surface: green,
      }),
    ]
  }
  return {
    name: 'Plant',
    parts: [
      part('pot', {
        shape: 'body', sections: [[0, wide * 0.72, wide * 0.72], [high * 0.6, wide * 0.94, wide * 0.94], [high, wide, wide]], hollow: 0.012,
        surface: { ceramic: \`ceramic:\${set.accent}\`, wicker: 'wicker', wood: 'wood' }[set.pot],
      }),
      part('earth', { shape: 'cylinder', size: [wide * 0.9, wide * 0.9, 0.02], at: [0, 0, top - 0.02], surface: '#4a3a2c' }),
      Array.from({ length: leaves }, (_, i) => leaf(i)),
    ],
  }
}
`

export default text
