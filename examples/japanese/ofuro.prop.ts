import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A deep wooden soaking tub beside a slatted washing place with a stool and pail',
  roles: ['bathtub'],
  tags: ['japanese', 'wood'],
} as const

export const options = {
  length: { type: 'number', minimum: 1.5, maximum: 1.9, multipleOf: 0.1, default: 1.7, description: 'Overall length along the wall' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Dark wood for the rails and stool' },
  filled: { type: 'boolean', default: true, description: 'Water for soaking' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Folded washcloth' },
} as const

export default function ofuro(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { length } = set
  const w = length - 0.61
  const d = length < 1.7 ? 0.7 : 0.78
  const x = -0.305
  const stool = length / 2 - 0.29
  const wood = 'wood:' + set.wood
  const cedar = 'wood:#d9b37c'
  return {
    name: 'Ofuro', as: 'bathtub',
    parts: [
      part('bottom', { shape: 'box', size: [w, d, 0.08], at: [x, 0, 0], surface: cedar }),
      part('ends', { shape: 'box', size: [0.05, d, 0.66], at: [x - w / 2 + 0.025, 0, 0.08], repeat: { count: 2, step: [w - 0.05, 0, 0] }, surface: cedar, rest: true }),
      part('sides', { shape: 'box', size: [w - 0.1, 0.048, 0.66], at: [x, d / 2 - 0.024, 0.08], mirror: 'y', surface: 'planks:#d8b073', rest: true }),
      part('rails', { shape: 'box', size: [w, 0.013, 0.045], at: [x, d / 2 - 0.0065, 0.095], repeat: { count: 2, step: [0, 0, 0.51] }, surface: wood, mirror: 'y' }),
      set.filled && part('water', { shape: 'box', size: [w - 0.098, d - 0.094, 0.015], at: [x, 0, 0.622], surface: 'water:#75b5b2' }),
      part('slats', { shape: 'box', size: [0.61, d / 9 - 0.012, 0.046], at: [stool - 0.015, -4 * d / 9, 0], repeat: { count: 9, step: [0, d / 9, 0] }, surface: cedar, rest: true }),
      part('legs', { shape: 'box', size: [0.032, 0.22, 0.2], at: [stool - 0.132, -0.145, 0.046], repeat: { count: 2, step: [0.264, 0, 0] }, surface: wood }),
      part('seat', { shape: 'box', size: [0.36, 0.25, 0.04], at: [stool, -0.145, 0.246], round: 0.012, surface: wood, rest: true }),
      part('cloth', { shape: 'box', size: [0.12, 0.18, 0.037], at: [stool - 0.067, -0.15, 0.286], round: 0.012, surface: 'fabric:' + set.soft }),
      part('pail', { shape: 'body', sections: [[0, 0.22, 0.22], [0.16, 0.27, 0.27]], hollow: 0.014, at: [stool, 0.17, 0.046], surface: cedar }),
      part('hoop', { shape: 'ring', size: [0.27, 0.27, 0.016], thick: 0.01, at: [stool, 0.17, 0.16], surface: 'copper' }),
    ],
  }
}
