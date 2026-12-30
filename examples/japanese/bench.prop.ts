import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'An indoor platform with loose cushions and a low rail across the back',
  roles: ['sofa', 'bench'],
  tags: ['japanese', 'wood', 'cloth'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.9, maximum: 3, multipleOf: 0.1, default: 1.8 },
  back: { type: 'boolean', default: true },
  wood: { type: 'string', format: 'color', default: '#613722' },
  fabric: { type: 'string', format: 'color', default: '#344968' },
  accent: { type: 'string', format: 'color', default: '#ac5535' },
} as const

export default function bench(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, back } = set
  const wood = 'wood:' + set.wood
  const n = Math.round(width / 0.59)
  const pitch = (width - 0.14) / n
  return {
    name: 'Low bench',
    parts: [
      part('ends', {
        shape: 'box',
        size: [0.07, 0.53, 0.16],
        at: [width / 2 - 0.15, 0, 0],
        mirror: 'x',
        surface: wood,
      }),
      part('rail', { shape: 'box', size: [width - 0.12, 0.07, 0.09], at: [0, 0, 0.045], surface: wood }),
      part('platform', { shape: 'box', size: [width, 0.69, 0.052], at: [0, 0, 0.16], round: 0.008, surface: wood }),
      part('pads', {
        shape: 'cushion',
        size: [pitch - 0.01, 0.57, 0.103],
        at: [((1 - n) * pitch) / 2, -0.03, 0.212],
        repeat: { count: n, step: [pitch, 0, 0] },
        surface: 'fabric:' + set.fabric,
        rest: true,
      }),
      back && [
        part('posts', {
          shape: 'box',
          size: [0.055, 0.055, 0.5],
          at: [width / 2 - 0.1, 0.31, 0.19],
          mirror: 'x',
          surface: wood,
        }),
        part('back', { shape: 'box', size: [width, 0.045, 0.14], at: [0, 0.295, 0.51], surface: wood }),
        part('bolster', {
          shape: 'cushion',
          size: [width - 0.28, 0.15, 0.27],
          at: [0, 0.158, 0.31],
          rotate: [-12, 0, 0],
          surface: dice.chance('plain', 0.6) ? 'fabric:' + set.fabric : 'stripes:' + set.accent,
        }),
      ],
    ],
  }
}
