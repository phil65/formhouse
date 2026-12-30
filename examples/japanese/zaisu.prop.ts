import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A legless chair with a bent wooden back and a thick loose cushion',
  roles: ['armchair'],
  tags: ['japanese', 'wood', 'cloth'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.45, maximum: 0.75, multipleOf: 0.05, default: 0.6 },
  wood: { type: 'string', format: 'color', default: '#613722' },
  fabric: { type: 'string', format: 'color', default: '#344968' },
} as const

export default function zaisu(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width } = set
  const wood = 'wood:' + set.wood
  const x = width * 0.4
  return {
    name: 'Zaisu',
    parts: [
      part('seat', { shape: 'box', size: [width, 0.51, 0.034], round: 0.013, surface: wood }),
      part('pad', {
        shape: 'cushion',
        size: [width, 0.5, 0.095],
        at: [0, -0.021, 0.033],
        surface: 'fabric:' + set.fabric,
        rest: true,
      }),
      part('sides', {
        shape: 'tube',
        path: [
          [x, 0.16, 0.027],
          [x, 0.247, 0.058],
          [x, 0.286, 0.25],
          [x, 0.344, 0.5],
        ],
        thick: [0.052, 0.032],
        mirror: 'x',
        surface: wood,
      }),
      part('back', {
        shape: 'sheet',
        thick: 0.026,
        lines: [0.18, 0.32, 0.51].map((z) =>
          [-1, 0, 1].map((s): [number, number, number] => [
            s * x,
            0.233 + z * 0.21 + (s ? 0 : 0.055),
            z + (s ? 0 : 0.024),
          ]),
        ),
        surface: wood,
      }),
    ],
  }
}
