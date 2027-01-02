/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 0.6,
    maximum: 6.5,
    multipleOf: 0.05,
    default: 2,
  },
  potted: {
    type: 'boolean',
    default: true,
  },
  lanterns: {
    type: 'boolean',
    default: false,
  },
  green: {
    type: 'string',
    format: 'color',
    means: 'color',
    default: '#4f7f45',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Glaze and lantern trim',
  },
}

const text: string = `import type { Dice, OptionsOf, P3, PartFields, Where } from 'formhouse/piece'

export const meta = {
  about: 'A branching young tree in a ceramic pot or in the ground, with optional hanging lanterns',
  roles: ['plant'],
  tags: ['garden', 'fairy-tale'],
} as const

export const options = {
  height: { type: 'number', minimum: 0.6, maximum: 6.5, multipleOf: 0.05, default: 2 },
  potted: { type: 'boolean', default: true },
  lanterns: { type: 'boolean', default: false },
  green: { type: 'string', format: 'color', means: 'color', default: '#4f7f45' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Glaze and lantern trim' },
} as const

const crown: PartFields = { shape: 'turned', profile: [[0.35, 0], [0.8, 0.13], [1, 0.42],
  [0.94, 0.66], [0.69, 0.88], [0.25, 1]] }

export default function sapling(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { height: h, potted, green, accent, lanterns } = set
  const root = potted ? 0.17 * h : 0
  const pot = h * 0.28
  const bark = 'bark:#725036'
  const bend = dice.between('bend', -0.05, 0.05) * h
  const phase = dice.between('turn', 0, 6.28)
  const fork: P3 = [bend, 0, h * 0.44]
  const elbow: P3 = [-bend * 0.68, 0, h * 0.67]
  const tip: P3 = [0, 0, h * 0.89]
  const round = arcPoints({ center: [0.5, 0.5], radius: 0.5, steps: 9 })
  const branches = Array.from({ length: 10 }, (_, i) => {
    const top = i === 9
    const a = i * 2.4 + phase
    const start = i < 5 ? fork : elbow
    const r = dice.between('reach' + i, 0.19, 0.24) * h * (i < 5 ? 1 : 0.78)
    const x = r * Math.cos(a), y = r * Math.sin(a)
    const z = h * (i < 5 ? 0.57 : 0.75) + dice.between('lift' + i, 0, h * 0.06)
    const end: P3 = top ? tip : [x, y, z]
    const size = top ? h * 0.32 : h * dice.between('size' + i, 0.2, 0.29)
    const w = size * 0.5
    const drop = dice.between('drop' + i, 0.13, 0.19) * h
    const lamp = h * 0.076
    const shade = dice.pick('green' + i, ['#80a546', '#5f8c46', green])
    return [
      !top && part('branch ' + i, { shape: 'tube', surface: bark, sharp: true, profile: round, widths: [h * 0.026, h * 0.018, h * 0.009],
        path: [start, [x * 0.66, y * 0.66, z - h * 0.09], end] }),
      group('crown ' + i, { at: end, rotate: i * 137.5, parts: [
        part('heart', { ...crown, at: [0, 0, -w * 0.52], size: [size, size * 0.89, top ? 0.11 * h + w * 0.52 : size * 0.59], surface: green }),
        part('shoot', { ...crown, at: [w * 0.4, w * 0.24, -w * 0.03], size: [size * 0.64, size * 0.61, size * 0.34], surface: shade }),
        Array.from({ length: 5 }, (_, j) => {
          const key = i + '-' + j
          const t = dice.between('length' + key, 0.98, 1.39) * w
          const up = dice.between('rise' + key, -0.31, 0.34) * w
          return part('spray ' + j, { shape: 'hull', surface: j % 2 ? green : shade,
            rotate: j * 69, repeat: { count: 3, around: 'z' },
            points: [[w * 0.41, 0, up], [t * 0.73, w * 0.26, up], [t * 0.68, -w * 0.24, up],
              [t, -w * 0.14, up - w * 0.22], [t * 0.77, 0, up + w * 0.18], [w * 0.67, 0, up - w * 0.17]] })
        }),
      ] }),
      lanterns && i < 6 && group('lantern ' + i, { at: end, parts: [
        part('cord', { shape: 'tube', profile: round, path: [[0, 0, 0], [0, 0, -drop]], thick: h * 0.003, surface: '#593726' }),
        part('caps', { shape: 'cylinder', size: [lamp * 0.43, lamp * 0.43, lamp * 0.16],
          at: [0, 0, -drop - lamp], repeat: { count: 2, step: [0, 0, lamp * 0.91] }, surface: 'metal:' + accent }),
        part('light', { ...crown, size: [lamp * 0.77, lamp * 0.77, lamp * 0.93], at: [0, 0, -drop - lamp * 0.93],
          surface: dice.pick('color' + i, ['#ffd17f', '#ff9079', '#a8e4d3']), glow: true }),
      ] }),
    ]
  })
  return { name: 'Sapling', parts: [
    potted && [
      part('pot', { shape: 'turned', size: [pot, pot, root * 1.06], surface: 'ceramic:' + accent,
        profile: [[0.62, 0], [0.64, 0.1], [0.85, 0.46], [0.94, 0.81], [1, 0.84], [1, 1], [0.91, 1], [0.9, 0.89]] }),
      part('earth', { shape: 'cylinder', size: [pot * 0.9, pot * 0.9, root * 0.07], at: [0, 0, root * 0.93], surface: '#533a29' }),
    ],
    part('trunk', { shape: 'tube', path: [[0, 0, root], [-bend, h * 0.02, h * 0.29], fork, elbow, tip],
      widths: [h * 0.065, h * 0.05, h * 0.042, h * 0.03, h * 0.009], surface: bark, foot: true, profile: round }),
    branches,
  ] }
}
`

export default text
