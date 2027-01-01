import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A bed of logs under a large leaf',
  roles: ['bed'],
  tags: ['fairy-tale', 'forest', 'wood', 'rustic'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.8, maximum: 2.27, multipleOf: 0.01, default: 1.67 },
  fabric: { type: 'string', format: 'color', default: '#5f7f4a', description: 'Of the leaf' },
  accent: { type: 'string', format: 'color', default: '#c9402f', description: 'Of the pillow' },
} as const

const LONG = 2

export default function leafbed(_: Where, dice: Dice, { width: outer, fabric, accent }: OptionsOf<typeof options>) {
  const width = outer - 0.27
  const x = width / 2 + 0.04
  const y = LONG / 2
  const green = `fabric:${fabric}`
  // A quarter of the way each: a leaf is as wide as the bed in its middle and ends in a tip at the foot.
  const half: [number, number][] = [[0.3, 0.02], [0.52, 0.3], [0.5, 0.62], [0.3, 0.88]]
  const leaf: [number, number][] = [[0, 0], ...half, [0, 1], ...half.toReversed().map(([side, share]): [number, number] => [-side, share])]
  const veins = [0.24, 0.42, 0.6, 0.76]
  return {
    name: 'Leaf bed',
    parts: [
      part('side', { shape: 'tube', path: [[x, -y, 0.2], [x + 0.02, 0, 0.21], [x, y, 0.2]], thick: 0.15, mirror: 'x', surface: 'bark' }),
      part('end', { shape: 'tube', path: [[-x, -y, 0.24], [x, -y, 0.24]], thick: 0.13, mirror: 'y', surface: 'bark' }),
      part('foot', { shape: 'cylinder', size: [0.16, 0.16, 0.36], at: [x, -y, 0], surface: 'bark', mirror: 'x' }),
      [-1, 0, 1].map((side) =>
        part(`post ${side + 2}`, {
          shape: 'tube', path: [[side * x, y, 0], [side * x * 0.98, y + 0.03, 0.6], [side * x * 0.9, y, side ? 0.95 : 1.15]], thick: side ? 0.11 : 0.08, top: 0.6,
          surface: 'bark',
        })),
      part('rail', {
        shape: 'tube', path: [[-x, y, 0.6], [0, y + 0.02, dice.between('rail', 0.66, 0.76)], [x, y, 0.6]], thick: 0.07, surface: 'bark',
      }),
      part('straw', { shape: 'cushion', size: [width, LONG - 0.08, 0.28], at: [0, 0, 0.2], surface: 'knit:#e3cd8c' }),
      part('pillow', {
        shape: 'cushion', size: [width * 0.62, 0.4, 0.17], at: [0, y - 0.3, 0.42], rotate: [8, 0, dice.between('pillow', -5, 5)], surface: `dots:${accent}`,
      }),
      part('leaf', {
        shape: 'outline', flat: true, smooth: true, thick: 0.05, at: [0, 0.35, 0.455], surface: green,
        outline: leaf.map(([side, share]): [number, number] => [side * (width + 0.12), -share * 1.4]),
      }),
      part('rib', { shape: 'tube', path: [[0, 0.42, 0.51], [0, -0.3, 0.51], [0, -1, 0.508]], thick: 0.03, top: 0.4, surface: '#8fae62' }),
      veins.map((share, i) =>
        part(`vein ${i + 1}`, {
          shape: 'tube', mirror: 'x', thick: 0.014, top: 0.4, surface: '#8fae62',
          path: [[0, 0.35 - share * 1.4, 0.508], [width * (0.42 - i * 0.05), 0.2 - share * 1.4, 0.508]],
        })),
    ],
  }
}
