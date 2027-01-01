import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A lounge chair: one upholstered shell that is seat, arms and back, on four slanting legs',
  roles: ['armchair'],
  tags: ['midcentury', 'elegant', 'wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.65, maximum: 1.16, multipleOf: 0.01, default: 0.86, description: 'Including the upholstery' },
  height: { type: 'number', minimum: 0.75, maximum: 1.125, multipleOf: 0.025, default: 0.975, description: 'Of its back' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Of its legs' },
  fabric: { type: 'string', format: 'color', default: '#6f8a80' },
  cloth: { type: 'string', enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'], default: 'fabric' },
  pillow: { type: 'boolean', default: true },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of the pillow' },
} as const

type P3 = [number, number, number]

export default function scoopchair(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const width = set.width - 0.06
  const height = set.height - 0.025
  const cover = `${set.cloth}:${set.fabric}`
  const up = (share: number) => 0.34 + share * (height - 0.34)
  /** From the left edge to the right one; its edges are further to the front and higher than its middle. */
  const row = (share: number, y: number, z: number, front: number, high: number): P3[] =>
    [-1, -0.75, 0, 0.75, 1].map((x) => [(x * share * width) / 2, y - front * x ** 2, z + high * x ** 2])
  return {
    name: 'Scoop chair',
    parts: [
      part('leg', {
        shape: 'tube', path: [[width * 0.22, 0.17, 0.32], [width * 0.4, 0.31, 0]], thick: 0.042, top: 0.5, foot: true, mirror: 'xy', surface: `wood:${set.wood}`,
      }),
      part('cross', { shape: 'box', size: [width * 0.52, 0.42, 0.035], at: [0, 0, 0.275], round: 0.012, surface: `wood:${set.wood}` }),
      part('shell', {
        shape: 'sheet', thick: 0.05, surface: cover,
        lines: [
          row(0.72, -0.37, 0.35, -0.03, 0.01),
          row(0.86, -0.22, 0.34, 0, 0.06),
          row(1, 0.02, 0.33, 0.1, 0.17),
          row(1, 0.24, up(0.12), 0.19, 0.19),
          row(0.92, 0.31, up(0.45), 0.17, 0.1),
          row(0.79, 0.35, up(0.76), 0.12, 0.01),
          row(0.6, 0.38, up(0.95), 0.06, -0.02),
          row(0.28, 0.39, up(1), 0.01, -0.005),
        ],
      }),
      part('seat', { shape: 'cushion', size: [width * 0.65, 0.5, 0.12], at: [0, -0.135, 0.367], rotate: dice.between('seat', -1.5, 1.5), surface: cover }),
      set.pillow &&
        part('pillow', {
          shape: 'cushion', size: [width * 0.52, 0.12, 0.28], at: [0, 0.13, 0.46], rotate: [-14, dice.between('pillow', -4, 4), 0], surface: `fabric:${set.accent}`,
        }),
    ],
  }
}
