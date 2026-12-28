import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const options = {
  width: {
    type: 'number',
    minimum: 0.65,
    maximum: 1.1,
    multipleOf: 0.05,
    default: 0.8,
    description: 'Metres, with its arms',
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Slim, a wing chair, or a wooden frame',
  },
  back: {
    type: 'number',
    minimum: 0.75,
    maximum: 1.15,
    multipleOf: 0.05,
    default: 0.85,
    description: 'How high its back goes up',
  },
  fabric: { type: 'string', format: 'color', default: '#b5654a' },
  cloth: { type: 'string', enum: ['fabric', 'velvet', 'leather'], default: 'fabric' },
  wood: { type: 'string', format: 'color', default: '#9a6f47' },
  accent: { type: 'string', format: 'color', default: '#d9b15a', description: 'Of the pillow' },
  pillow: { type: 'boolean', default: true },
} as const

export default function armchair(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, era, back, accent } = set
  const cover = `${set.cloth}:${set.fabric}`
  const wood = `wood:${set.wood}`
  const arm = era === 'classic' ? 0.14 : 0.07
  const seat = width - 2 * arm
  const seating = [
    part('seat', {
      shape: 'cushion',
      size: [seat - 0.01, 0.62, 0.17],
      at: [0, -0.05, 0.29],
      rotate: dice.between('seat', -1.5, 1.5),
      surface: cover,
    }),
    part('back', {
      shape: 'cushion',
      size: [seat - 0.01, 0.17, back - 0.4],
      at: [0, 0.24, 0.39],
      rotate: [-14, 0, 0],
      surface: cover,
    }),
  ]
  const pillow =
    set.pillow &&
    part('pillow', {
      shape: 'cushion',
      size: [0.38, 0.13, 0.36],
      at: [dice.between('pillow', -0.06, 0.06), 0.06, 0.43],
      rotate: [-24, dice.between('pillow tilt', -12, 12), dice.between('pillow turn', -12, 12)],
      surface: `fabric:${accent}`,
    })

  if (era === 'classic')
    return {
      name: 'Wing chair',
      parts: [
        part('foot', {
          shape: 'turned',
          size: [0.055, 0.055, 0.16],
          at: [width / 2 - 0.08, 0.3, 0],
          profile: [
            [0.45, 0],
            [1, 0.35],
            [0.6, 0.55],
            [1, 0.85],
            [1, 1],
          ],
          mirror: 'xy',
          surface: wood,
        }),
        part('base', { shape: 'box', size: [width - 0.04, 0.72, 0.17], at: [0, 0, 0.14], round: 0.03, surface: cover }),
        part('shell', {
          shape: 'box',
          size: [width - 0.08, 0.1, back - 0.17],
          at: [0, 0.33, 0.17],
          round: 0.045,
          rotate: [-9, 0, 0],
          surface: cover,
        }),
        part('arm', {
          shape: 'box',
          size: [arm - 0.03, 0.66, 0.3],
          at: [width / 2 - arm / 2, 0, 0.27],
          round: 0.05,
          mirror: 'x',
          surface: cover,
        }),
        part('roll', {
          shape: 'tube',
          path: [
            [width / 2 - arm / 2, -0.35, 0.57],
            [width / 2 - arm / 2, 0.3, 0.57],
          ],
          thick: arm,
          mirror: 'x',
          surface: cover,
        }),
        part('wing', {
          shape: 'outline',
          outline: [
            [0, 0],
            [0.24, 0.02],
            [0.26, 0.2],
            [0.16, back - 0.6],
            [0, back - 0.58],
          ],
          thick: 0.06,
          smooth: true,
          at: [width / 2 - 0.07, 0.4, 0.56],
          rotate: [0, 0, -90],
          mirror: 'x',
          surface: cover,
        }),
        seating,
        pillow,
      ],
    }

  const [front, rear] = [-0.34, 0.34]
  const x = width / 2 - 0.03
  const frame =
    era === 'rustic'
      ? [
          part('post', {
            shape: 'box',
            size: [0.055, 0.055, 0.6],
            at: [x, 0.33, 0],
            round: 0.01,
            mirror: 'xy',
            surface: wood,
          }),
          part('rest', {
            shape: 'box',
            size: [0.09, 0.78, 0.03],
            at: [x, 0, 0.6],
            round: 0.012,
            mirror: 'x',
            surface: wood,
          }),
          part('side', {
            shape: 'box',
            size: [0.025, 0.64, 0.09],
            at: [x, 0, 0.22],
            round: 0.008,
            mirror: 'x',
            surface: wood,
          }),
          ...[-1, 0, 1].map((i) =>
            part(`slat ${i + 2}`, {
              shape: 'box',
              size: [0.05, 0.02, back - 0.33],
              at: [i * seat * 0.3, 0.34, 0.28],
              rotate: [-12, 0, 0],
              round: 0.005,
              surface: wood,
            }),
          ),
          part('head', {
            shape: 'box',
            size: [width - 0.06, 0.03, 0.09],
            at: [0, 0.34 + (back - 0.42) * 0.21, back - 0.12],
            rotate: [-12, 0, 0],
            round: 0.01,
            surface: wood,
          }),
        ]
      : [
          part('front leg', {
            shape: 'tube',
            path: [
              [x, front, 0],
              [x, front + 0.03, 0.3],
              [x, front + 0.06, 0.58],
            ],
            thick: 0.034,
            mirror: 'x',
            surface: wood,
          }),
          part('back leg', {
            shape: 'tube',
            path: [
              [x, rear + 0.04, 0.008],
              [x, rear - 0.1, 0.3],
              [x, rear - 0.14, 0.57],
            ],
            thick: 0.034,
            mirror: 'x',
            surface: wood,
          }),
          part('rest', {
            shape: 'tube',
            path: [
              [x, front - 0.02, 0.585],
              [x, -0.05, 0.605],
              [x, rear - 0.06, 0.56],
            ],
            thick: [0.06, 0.026],
            mirror: 'x',
            surface: wood,
          }),
          part('side', {
            shape: 'tube',
            path: [
              [x, front + 0.03, 0.31],
              [x, rear - 0.08, 0.27],
            ],
            thick: 0.03,
            mirror: 'x',
            surface: wood,
          }),
        ]
  return {
    name: 'Armchair',
    parts: [
      frame,
      part('bar', {
        shape: 'box',
        size: [width - 0.06, 0.035, 0.05],
        at: [0, -0.28, 0.26],
        round: 0.008,
        surface: wood,
      }),
      part('bar back', {
        shape: 'box',
        size: [width - 0.06, 0.035, 0.05],
        at: [0, 0.25, 0.24],
        round: 0.008,
        surface: wood,
      }),
      seating,
      pillow,
    ],
  }
}
