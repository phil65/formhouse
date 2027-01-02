/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.95,
    maximum: 2.3,
    default: 1.6,
  },
  stone: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#a8937a',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  lit: {
    type: 'boolean',
    default: true,
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A stone fireplace under an oak mantel with a hood and logs on the grate',
  roles: ['hearth'],
  tags: ['medieval', 'stone', 'rustic'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.95, maximum: 2.3, default: 1.6 },
  stone: { type: 'string', means: 'color', format: 'color', default: '#a8937a' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  lit: { type: 'boolean', default: true },
} as const

export default function hearth(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const w = set.width
  const stone = \`stone:\${set.stone}\`
  const wood = \`wood:\${set.wood}\`
  const high = Math.max(1.97, where.high - 0.01)
  return {
    name: 'Hearth',
    parts: [
      part('slab', { shape: 'box', size: [w, 0.69, 0.105], surface: stone, bevel: 0.015 }),
      part('soot', { shape: 'box', size: [w * 0.86, 0.1, 0.86], at: [0, 0.295, 0.1], surface: '#2e2522', material: 'brick' }),
      Array.from({ length: 4 }, (_, i) =>
        part('jamb ' + i, {
          shape: 'box',
          size: [w * 0.17, 0.51, 0.205],
          mirror: 'x',
          at: [w * 0.37, 0.09, 0.105 + i * 0.206],
          surface: stone,
          bevel: 0.01,
        }),
      ),
      part('lintel', {
        shape: 'box',
        size: [w * 0.93, 0.53, 0.19],
        at: [0, 0.08, 0.925],
        surface: stone,
        bevel: 0.012,
      }),
      part('mantel', { shape: 'box', size: [w, 0.65, 0.12], at: [0, 0.02, 1.11], surface: wood, round: 0.015, rest: true }),
      part('hood', {
        shape: 'outline',
        outline: [
          [-w * 0.43, 0],
          [w * 0.43, 0],
          [w * 0.2, 0.69],
          [-w * 0.2, 0.69],
        ],
        thick: 0.46,
        at: [0, 0.115, 1.23],
        surface: 'plaster:#ded0b3', material: 'brick',
      }),
      part('flue', {
        shape: 'box',
        size: [w * 0.4, 0.46, high - 1.91],
        at: [0, 0.115, 1.91],
        surface: 'plaster:#ded0b3', material: 'brick',
      }),
      part('iron', {
        shape: 'tube',
        path: [
          [w * 0.17, -0.23, 0.1],
          [w * 0.17, -0.23, 0.3],
          [w * 0.17, -0.2, 0.19],
          [w * 0.17, 0.17, 0.19],
          [w * 0.17, 0.17, 0.1],
        ],
        bend: 0.01,
        thick: 0.035,
        surface: 'metal:#333333',
        mirror: 'x',
      }),
      [-1, 1].map((i) =>
        part('log ' + i, {
          shape: 'tube',
          path: [
            [-w * 0.24, i * 0.08, 0.26],
            [w * 0.24, i * 0.08, 0.26],
          ],
          thick: 0.142,
          surface: 'wood:#513426',
        }),
      ),
      set.lit &&
        Array.from({ length: 9 }, (_, i) =>
          part('flame ' + i, {
            shape: 'turned',
            size: [w * 0.08, 0.1, dice.between('flame ' + i, 0.14, 0.45)],
            profile: [
              [0.35, 0],
              [1, 0.29],
              [0.35, 0.67],
              [0, 1],
            ],
            at: [(i - 4) * 0.05 * w, -0.075, 0.29],
            rotate: [0, dice.between('lean ' + i, -14, 14), 0],
            surface: i % 2 ? '#ffbf35' : '#ff6523',
          }),
        ),
    ],
  }
}
`

export default text
