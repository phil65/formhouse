import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A cotton mattress laid on the floor, with a folded quilt and one or two small buckwheat pillows',
  roles: ['bed'],
  tags: ['japanese', 'cloth', 'cosy'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.8, maximum: 2.14, multipleOf: 0.01, default: 1.07 },
  soft: { type: 'string', format: 'color', default: '#f0dfbf' },
  fabric: { type: 'string', format: 'color', default: '#344968' },
  accent: { type: 'string', format: 'color', default: '#ac5535' },
} as const

export default function futon(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { fabric, soft, accent } = set
  const width = set.width - 0.07
  const cotton = 'fabric:' + soft
  const cover = 'fabric:' + fabric
  const two = width >= 1.4
  const length = dice.between('quilt', 1.5, 1.62)
  return {
    name: 'Futon',
    parts: [
      part('mattress', { shape: 'cushion', size: [width, 2, 0.12], surface: cotton, rest: true }),
      part('quilt', {
        shape: 'cushion',
        size: [set.width, length, 0.16],
        at: [0, length / 2 - 1.03, 0.084],
        surface: cover,
        rest: true,
      }),
      part('fold', {
        shape: 'cushion',
        size: [width + 0.04, 0.29, 0.08],
        at: [0, length - 1.18, 0.192],
        surface: cotton,
      }),
      part('band', {
        shape: 'box',
        size: [width - 0.08, 0.23, 0.021],
        at: [0, -0.69, 0.23],
        round: 0.01,
        surface: 'stripes:' + accent,
      }),
      part('pillow', {
        shape: 'cushion',
        size: [two ? width * 0.39 : 0.54, 0.31, 0.15],
        at: [two ? width / 4 : 0, 0.754, 0.11],
        ...(two && { mirror: 'x' as const }),
        surface: cotton,
      }),
    ],
  }
}
