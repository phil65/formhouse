/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  pads: {
    type: 'integer',
    minimum: 1,
    maximum: 24,
    default: 9,
  },
  diameter: {
    type: 'number',
    minimum: 0.16,
    maximum: 0.65,
    multipleOf: 0.01,
    default: 0.38,
    description: 'Of the largest pad',
  },
  spacing: {
    type: 'number',
    minimum: 0.9,
    maximum: 4,
    multipleOf: 0.1,
    default: 1.1,
    description: 'In pad diameters',
  },
  flowering: {
    type: 'boolean',
    default: true,
  },
  green: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#4f7f45',
  },
  bloom: {
    type: 'string',
    format: 'color',
    default: '#9d7fc0',
  },
}

const text: string = `import type { Dice, OptionsOf, PartFields, Where } from 'formhouse/piece'

export const meta = {
  about: 'A raft of notched lily pads with cupped water lilies and golden hearts',
  roles: ['plant'],
  tags: ['garden'],
} as const

export const options = {
  pads: { type: 'integer', minimum: 1, maximum: 24, default: 9 },
  diameter: { type: 'number', minimum: 0.16, maximum: 0.65, multipleOf: 0.01, default: 0.38, description: 'Of the largest pad' },
  spacing: { type: 'number', minimum: 0.9, maximum: 4, multipleOf: 0.1, default: 1.1, description: 'In pad diameters' },
  flowering: { type: 'boolean', default: true },
  green: { type: 'string', means: 'color', format: 'color', default: '#4f7f45' },
  bloom: { type: 'string', format: 'color', default: '#9d7fc0' },
} as const

function petals(long: number, tilt: number, surface: string, count: number): PartFields {
  const w = long * 0.32
  return { shape: 'hull', surface, rotate: [0, -tilt, tilt], repeat: { count, around: 'z' },
    points: [[0, 0, 0], [long * 0.29, w * 0.78, w * 0.35], [long * 0.64, w, w * 0.59],
      [long, 0, w * 0.74], [long * 0.64, -w, w * 0.59], [long * 0.29, -w * 0.78, w * 0.35],
      [long * 0.53, 0, -w * 0.11], [long * 0.32, 0, w * 0.22]] }
}

export default function lilies(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { pads, diameter, spacing, green, bloom } = set
  const phase = dice.between('turn', 0, 6.28)
  const raft = Array.from({ length: pads }, (_, i) => {
    const angle = phase + i * 2.4
    const radius = diameter * spacing * Math.sqrt(i ? i + 1.4 : 0) * 0.61
    const x = Math.cos(angle) * radius
    const y = Math.sin(angle) * radius
    const r = diameter * (i ? dice.between('size' + i, 0.32, 0.5) : 0.5)
    const open = dice.between('notch' + i, 7, 22)
    const long = r * 0.56
    const turn = dice.between('angle' + i, 0, 360)
    const high = r * 0.046
    return group('pad ' + i, { at: [x, y, 0], rotate: turn, parts: [
      part('leaf', { shape: 'outline', flat: true, thick: high,
        outline: [[0, 0], ...arcPoints({ radius: [r, r * 0.93], from: open, to: 360 - open, steps: 32 })],
        surface: i % 3 === 1 ? '#82a953' : green }),
      part('veins', { shape: 'hull', at: [0, 0, high], surface: '#97b65c', rotate: 36,
        points: [[0, 0, 0], [-r * 0.31, high * 0.34, 0], [-r * 0.31, -high * 0.34, 0],
          [-r * 0.82, 0, 0], [-r * 0.23, 0, high * 0.21]], repeat: { count: 6, around: 'z' } }),
      set.flowering && i % 3 === 0 && group('lily', { at: [-r * 0.14, 0, high], parts: [
        part('outer', petals(long, 9, bloom, 9)),
        part('middle', petals(long * 0.87, 30, '#fff3ee', 8)),
        part('inner', petals(long * 0.62, 49, bloom, 6)),
        part('heart', { shape: 'turned', profile: [[0.52, 0], [1, 0.56], [0.83, 0.9], [0.37, 1]],
          size: [long * 0.47, long * 0.47, long * 0.61], surface: '#f5bc32' }),
      ] }),
    ] })
  })
  const { left, right, front, back } = box(raft)
  return { name: 'Water lilies', parts: group('raft', { at: [-(left + right) / 2, -(front + back) / 2, 0], parts: raft }) }
}
`

export default text
