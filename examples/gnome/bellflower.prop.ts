import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A bellflower that shines: a floor lamp',
  roles: ['floorlamp'],
  tags: ['fairy-tale', 'forest', 'playful'],
} as const

export const options = {
  height: { type: 'number', minimum: 1, maximum: 1.9, multipleOf: 0.05, default: 1.45 },
  accent: { type: 'string', format: 'color', default: '#c9402f', description: 'Of the flower' },
} as const

export default function bellflower(_: Where, dice: Dice, { height, accent }: OptionsOf<typeof options>) {
  const green = '#5a7a3c'
  const hang = dice.between('hang', 0.2, 0.26)
  const z = height - 0.42
  return {
    name: 'Bellflower lamp',
    parts: [
      part('stone', { shape: 'body', sections: [[0, 0.3, 0.27], [0.05, 0.32, 0.28], [0.1, 0.2, 0.18]], surface: 'stone' }),
      part('stalk', {
        shape: 'tube', path: [[0, 0.06, 0.05], [0.03, 0.09, height * 0.5], [0, 0.07, height * 0.88], [0, -0.05, height], [0, -hang, height - 0.09]], thick: 0.026,
        surface: green,
      }),
      part('bell', {
        shape: 'body', at: [0, -hang, z], hollow: 0.006, surface: `fabric:${accent}`,
        sections: [[0, 0.36, 0.36], [0.05, 0.27, 0.27], [0.16, 0.23, 0.23], [0.27, 0.13, 0.13], [0.33, 0.04, 0.04]],
      }),
      part('light', { shape: 'sphere', size: [0.1, 0.1, 0.12], at: [0, -hang, z + 0.05], glow: true, surface: '#ffe2ad' }),
      part('thread', { shape: 'cylinder', size: [0.008, 0.008, 0.18], at: [0, -hang, z + 0.15], surface: green }),
      [70, 200, 320].map((degrees, i) =>
        part(`leaf ${i + 1}`, {
          shape: 'outline', smooth: true, thick: 0.006, at: [0.01, 0.06, 0.08], rotate: [dice.between(`leaf ${i}`, 28, 42), 0, degrees], surface: green,
          outline: [[0, 0], [0.06, 0.15], [0.05, 0.32], [0, 0.46], [-0.05, 0.32], [-0.06, 0.15]],
        })),
    ],
  }
}
