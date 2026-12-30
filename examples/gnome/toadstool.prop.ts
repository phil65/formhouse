import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A toadstool to sit on, with a leaf to lean on',
  roles: ['armchair'],
  tags: ['fairy-tale', 'forest', 'playful'],
} as const

export const options = {
  accent: { type: 'string', format: 'color', default: '#c9402f', description: 'Of the cap' },
  spots: { type: 'integer', minimum: 0, maximum: 14, default: 10 },
  leaf: { type: 'boolean', default: true },
} as const

export default function toadstool(_: Where, dice: Dice, { accent, spots, leaf }: OptionsOf<typeof options>) {
  // How high the cap is at this distance from its middle
  const cap = (r: number) => 0.3 + 0.16 * Math.sqrt(Math.max(0, 1 - (r / 0.34) ** 2))
  const stem = [[0, 0.34], [0.08, 0.24], [0.24, 0.2], [0.33, 0.26]]
  const dome = [[0, 0.68], [0.05, 0.66], [0.1, 0.54], [0.14, 0.34], [0.16, 0.08]]
  const round = (all: number[][]) => all.map(([z, wide]) => [z!, wide!, wide!])
  const half: [number, number][] = [[0.22, 0.14], [0.27, 0.36], [0.13, 0.56]]
  return {
    name: 'Toadstool',
    parts: [
      part('stem', { shape: 'body', sections: round(stem), surface: 'plaster:#efe4cc' }),
      part('gills', { shape: 'cylinder', size: [0.6, 0.6, 0.03], at: [0, 0, 0.285], top: 1.1, surface: '#e2cfa8' }),
      part('cap', { shape: 'body', at: [0, 0, 0.3], sections: round(dome), surface: `velvet:${accent}` }),
      Array.from({ length: spots }, (_, i) => {
        const [r, a] = [0.06 + 0.2 * ((i * 0.618) % 1), i * 2.4 + dice.between(`spot ${i}`, -0.3, 0.3)]
        const size = dice.between(`size ${i}`, 0.05, 0.09)
        return part(`spot ${i + 1}`, {
          shape: 'sphere', size: [size, size, 0.025], at: [Math.cos(a) * r, Math.sin(a) * r, cap(r) - 0.018], surface: '#f6efdf',
        })
      }),
      leaf && [
        part('stalk', { shape: 'tube', path: [[0, 0.27, 0], [0, 0.31, 0.3], [0, 0.3, 0.55]], thick: 0.03, surface: '#5a7a3c' }),
        part('leaf', {
          shape: 'outline', smooth: true, thick: 0.025, at: [0, 0.3, 0.38], rotate: [-12, 0, dice.between('leaf', -5, 5)], surface: 'fabric:#6f9446',
          outline: [[0, 0], ...half, [0, 0.66], ...half.toReversed().map(([x, z]): [number, number] => [-x, z])],
        }),
      ],
    ],
  }
}
