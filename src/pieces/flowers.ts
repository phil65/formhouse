/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  patchWidth: {
    type: 'number',
    minimum: 0.1,
    maximum: 8,
    multipleOf: 0.05,
    default: 1.2,
    description: 'Across the roots',
  },
  patchDepth: {
    type: 'number',
    minimum: 0.1,
    maximum: 8,
    multipleOf: 0.05,
    default: 0.8,
    description: 'Across the roots',
  },
  stemHeight: {
    type: 'number',
    minimum: 0.15,
    maximum: 1.5,
    multipleOf: 0.05,
    default: 0.55,
  },
  count: {
    type: 'integer',
    minimum: 3,
    maximum: 40,
    default: 19,
  },
  flowers: {
    type: 'string',
    enum: ['wild', 'lavender', 'stars', 'herbs'],
    default: 'wild',
  },
  bloom: {
    type: 'string',
    format: 'color',
    default: '#9d7fc0',
  },
  glowing: {
    type: 'boolean',
    default: false,
  },
}

const text: string = `import type { Dice, OptionsOf, P3, PartFields, Where } from 'formhouse/piece'

export const meta = {
  about: 'A patch of wild flowers, lavender, star flowers or leafy herbs with optional glowing blooms',
  roles: ['plant'],
  tags: ['garden'],
} as const

export const options = {
  patchWidth: { type: 'number', minimum: 0.1, maximum: 8, multipleOf: 0.05, default: 1.2, description: 'Across the roots' },
  patchDepth: { type: 'number', minimum: 0.1, maximum: 8, multipleOf: 0.05, default: 0.8, description: 'Across the roots' },
  stemHeight: { type: 'number', minimum: 0.15, maximum: 1.5, multipleOf: 0.05, default: 0.55 },
  count: { type: 'integer', minimum: 3, maximum: 40, default: 19 },
  flowers: { type: 'string', enum: ['wild', 'lavender', 'stars', 'herbs'], default: 'wild' },
  bloom: { type: 'string', format: 'color', default: '#9d7fc0' },
  glowing: { type: 'boolean', default: false },
} as const

function petal(length: number, width: number, pointed: boolean): PartFields {
  const x = length * (pointed ? 0.39 : 0.74)
  const tip = pointed ? width * 0.16 : width * 0.72
  const lift = length * 0.19
  return { shape: 'hull', points: [[0, 0, 0], [x, width, lift], [x, -width, lift], [length * 0.91, tip, lift],
    [length * 0.91, -tip, lift], [length, 0, lift * 0.84], [x, 0, lift * 1.45], [x, 0, -lift * 0.12]] }
}

export default function flowers(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { patchWidth, patchDepth, count, stemHeight, flowers, bloom, glowing } = set
  const herbs = flowers === 'herbs'
  const spike = flowers === 'lavender'
  const star = flowers === 'stars'
  const heart = arcPoints({ center: [0.5, 0.5], radius: 0.5, steps: 9 })
  const phase = dice.between('phase', 0, 1)
  const length = Math.min(0.17, stemHeight * 0.32, patchDepth * 0.6)
  const stems = Array.from({ length: count }, (_, i) => {
    const turn = dice.between('angle' + i, 0, 360)
    const h = stemHeight * dice.between('height' + i, 0.63, 1)
    const x = patchWidth * ((i + dice.between('row' + i, 0.1, 0.9)) / count - 0.5)
    const y = patchDepth * ((phase + i * 0.618 + dice.between('scatter' + i, 0, 0.16)) % 1 - 0.5)
    const lean = length * dice.between('lean' + i, 0.18, 0.81)
    const path: P3[] = [[0, 0, 0], [lean * 0.12, 0, h * dice.between('base' + i, 0.09, 0.29)], [lean * 0.5, 0, h * dice.between('node' + i, 0.48, 0.73)], [lean, 0, h]]
    const green = dice.pick('green' + i, spike ? ['#668572', '#74937d'] : ['#507d37', '#729943', '#799f53'])
    const size = length * (herbs ? 0.2 : star ? 0.54 : 0.37) * dice.between('size' + i, 0.8, 1)
    const color = spike || herbs || i % 3 === 0 ? bloom : dice.pick('petals' + i,
      star ? ['#ffcc6c', '#f593bc', '#82dbec'] : ['#fbf2da', '#ed7e64', '#ffd759'])
    const top = path[3]!
    const blade = petal(length, length * (herbs ? 0.36 : spike ? 0.095 : 0.22), true)
    const leaves = herbs ? 6 : 4
    return group('flower ' + i, { at: [x, y, 0], rotate: turn, parts: [
      part('stem', { shape: 'tube', path, sharp: true, thick: 0.003 + h * 0.009,
        profile: [[0, 0], [1, 0], [0.5, 1]], top: 0.62, surface: green }),
      part('base', { ...blade, at: path[1]!, rotate: [0, dice.between('rise' + i, -33, 2), 54], surface: green, repeat: { count: leaves, around: 'z', center: path[1]! } }),
      part('leaves', { ...blade, at: path[2]!, rotate: [0, -18, 11], surface: herbs ? '#97b957' : green,
        repeat: { count: herbs ? 5 : 2, around: 'z', center: path[2]! } }),
      spike ? part('spike', { shape: 'tube', sharp: true, surface: color, glow: glowing && 0.3,
        profile: [[0, 0.4], [0.35, 0], [1, 0.2], [0.87, 0.9], [0.21, 1]],
        path: Array.from({ length: 10 }, (_, j): P3 => [lean * (1 + j * 0.036), 0, h + length * j * 0.11]),
        widths: [0.1, 0.29, 0.15, 0.27, 0.14, 0.25, 0.13, 0.22, 0.14, 0.04].map(v => length * v) })
        : [
          part('petals', { ...petal(size, size * (star ? 0.39 : 0.28), star), surface: color, glow: glowing && 0.3,
            at: top, repeat: { count: star ? 5 : 8, around: 'z', center: top } }),
          part('heart', { shape: 'tube', profile: heart, sharp: true, at: top,
            path: [-0.06, 0.08, 0.21, 0.26].map(t => [0, 0, t * size]), widths: [0.42, 0.58, 0.45, 0.19].map(t => size * t),
            surface: star ? '#fff5c3' : '#da8a2c', glow: glowing && 0.3 }),
        ],
    ] })
  })
  const { left, right, front, back } = box(stems)
  return { name: 'Flowers', parts: group('patch', { parts: stems, at: [-(left + right) / 2, -(front + back) / 2, 0] }) }
}
`

export default text
