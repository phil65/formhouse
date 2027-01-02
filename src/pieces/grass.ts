/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.3,
    maximum: 4,
    multipleOf: 0.05,
    default: 0.9,
  },
  depth: {
    type: 'number',
    minimum: 0.2,
    maximum: 2,
    multipleOf: 0.05,
    default: 0.8,
  },
  height: {
    type: 'number',
    minimum: 0.3,
    maximum: 2.5,
    multipleOf: 0.05,
    default: 1.1,
  },
  grass: {
    type: 'string',
    enum: ['fountain', 'pampas', 'feather', 'reeds'],
    default: 'fountain',
  },
  green: {
    type: 'string',
    format: 'color',
    means: 'color',
    default: '#4f7f45',
  },
}

const text: string = `import type { Dice, OptionsOf, P2, P3, Part, Where } from 'formhouse/piece'

export const meta = {
  about: 'Clumps of arching grass with bottlebrush heads, silky awns, pampas plumes or brown reed heads',
  roles: ['plant'],
  tags: ['garden'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.3, maximum: 4, multipleOf: 0.05, default: 0.9 },
  depth: { type: 'number', minimum: 0.2, maximum: 2, multipleOf: 0.05, default: 0.8 },
  height: { type: 'number', minimum: 0.3, maximum: 2.5, multipleOf: 0.05, default: 1.1 },
  grass: { type: 'string', enum: ['fountain', 'pampas', 'feather', 'reeds'], default: 'fountain' },
  green: { type: 'string', format: 'color', means: 'color', default: '#4f7f45' },
} as const

const fold: P2[] = [[0, 0], [1, 0], [0.46, 1]]
const stalk: P2[] = [[0, 0.5], [0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1]]

export default function grass(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, depth, height, green, grass } = set
  const reed = grass === 'reeds'
  const plume = grass === 'pampas'
  const fine = grass === 'feather'
  const rows = depth > 1.15 ? 2 : 1
  const columns = Math.max(1, Math.round(width / 0.84))
  const count = columns * rows
  const blades = Math.min(60, Math.floor(246 / count))
  const heads = Math.min(fine ? 14 : 9, Math.floor(42 / count))
  const rx = width / (columns + 1)
  const ry = depth / (rows + 1)
  const round = arcPoints({ center: [0.5, 0.5], radius: 0.5, steps: 10 })
  const parts: Part[] = []
  for (let j = 0; j < count; j++) {
    const x = rx * (j % columns - (columns - 1) / 2)
    const y = ry * (Math.floor(j / columns) - (rows - 1) / 2)
    const high = height * (j ? dice.between('rise' + j, 0.78, 1) : 1)
    const phase = dice.between('turn' + j, 0, 6.28)
    const lean = dice.between('lean' + j, -0.19, 0.19)
    for (let i = 0; i < blades + heads; i++) {
      const key = j + '-' + i
      const flowering = i >= blades
      // The four longest arcs reach the edges. Short inner blades stay more upright.
      const edge = i < 4
      const a = edge ? i * Math.PI / 2 : phase + i * 2.4 + dice.between('angle' + key, -0.2, 0.2)
      const reach = edge ? 1 : dice.between('reach' + key, 0.22, flowering ? 0.67 : 0.96)
      const dx = rx * reach * Math.cos(a)
      const dy = ry * reach * Math.sin(a)
      const length = high * dice.between('length' + key, 0.72, 1)
      if (!flowering) {
        const h = length * (reed ? 0.87 : 0.76)
        const fall = (reed ? 0.36 : 0.75) * reach
        const path = Array.from({ length: 8 }, (_, k): P3 => {
          const t = k / 7
          const r = 0.13 + 0.87 * t * t
          return [x + dx * r + lean * rx * t * (1 - t), y + dy * r, h * t * (1.3 - (0.3 + fall) * t * t)]
        })
        const wide = Math.min(0.042, (fine ? 0.015 : reed ? 0.033 : 0.026) * height)
        parts.push(part('blade ' + key, { shape: 'tube', path, sharp: true, thick: [wide, wide * 0.28],
          profile: fold, widths: path.map((_, k) => Math.max(0.001, wide * (1 - 0.94 * (k / 7) ** 2))), surface: dice.pick('green' + key, [green, green, green, '#859a47', '#afae60']) }))
        continue
      }
      const h = i === blades ? high : length
      const start = plume ? 0.68 : fine ? 0.73 : 0.82
      const point = (t: number): P3 => [x + dx * (0.14 + 0.86 * t * t) + lean * rx * t, y + dy * t * t, h * t]
      const wide = Math.min(rx * 0.34, ry * 0.34, h * (plume ? 0.075 : fine ? 0.015 : 0.036))
      const brush = plume ? [0.16, 0.82, 0.94, 1, 0.87, 0.71, 0.5, 0.08]
        : reed ? [0.5, 1, 1, 1, 0.55] : [0.15, 0.76, 1, 0.85, 0.45, 0.04]
      if (plume) parts.push(part('spray ' + key, { shape: 'hull', surface: '#eee1c5',
        at: point(0.75), rotate: i * 41 % 360, repeat: { count: 7, around: 'z', center: point(0.75) },
        points: [[0, 0, 0], [wide * 0.6, wide * 0.21, h * 0.078], [wide * 0.6, -wide * 0.21, h * 0.078],
          [wide * 0.86, 0, h * 0.16], [wide * 0.34, 0, h * 0.12]] }))
      parts.push(
        part('stem ' + key, { shape: 'tube', path: [0, 0.28, 0.5, 0.67, start].map(point), sharp: true,
          profile: fold, widths: [1, 0.97, 0.9, 0.81, 0.75].map(v => v * Math.max(0.003, wide * (plume ? 0.14 : 0.26))), surface: reed ? green : '#b4aa61' }),
        part('head ' + key, { shape: 'tube', profile: fine ? stalk : round, sharp: true,
          path: brush.map((_, n) => point(start + (1 - start) * n / (brush.length - 1))),
          widths: brush.map(v => Math.max(0.001, wide * v)),
          surface: reed ? '#804727' : dice.pick('straw' + key, ['#ecd59f', '#d2ad71', '#f7e7c7']) }),
      )
    }
  }
  return { name: 'Tall grass', parts }
}
`

export default text
