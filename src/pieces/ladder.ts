/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 1.25,
    maximum: 2.4,
    default: 2,
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A leaning library ladder with flat steps and brass shoes',
  roles: ['ladder'],
  tags: ['wood', 'metal'],
} as const

export const options = {
  height: { type: 'number', minimum: 1.25, maximum: 2.4, default: 2 },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
} as const

export default function ladder(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const h = set.height
  const d = h * 0.24
  const wood = \`wood:\${set.wood}\`
  const count = Math.floor(h / 0.26)
  return {
    name: 'Library ladder',
    parts: [
      part('rail', {
        shape: 'tube',
        path: [
          [0.21, -d / 2, 0],
          [0.21, d / 2, h - 0.01],
        ],
        thick: [0.042, 0.072],
        foot: true,
        mirror: 'x',
        surface: wood,
      }),
      part('shoe', {
        shape: 'box',
        size: [0.05, 0.09, 0.07],
        at: [0.21, -d / 2 + 0.008, 0],
        mirror: 'x',
        surface: \`metal:\${set.metal}\`,
      }),
      Array.from({ length: count }, (_, i) => {
        const t = (i + 1) / (count + 1)
        return part('step ' + i, {
          shape: 'box',
          size: [0.41, 0.105, 0.029],
          at: [0, d * (t - 0.5), h * t],
          round: 0.004,
          surface: wood,
        })
      }),
    ],
  }
}
`

export default text
