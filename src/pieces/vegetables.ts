/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.8,
    maximum: 4,
    multipleOf: 0.05,
    default: 2.4,
  },
  depth: {
    type: 'number',
    minimum: 0.6,
    maximum: 2.6,
    multipleOf: 0.05,
    default: 1.2,
  },
  rimHeight: {
    type: 'number',
    minimum: 0.2,
    maximum: 0.75,
    multipleOf: 0.01,
    default: 0.4,
  },
  crop: {
    type: 'string',
    enum: ['mixed', 'lettuce', 'tomatoes', 'cabbages', 'sunflowers', 'herbs'],
    default: 'mixed',
  },
  shell: {
    type: 'string',
    means: 'material',
    enum: ['wood', 'metal', 'concrete'],
    default: 'wood',
  },
  finish: {
    look: 'wood',
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  snow: {
    type: 'boolean',
    default: false,
  },
}

const text: string = `import type { Dice, OptionsOf, P3, PartFields, Where } from 'formhouse/piece'

export const meta = {
  about: 'A raised bed of vegetables, herbs or sunflowers in rows, with snow in winter',
  roles: ['plant'],
  tags: ['garden'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.8, maximum: 4, multipleOf: 0.05, default: 2.4 },
  depth: { type: 'number', minimum: 0.6, maximum: 2.6, multipleOf: 0.05, default: 1.2 },
  rimHeight: { type: 'number', minimum: 0.2, maximum: 0.75, multipleOf: 0.01, default: 0.4 },
  crop: { type: 'string', enum: ['mixed', 'lettuce', 'tomatoes', 'cabbages', 'sunflowers', 'herbs'], default: 'mixed' },
  shell: { type: 'string', means: 'material', enum: ['wood', 'metal', 'concrete'], default: 'wood' },
  finish: { look: 'wood', type: 'string', format: 'color', default: '#b38a5e' },
  snow: { type: 'boolean', default: false },
} as const

function leaf(r: number, broad: number): PartFields {
  const w = r * broad
  return { shape: 'hull', points: [[0, 0, 0], [r * 0.43, w, r * 0.12], [r * 0.83, w * 0.77, 0],
    [r, 0, -r * 0.09], [r * 0.83, -w * 0.77, 0], [r * 0.43, -w, r * 0.12],
    [r * 0.57, 0, r * 0.24], [r * 0.53, 0, -r * 0.05]] }
}

export default function vegetables(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, depth, rimHeight, crop, snow, finish, shell } = set
  const cols = Math.min(7, Math.round(width / 0.42))
  const rows = Math.min(Math.floor(24 / cols), Math.round(depth / 0.42))
  const radius = Math.min(width / cols, depth / rows) * 0.43
  const round = arcPoints({ center: [0.5, 0.5], radius: 0.5, steps: 9 })
  const head = (r: number): PartFields => ({ shape: 'tube', profile: round, sharp: true,
    path: [0, 0.13, 0.45, 0.74, 0.9].map(v => [0, 0, r * v]), widths: [0.38, 0.79, 1, 0.85, 0.43].map(v => r * v) })
  const plants = Array.from({ length: rows * cols }, (_, i) => {
    const row = Math.floor(i / cols)
    const col = i % cols
    const x = width * ((col + 0.5) / cols - 0.5)
    const y = depth * ((row + 0.5) / rows - 0.5)
    const r = radius * dice.between('size' + i, 0.79, 1)
    const turn = dice.between('angle' + i, -23, 23)
    const kind = crop !== 'mixed' ? crop : row === rows - 1 && rows > 1 ? 'tomatoes' : col % 2 ? 'lettuce' : 'cabbages'
    const green = dice.pick('green' + i, ['#549346', '#63852e', '#769d49'])
    const purple = kind === 'cabbages' && i % 3 !== 2
    const at: P3 = [x, y, rimHeight - 0.032]
    const rosette = (name: string, size: number, up: number, tilt: number, surface: string, count: number) =>
      part(name, { ...leaf(size, 0.51), at: [0, 0, up], rotate: [0, -tilt, tilt], surface, repeat: { count, around: 'z' } })
    if (snow || kind === 'cabbages' || kind === 'lettuce') {
      const heart = kind === 'cabbages' ? r * 1.15 : r * 0.86
      return group('head ' + i, { at, rotate: turn, parts: [
        rosette('outer', r, 0, 24, purple ? '#755175' : green, 7),
        rosette('inner', r * 1.04, 0, 51, purple ? '#986991' : '#9aba51', 5),
        rosette('tips', r * 0.95, r * 0.24, 67, purple ? '#be80a5' : '#bfce6c', 5),
        part('heart', { ...head(heart), at: [0, 0, r * 0.09], surface: purple ? '#ad7e9f' : '#bfd876' }),
        snow && part('snow', { ...head(heart * 0.93), at: [0, 0, r * 0.51], surface: 'snow' }),
      ] })
    }
    const flower = kind === 'sunflowers'
    const tomato = kind === 'tomatoes'
    const h = (flower ? 1.12 : tomato ? 0.78 : 0.43) * dice.between('height' + i, 0.72, 1.15)
    const lean = r * dice.between('lean' + i, -0.22, 0.22)
    const stem: P3[] = [[0, 0, 0], [lean, 0, h * 0.3], [0, 0, h * 0.56], [-lean, 0, h * 0.8], [0, 0, h]]
    return group('plant ' + i, { at, rotate: turn, parts: [
      part('stem', { shape: 'tube', path: stem, sharp: true, profile: round, widths: [0.024, 0.02, 0.017, 0.014, 0.012], surface: green }),
      stem.slice(1, 4).map((center, j) => part('leaves ' + j, { ...leaf(r * 0.94, 0.35), at: center,
        surface: j === 1 ? '#81ac47' : green, rotate: [0, dice.between('tilt' + i + '-' + j, -31, 12), j * 135],
        repeat: { count: flower ? 2 : 5, around: 'z', center } })),
      tomato && [
        part('cane', { shape: 'tube', path: [[0, 0.018, 0], [0, 0.018, 0.9]], profile: round, thick: 0.024, surface: 'wood:#ab8356' }),
        stem.slice(1, 4).map(([a, b, z], j) => part('fruit ' + j, { ...head(0.081), at: [a, b - 0.034, z - 0.055],
          surface: j === 2 ? '#f08c2d' : '#da3823' })),
      ],
      flower && group('sun', { at: [0, 0, h], rotate: [67, 0, 0], parts: [
        part('rays', { ...leaf(r, 0.17), surface: '#ffc21a', repeat: { count: 15, around: 'z' } }),
        part('seeds', { ...head(r * 0.92), at: [0, 0, -r * 0.38], surface: '#663818' }),
      ] }),
      !flower && rosette('tip', r * 0.58, h, 37, '#9dbf55', 5),
    ] })
  })
  return { name: 'Raised vegetable bed', parts: [
    put('bed', { from: 'planter', at: [0, 0, 0], options: { width, depth, rimHeight, planting: 'empty', shell, finish } }),
    snow && part('blanket', { shape: 'box', size: [width - 0.04, depth - 0.04, 0.11],
      at: [0, 0, rimHeight - 0.03], round: 0.03, surface: 'snow' }),
    plants,
  ] }
}
`

export default text
