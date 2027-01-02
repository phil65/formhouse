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
    enum: ['none', 'sparse', 'full', 'overgrown'],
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

const text: string = `import type { Dice, OptionsOf, P3, Part, PartFields, PieceParts, Where } from 'formhouse/piece'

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
  vines: { type: 'string', enum: ['none', 'sparse', 'full', 'overgrown'], default: 'full' },
  lights: { type: 'boolean', default: true },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of the hanging flowers' },
} as const

const cloud: PartFields = { shape: 'turned', profile: [[0.35, 0], [0.76, 0.14], [0.96, 0.34],
  [1, 0.53], [0.89, 0.76], [0.58, 0.93], [0.2, 1]] }
// A single profile gives the hanging flowers their tiers.
const bunch: PartFields = { shape: 'turned', profile: [[0.08, 0], [0.35, 0.12], [0.27, 0.18], [0.55, 0.27],
  [0.45, 0.34], [0.73, 0.44], [0.6, 0.5], [0.91, 0.62], [0.8, 0.68], [1, 0.8], [0.89, 0.91], [0.48, 1]] }
/** Pointed at both ends, with a raised rib. */
const leaf = (long: number, wide: number): PartFields => {
  const [a, b] = [long / 2, wide / 2]
  return { shape: 'hull', points: [[-a, 0, 0], [-a * 0.35, b, 0.006], [a * 0.3, b * 0.8, 0.004], [a, 0, -0.01],
    [a * 0.3, -b * 0.8, 0.004], [-a * 0.35, -b, 0.006], [0, 0, wide * 0.17], [0, 0, -0.01]] }
}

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
    if (vines === 'overgrown') {
      parts.push(part('vine ' + s, { ...stem, thick: 0.045, top: 0.55, path: [
        [s * (x + 0.09), s * y, 0], [s * x, s * (y + 0.095), h * 0.37], [s * (x - 0.095), s * y, h * 0.68],
        [s * x, s * (y + 0.095), h], [s * (x - 0.12), s * y, h + 0.21], [0, s * y, h + 0.24], [-s * x, s * y, h + 0.23],
      ] }))
      continue
    }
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
        part('leaf', { ...leaf(0.2, 0.11), at: [0.072, 0, -0.016], rotate: [0, -22, 0],
          surface: i % 2 ? '#538044' : '#7b9942', repeat: { count: 5, around: 'z' } }),
        part('stem', { ...stem, path: [[0, 0, 0], [0, 0, -length]], thick: 0.012, top: 0.35 }),
        part('flower', { ...bunch, surface: set.accent, size: [0.16, 0.16, length], at: [0, 0, -length - 0.02] }),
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
          part('leaves', { ...leaf(0.35, 0.2), at: [0.112, 0, -0.02], rotate: [0, -24, 0],
            surface: i % 2 ? '#608743' : '#87a651', repeat: { count: 6, around: 'z' } }),
          i % 3 !== 1 && part('flowers', { ...cloud, size: [0.16, 0.15, 0.13], at: [0.062, 0, 0.035],
            surface: set.accent, repeat: { count: 3, around: 'z' } }),
        ] }))
      }
      parts.push(part('creeper ' + s, { ...stem, path: strand, bend: 0.094 }))
    }
  }
  if (vines === 'overgrown') parts.push(canopy(set, dice))
  return { name: 'Pergola', parts }
}

function canopy({ width, depth, eavesHeight: h, accent, rafters }: OptionsOf<typeof options>, dice: Dice) {
  const pitch = (width - 0.16) / (rafters - 1)
  const half = width / 2 - 0.08
  const spread = dice.between('spread', 0, 1)
  const count = Math.round(width * depth * 1.75)
  const ends = count + 2 * Math.round(width * 1.35)
  const sides = ends + 2 * Math.round(depth - 1)
  const parts: Part[] = []
  for (let i = 0; i < sides; i++) {
    // Unequal steps along both axes spread the crowns across the roof without rows.
    const side = i % 2 ? 1 : -1
    const outer = i >= count
    const size = dice.between('size' + i, 0.59, 1.04)
    const t = dice.between('edge' + i, 0.08, 0.92)
    const across = outer ? 2 * (Math.floor((i - count) / 2) + t) / (ends - count) : (spread + i * 0.754878) % 1
    const along = i >= ends ? 2 * (Math.floor((i - ends) / 2) + t) / (sides - ends) : (spread + i * 0.56984) % 1
    const x = i >= ends ? side * (width - size) / 2 : (across - 0.5) * (width - size)
    const y = i >= ends ? (along - 0.5) * (depth - 1.18) : outer ? side * (depth / 2 - size * 0.36)
      : (along - 0.5) * (depth - size * 0.8)
    const z = h + dice.between('rise' + i, 0.29, 0.45)
    const green = dice.pick('green' + i, ['#507642', '#729945', '#98b55e', '#608842'])
    const dx = x > 0 ? -0.19 : 0.19
    const dy = y > 0 ? 1 : -1
    const bloom = dice.between('bloom' + i, 0.35, 0.59)
    parts.push(
      part('crown ' + i, { ...cloud, surface: green, at: [x, y, z - size * 0.23], size: [size, size * 0.72, size * 0.51] }),
      part('shoot ' + i, { ...cloud, surface: i % 3 ? '#729345' : '#9bb65d',
        at: [x + dx, y - dy * 0.17, z - 0.17], size: [size * 0.58, size * 0.57, size * 0.4] }),
      part('blossom ' + i, { ...cloud, surface: accent, size: [bloom, bloom * 0.75, bloom * 0.65],
        at: [i >= ends ? side * (width - bloom) / 2 : x + dx * 0.8, y + dy * (size * 0.36 - bloom * 0.38),
          z + size * 0.14 - bloom * 0.19] }),
    )
    // Drop the flowers between rafters.
    const gap = Math.floor((x + half) / pitch)
    const u = pitch * (gap + 0.5) - half
    const length = dice.between('drop' + i, 0.47, outer ? 1.06 : 0.83)
    for (let j = 0; j < (outer && length > 0.7 ? 2 : 1); j++) {
      const drop = j ? length * 0.71 : length
      const w = Math.min(0.13 + drop * 0.073, pitch * 0.75)
      const offset = Math.max(0, (pitch - w - 0.065) / 2)
      const a = u + Math.max(-offset, Math.min(offset, x - u + 0.15 * j))
      const b = outer && i < ends ? side * (depth / 2 - 0.115 - j * 0.074) : y - j * 0.15
      const at: P3 = [a, b, z - drop]
      parts.push(part('cluster ' + i + '-' + j, { ...bunch, surface: accent, at, size: [w, w, drop] }))
    }
  }
  return parts
}
`

export default text
