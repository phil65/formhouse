import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A chair from one bent sheet of wood with a narrow waist, on four slanting legs',
  roles: ['chair'],
  tags: ['midcentury', 'elegant', 'wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.38, maximum: 0.55, multipleOf: 0.01, default: 0.46 },
  height: { type: 'number', minimum: 0.75, maximum: 1.05, multipleOf: 0.05, default: 0.85, description: 'Of its back' },
  waist: { type: 'number', minimum: 0.3, maximum: 0.9, multipleOf: 0.05, default: 0.45, description: 'Between seat and back, as a share of its width' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  pad: { type: 'boolean', default: true, description: 'A cushion on the seat' },
  fabric: { type: 'string', format: 'color', default: '#6f8a80', description: 'Of that cushion' },
  cloth: { type: 'string', enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'], default: 'fabric' },
} as const

const SEAT = 0.44
type P3 = [number, number, number]

export default function shellchair(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, height, waist } = set
  const wood = `wood:${set.wood}`
  const up = (share: number) => SEAT + share * (height - SEAT)
  /** From the left edge to the right one; its edges are further to the front and higher than its middle. */
  const row = (share: number, y: number, z: number, front: number, high: number): P3[] =>
    [-1, -0.75, 0, 0.75, 1].map((x) => [(x * share * width) / 2, y - front * x ** 2, z + high * x ** 2])
  return {
    name: 'Shell chair',
    parts: [
      part('leg', {
        shape: 'tube', path: [[width * 0.27, 0.12, SEAT - 0.02], [width * 0.46, 0.22, 0]], thick: 0.034, top: 0.55, foot: true, mirror: 'xy', surface: wood,
      }),
      part('cross', { shape: 'box', size: [width * 0.62, 0.3, 0.025], at: [0, 0, SEAT - 0.032], round: 0.006, surface: wood }),
      part('shell', {
        shape: 'sheet', thick: 0.014, surface: wood,
        lines: [
          // Closer together towards the front edge, which is round and only a little lower.
          row(0.6, -0.235, SEAT - 0.012, -0.01, 0),
          row(0.78, -0.222, SEAT - 0.008, -0.012, 0.002),
          row(0.9, -0.185, SEAT - 0.004, -0.008, 0.005),
          row(0.96, -0.11, SEAT - 0.003, 0, 0.01),
          row(0.96, 0.02, SEAT - 0.005, 0, 0.014),
          row((0.94 + waist) / 2, 0.15, SEAT, 0, 0.015),
          row(waist, 0.215, up(0.16), 0.005, 0),
          row(waist + (1 - waist) * 0.55, 0.24, up(0.38), 0.02, 0),
          row(1, 0.27, up(0.7), 0.045, 0),
          row(0.86, 0.29, up(0.89), 0.035, -0.01),
          row(0.42, 0.3, up(1), 0.01, -0.005),
        ],
      }),
      set.pad &&
        part('pad', {
          shape: 'cushion', size: [width * 0.8, 0.31, 0.045], at: [0, -0.07, SEAT], rotate: dice.between('pad', -2, 2), surface: `${set.cloth}:${set.fabric}`,
        }),
    ],
  }
}
