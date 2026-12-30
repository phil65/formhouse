import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A square floor cushion with a centre stitch and ties in the corners',
  roles: ['chair'],
  tags: ['japanese', 'cloth', 'cosy'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.44, maximum: 0.68, multipleOf: 0.01, default: 0.54 },
  fabric: { type: 'string', format: 'color', default: '#344968' },
  soft: { type: 'string', format: 'color', default: '#f0dfbf' },
} as const

export default function zabuton(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const w = set.width
  const a = w / 2 - 0.047
  return {
    name: 'Zabuton',
    parts: [
      part('pad', { shape: 'cushion', size: [w, w, 0.085], surface: 'fabric:' + set.fabric, rest: true }),
      part('piping', {
        shape: 'tube',
        thick: 0.006,
        closed: true,
        path: [
          [-a, -a, 0.042],
          [0, -w / 2, 0.042],
          [a, -a, 0.042],
          [w / 2, 0, 0.042],
          [a, a, 0.042],
          [0, w / 2, 0.042],
          [-a, a, 0.042],
          [-w / 2, 0, 0.042],
        ],
        surface: set.soft,
      }),
      part('ties', {
        shape: 'tube',
        path: [
          [a, a, 0.042],
          [a + 0.035, a + 0.022, 0.012],
        ],
        thick: 0.01,
        top: 1.6,
        mirror: 'xy',
        surface: set.soft,
      }),
      part('knot', { shape: 'sphere', size: [0.025, 0.025, 0.013], at: [0, 0, 0.077], surface: set.soft }),
    ],
  }
}
