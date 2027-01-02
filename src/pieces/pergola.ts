/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 2.4,
    maximum: 5,
    multipleOf: 0.1,
    default: 3.8,
  },
  depth: {
    type: 'number',
    minimum: 2,
    maximum: 4.5,
    multipleOf: 0.1,
    default: 3,
  },
  eavesHeight: {
    type: 'number',
    minimum: 2.2,
    maximum: 3,
    multipleOf: 0.05,
    default: 2.35,
  },
  rafters: {
    type: 'integer',
    minimum: 7,
    maximum: 17,
    default: 11,
  },
  vines: {
    type: 'string',
    enum: ['none', 'sparse', 'full'],
    default: 'full',
  },
  lights: {
    type: 'boolean',
    default: true,
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Of the hanging flowers',
  },
}

const text: string = `import type { Dice, OptionsOf, P3, Part, PieceParts, Where } from 'formhouse/piece'

export const meta = {
  about: 'A timber pergola with braced posts, climbing flowers and festoon lights',
  roles: ['shelter'],
  tags: ['garden', 'wood', 'mediterranean'],
} as const

export const options = {
  width: { type: 'number', minimum: 2.4, maximum: 5, multipleOf: 0.1, default: 3.8 },
  depth: { type: 'number', minimum: 2, maximum: 4.5, multipleOf: 0.1, default: 3 },
  eavesHeight: { type: 'number', minimum: 2.2, maximum: 3, multipleOf: 0.05, default: 2.35 },
  rafters: { type: 'integer', minimum: 7, maximum: 17, default: 11 },
  vines: { type: 'string', enum: ['none', 'sparse', 'full'], default: 'full' },
  lights: { type: 'boolean', default: true },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of the hanging flowers' },
} as const

export default function pergola(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, depth, eavesHeight: h, rafters, vines } = set
  const x = width / 2 - 0.27
  const y = depth / 2 - 0.27
  const wood = 'wood:' + set.wood
  const stem = { shape: 'tube', surface: 'bark:#655239', thick: 0.029 } as const
  const frame = { shape: 'box', surface: wood, round: 0.009 } as const
  const parts: (Part | PieceParts)[] = [
    part('post', { ...frame, size: [0.14, 0.14, h], at: [x, y, 0], mirror: 'xy' }),
    part('beam', { ...frame, size: [width, 0.14, 0.19], at: [0, y, h], mirror: 'y' }),
    part('tie', { ...frame, size: [0.11, 2 * y - 0.14, 0.16], at: [x, 0, h + 0.03], mirror: 'x' }),
    part('knee', { shape: 'tube', thick: [0.094, 0.094], surface: wood, mirror: 'xy',
      path: [[x - 0.04, y, h - 0.43], [x - 0.5, y, h + 0.03]] }),
    part('brace', { shape: 'tube', thick: [0.094, 0.094], surface: wood, mirror: 'xy',
      path: [[x, y - 0.04, h - 0.39], [x, y - 0.52, h + 0.09]] }),
    part('rafter', { shape: 'outline', thick: 0.064, rotate: 90, round: 0.006, surface: wood,
      outline: [[-depth / 2, 0.08], [-depth / 2 + 0.13, 0], [depth / 2 - 0.13, 0], [depth / 2, 0.08], [depth / 2, 0.15], [-depth / 2, 0.15]],
      at: [0.08 - width / 2, 0, h + 0.19], repeat: { count: rafters, step: [(width - 0.16) / (rafters - 1), 0, 0] } }),
  ]
  for (const s of [-1, 1]) {
    if (set.lights) {
      const path = Array.from({ length: 25 }, (_, i): P3 => {
        const t = i / 12 - 1
        const sag = Math.min(0.26, h - 2.08) * (1 - t * t)
        return [t * (x - 0.065), s * (y + 0.07 + sag * 0.24), h - 0.08 - sag]
      })
      parts.push(part('wire ' + s, { shape: 'tube', path, thick: 0.013, surface: '#292828' }))
      for (let i = 1; i < path.length; i += 2) {
        const [u, v, z] = path[i]!
        parts.push(part('socket ' + s + ' ' + i, { shape: 'cylinder', size: [0.036, 0.036, 0.055], at: [u, v, z - 0.05], surface: '#292828' }),
          part('bulb ' + s + ' ' + i, { shape: 'sphere', size: [0.083, 0.083, 0.095], at: [u, v, z - 0.14], glow: true, surface: '#ffcf79' }))
      }
    }
    if (vines === 'none') continue
    const full = vines === 'full'
    const n = Math.round(x * (full ? 6 : 3))
    const edge = s * (y + 0.098)
    const points = Array.from({ length: n + 1 }, (_, i): P3 => [
      s * x * (1 - (full ? 2 : 1) * i / n), edge, h + dice.between('vine' + s + i, 0.064, 0.186),
    ])
    const trail: P3[] = [[s * (x + 0.09), s * y, 0], [s * (x + 0.087), edge, 0.68],
      [s * (x - 0.06), edge, h - 0.83], [s * (x + 0.06), edge, h - 0.38], ...points]
    parts.push(part('vine ' + s, { ...stem, path: trail }))
    for (const [i, at] of trail.entries()) {
      if (!i) continue
      const length = dice.between('bloom' + i + s, 0.19, 0.4)
      // Each trailing spray opens out from the tip towards the stem.
      parts.push(group('spray ' + s + ' ' + i, { at, rotate: i * 121, parts: [
        part('leaf', { shape: 'sphere', size: [0.174, 0.094, 0.049], at: [0.072, 0, -0.016], rotate: [0, -22, 0],
          surface: i % 2 ? '#538044' : '#7b9942', repeat: { count: 5, around: 'z' } }),
        part('stem', { ...stem, path: [[0, 0, 0], [0, 0, -length]], thick: 0.012, top: 0.35 }),
        [0, 1, 2, 3].map(j => {
          const size = 0.112 - 0.019 * j
          return part('flower ' + j, { shape: 'sphere', surface: set.accent,
            size: [size, size * 0.72, length * 0.35], at: [size * 0.35, 0, -length * (0.36 + 0.22 * j)],
            repeat: { count: 4, around: 'z', step: [0, 0, -0.009] }, rotate: j * 30 })
        }),
      ] }))
    }
    if (full) {
      const along = Math.round(x * 6)
      const strand: P3[] = [[s * x, edge, points[0]![2]], [s * x, edge, h + 0.36]]
      for (let i = 0; i <= along; i++) {
        const reach = 0.6 + Math.cos(i * 0.95) * 0.29
        const at: P3 = [s * x * (1 - 2 * i / along), s * y * reach, h + 0.36]
        strand.push(at)
        parts.push(group('crown ' + s + ' ' + i, { at, rotate: 57 * i, parts: [
          part('leaves', { shape: 'sphere', size: [0.32, 0.175, 0.078], at: [0.112, 0, -0.02], rotate: [0, -24, 0],
            surface: i % 2 ? '#608743' : '#87a651', repeat: { count: 6, around: 'z' } }),
          i % 3 !== 1 && part('flowers', { shape: 'sphere', size: [0.145, 0.14, 0.138], at: [0.062, 0, 0.035],
            surface: set.accent, repeat: { count: 3, around: 'z' } }),
        ] }))
      }
      parts.push(part('creeper ' + s, { ...stem, path: strand, bend: 0.094 }))
    }
  }
  return { name: 'Pergola', parts }
}
`

export default text
