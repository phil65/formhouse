/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 0.45,
    maximum: 1.25,
    default: 0.88,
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
  about: 'A wooden cask bound with four iron hoops, with a bung in the head',
  roles: ['barrel'],
  tags: ['rustic', 'wood', 'camp'],
} as const

export const options = {
  height: { type: 'number', minimum: 0.45, maximum: 1.25, default: 0.88 },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
} as const

export default function barrel(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const h = set.height
  const w = h * 0.74
  const wood = \`wood:\${set.wood}\`
  const turn = dice.between('bung', -0.18, 0.18)
  return {
    name: 'Barrel',
    parts: [
      part('staves', {
        shape: 'turned',
        profile: [
          [0.83, 0],
          [0.92, 0.17],
          [1, 0.46],
          [1, 0.54],
          [0.92, 0.83],
          [0.83, 1],
        ],
        size: [w, w, h],
        surface: wood,
        rest: true,
      }),
      Array.from({ length: 16 }, (_, i) => {
        const angle = (i * Math.PI) / 8
        const point = (r: number, z: number): [number, number, number] => [
          (Math.cos(angle) * r * w) / 2,
          (Math.sin(angle) * r * w) / 2,
          z * h,
        ]
        return part('joint ' + i, {
          shape: 'tube',
          path: [
            point(0.83, 0.006),
            point(0.92, 0.17),
            point(1, 0.46),
            point(1, 0.54),
            point(0.92, 0.83),
            point(0.83, 0.994),
          ],
          sharp: true,
          thick: 0.005,
          surface: '#593521',
        })
      }),
      [0.04, 0.25, 0.75, 0.96].map((z, i) => {
        const d = w * (i === 0 || i === 3 ? 0.889 : 0.969)
        return part('hoop ' + i, {
          shape: 'cylinder',
          size: [d, d, h * 0.05],
          at: [0, 0, (z - 0.025) * h],
          surface: \`metal:\${set.metal}\`,
        })
      }),
      part('rim', { shape: 'ring', size: [w * 0.81, w * 0.81, 0.02], at: [0, 0, h - 0.005], surface: wood }),
      part('bung', {
        shape: 'cylinder',
        size: [w * 0.09, w * 0.09, 0.012],
        at: [turn * w, 0.2 * w, h],
        surface: '#56351e',
      }),
    ],
  }
}
`

export default text
