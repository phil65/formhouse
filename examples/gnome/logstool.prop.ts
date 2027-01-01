import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A piece of a log to sit on, with a branch as a back',
  roles: ['chair', 'stool'],
  tags: ['fairy-tale', 'forest', 'wood', 'rustic'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.3, maximum: 0.5, multipleOf: 0.01, default: 0.36 },
  moss: { type: 'boolean', default: true, description: 'A pad of moss on it' },
  fabric: { type: 'string', format: 'color', default: '#5f7f4a', description: 'Of the moss' },
} as const

export default function logstool(_: Where, dice: Dice, { width, moss, fabric }: OptionsOf<typeof options>) {
  const [x, y] = [width * 0.4 - 0.006, width * 0.36]
  const top = dice.between('top', 0.8, 0.88)
  return {
    name: 'Log stool',
    parts: [
      part('log', { shape: 'cylinder', size: [width, width, 0.42], at: [0, 0, 0], top: 0.95, surface: 'bark' }),
      part('cut', { shape: 'cylinder', size: [width * 0.9, width * 0.9, 0.012], at: [0, 0, 0.415], surface: 'wood:#d3ad78' }),
      moss && part('moss', { shape: 'cushion', size: [width * 0.86, width * 0.86, 0.06], at: [0, 0, 0.42], surface: `knit:${fabric}` }),
      part('branch', {
        shape: 'tube', path: [[-x, y, 0.25], [-x * 1.05, y + 0.03, 0.6], [0, y + 0.08, top], [x * 1.05, y + 0.03, 0.6], [x, y, 0.25]], thick: 0.04,
        surface: 'bark',
      }),
      [-0.4, 0.05, 0.45].map((side, i) =>
        part(`twig ${i + 1}`, {
          shape: 'tube', path: [[side * x, y, 0.38], [side * x * 1.2 + dice.between(`twig ${i}`, -0.02, 0.02), y + 0.05, 0.6], [side * x, y + 0.07, top - 0.05]],
          thick: 0.02, surface: 'bark',
        })),
    ],
  }
}
