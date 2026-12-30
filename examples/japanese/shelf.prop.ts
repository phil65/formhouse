import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Staggered shelves above a pair of sliding doors, with a glazed jar and a stack of bowls',
  roles: ['shelf'],
  tags: ['japanese', 'wood', 'elegant'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.6, maximum: 1.8, multipleOf: 0.1, default: 1.2 },
  height: { type: 'number', minimum: 1, maximum: 2.1, multipleOf: 0.1, default: 1.4 },
  wood: { type: 'string', format: 'color', default: '#593124' },
  soft: { type: 'string', format: 'color', default: '#ebdfbf' },
  accent: { type: 'string', format: 'color', default: '#47615b' },
} as const

export default function shelf(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, height } = set
  const wood = 'wood:' + set.wood
  const w = width / 2
  const h = height * 0.32
  const lower = height * 0.55
  const higher = height * 0.71
  return {
    name: 'Staggered shelves',
    parts: [
      part('sides', { shape: 'box', size: [0.029, 0.36, height], at: [w - 0.015, 0, 0], mirror: 'x', surface: wood }),
      part('back', { shape: 'box', size: [width - 0.06, 0.015, h], at: [0, 0.17, 0], surface: wood }),
      [0, h, height - 0.03].map((z, i) =>
        part('board ' + i, { shape: 'box', size: [width - 0.06, 0.36, 0.03], at: [0, 0, z], surface: wood, rest: i > 0 }),
      ),
      [-1, 1].map((s) => {
        const joint = { name: s === 1 ? 'right' : 'left', by: [-s * (w - 0.043), 0, 0] as [number, number, number] }
        const y = s === 1 ? -0.164 : -0.13
        return [
          part('door ' + s, {
            shape: 'box',
            size: [w - 0.023, 0.016, h - 0.032],
            at: [s * (w / 2 - 0.021), y, 0.031],
            surface: 'fabric:' + set.soft,
            joint,
          }),
          part('pull ' + s, {
            shape: 'cylinder',
            size: [0.048, 0.048, 0.008],
            at: [s * (w - 0.08), y - 0.008, h / 2],
            rotate: [90, 0, 0],
            surface: 'iron',
            joint,
          }),
        ]
      }),
      part('left', { shape: 'box', size: [w + 0.05, 0.33, 0.027], at: [0.055 - w / 2, 0, lower], surface: wood }),
      part('right', { shape: 'box', size: [w + 0.05, 0.33, 0.027], at: [w / 2 - 0.055, 0, higher], surface: wood }),
      part('bridge', { shape: 'box', size: [0.023, 0.33, higher - lower], at: [0, 0, lower], surface: wood }),
      part('jar', {
        shape: 'turned',
        size: [0.18, 0.18, 0.23],
        at: [-w / 2, 0, lower + 0.027],
        profile: [
          [0.56, 0],
          [0.94, 0.38],
          [1, 0.62],
          [0.9, 0.75],
          [0.39, 0.9],
          [0.4, 1],
        ],
        surface: 'ceramic:' + set.accent,
      }),
      part('bowls', {
        shape: 'cylinder',
        size: [0.1, 0.1, 0.055],
        top: 1.65,
        at: [w / 2, 0, higher + 0.027],
        repeat: { count: dice.whole('bowls', 2, 4), step: [0, 0, 0.023] },
        surface: 'ceramic:' + set.soft,
      }),
    ],
  }
}
