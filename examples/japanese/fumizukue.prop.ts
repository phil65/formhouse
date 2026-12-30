import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A low writing desk with a roll of paper, inkstone and a bamboo brush',
  roles: ['desk'],
  tags: ['japanese', 'wood', 'paper', 'early-modern'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.8, maximum: 1.8, multipleOf: 0.1, default: 1.1 },
  depth: { type: 'number', minimum: 0.5, maximum: 0.8, multipleOf: 0.05, default: 0.6 },
  wood: { type: 'string', format: 'color', default: '#673724' },
  laid: { type: 'boolean', default: true },
} as const

export default function fumizukue(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, depth } = set
  const wood = 'wood:' + set.wood
  const paper = '#f6edce'
  const x = width / 2 - 0.12
  const y = depth / 2 - 0.08
  return {
    name: 'Writing desk',
    parts: [
      part('top', { shape: 'box', size: [width, depth, 0.038], at: [0, 0, 0.312], round: 0.008, surface: wood, rest: true }),
      part('ends', { shape: 'box', size: [0.048, depth - 0.16, 0.28], at: [x, 0, 0.032], mirror: 'x', surface: wood }),
      part('feet', { shape: 'box', size: [0.082, depth - 0.05, 0.032], at: [x, 0, 0], mirror: 'x', surface: wood }),
      part('rail', { shape: 'box', size: [2 * x, 0.026, 0.075], at: [0, y - 0.02, 0.17], surface: wood }),
      set.laid && [
        part('sheet', { shape: 'box', size: [0.39, 2 * y, 0.005], at: [-0.06, 0, 0.35], surface: paper }),
        part('roll', {
          shape: 'cylinder',
          size: [0.044, 0.044, 0.39],
          at: [-0.255, y, 0.372],
          rotate: [0, 90, 0],
          surface: paper,
        }),
        part('inkstone', {
          shape: 'box',
          size: [0.108, 0.19, 0.023],
          at: [x, 0.06, 0.35],
          round: 0.01,
          surface: '#393638',
        }),
        part('brush', {
          shape: 'tube',
          path: [
            [x - 0.08, -0.12, 0.357],
            [x + 0.07, -0.146, 0.357],
          ],
          thick: 0.014,
          surface: 'wood:#b48046',
        }),
        part('tip', {
          shape: 'tube',
          path: [
            [x - 0.08, -0.12, 0.357],
            [x - 0.122, -0.113, 0.357],
          ],
          thick: 0.014,
          top: 0.1,
          surface: '#242324',
        }),
      ],
    ],
  }
}
