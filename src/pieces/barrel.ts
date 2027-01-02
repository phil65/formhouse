/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 0.45,
    maximum: 1.25,
    default: 0.88,
  },
  support: {
    type: 'string',
    enum: ['upright', 'lying', 'cradle'],
    default: 'upright',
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
  about: 'A hooped wooden cask standing upright, lying on its side or resting in a timber cradle',
  roles: ['barrel'],
  tags: ['rustic', 'wood', 'camp'],
} as const

export const options = {
  height: { type: 'number', minimum: 0.45, maximum: 1.25, default: 0.88 },
  support: { type: 'string', enum: ['upright', 'lying', 'cradle'], default: 'upright' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
} as const

export default function barrel(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { height, support } = set
  const upright = support === 'upright'
  const cradle = support === 'cradle'
  // On its side the stave joints add half their thickness above and below.
  const w = upright ? height * 0.74 : height * (cradle ? 0.84 : 1) - 0.005
  const h = upright ? height : w / (cradle ? 0.96 : 0.8)
  const wood = \`wood:\${set.wood}\`
  const turn = dice.between('bung', -0.18, 0.18)
  const cask = [
    part('staves', {
      shape: 'turned',
      profile: [[0.83, 0], [0.92, 0.17], [1, 0.46], [1, 0.54], [0.92, 0.83], [0.83, 1]],
      size: [w, w, h],
      surface: wood,
      rest: upright,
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
  ]
  if (upright) return { name: 'Barrel', parts: cask }
  const axis = height - w / 2 - 0.0025
  const seat = arcPoints({ center: [0, axis], radius: w * 0.969 / 2, from: -45, to: -135, steps: 24 })
  return {
    name: 'Barrel',
    parts: [
      group('cask', { parts: cask, rotate: [90, 0, 0], at: [0, h / 2, axis] }),
      cradle && [
        part('saddle', {
          shape: 'outline', thick: h * 0.05, at: [0, h / 4, 0], mirror: 'y', surface: wood,
          outline: [[-w * 0.45, 0], [w * 0.45, 0], [w * 0.45, seat[0]![1]], ...seat, [-w * 0.45, seat[0]![1]]],
        }),
        part('rail', {
          shape: 'box', size: [w * 0.09, h * 0.45, w * 0.11], at: [w * 0.32, 0, w * 0.048],
          mirror: 'x', round: 0.004, surface: wood,
        }),
        part('peg', {
          shape: 'cylinder', size: [w * 0.045, w * 0.045, 0.009], at: [w * 0.32, -h * 0.275, w * 0.103],
          rotate: [90, 0, 0], mirror: 'xy', surface: 'metal:' + set.metal,
        }),
      ],
    ],
  }
}
`

export default text
