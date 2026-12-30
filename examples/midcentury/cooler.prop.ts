import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A two tone refrigerator with a curved nose, a chrome waist and lever latches',
  roles: ['fridge'],
  tags: ['midcentury', 'metal'],
} as const

export const options = {
  enamel: { type: 'string', format: 'color', default: '#599991', description: 'Lower door and sides' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Freezer door' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Latch catches and feet' },
} as const

export default function cooler(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const enamel = 'lacquer:' + set.enamel
  const metal = 'metal:' + set.metal
  const door = (name: string, bottom: number, height: number, surface: string, grip: number) => {
    const joint: Joint = { name, at: [0.31, -0.28, 0], turn: 90 }
    return [
      part(name, { shape: 'box', size: [0.638, 0.116, height], round: 0.054, at: [0, -0.224, bottom], surface, joint }),
      part(name + ' catch', { shape: 'box', size: [0.053, 0.041, 0.086], round: 0.012, at: [-0.219, -0.295, grip], surface: metal, joint }),
      part(name + ' latch', { shape: 'box', size: [0.235, 0.024, 0.032], round: 0.011, at: [-0.128, -0.313, grip + 0.028], surface: 'chrome', joint }),
    ]
  }
  return {
    name: 'Two tone fridge', as: 'fridge',
    parts: [
      part('feet', { shape: 'cylinder', size: [0.055, 0.055, 0.116], top: 1.5, at: [0.24, 0.19, 0], mirror: 'xy', surface: metal }),
      part('case', { shape: 'box', size: [0.65, 0.49, 1.574], round: 0.047, at: [0, 0.08, 0.1], surface: enamel, rest: true,
        cut: [{ shape: 'box', size: [0.55, 0.5, 1.43], at: [0, 0, 0.17] }] }),
      part('shelves', { shape: 'box', size: [0.56, 0.38, 0.019], at: [0, 0.055, 0.405], repeat: { count: 3, step: [0, 0, 0.26] }, surface: 'glass', rest: true }),
      part('shelf edges', { shape: 'box', size: [0.56, 0.018, 0.024], at: [0, -0.14, 0.404], repeat: { count: 3, step: [0, 0, 0.26] }, surface: 'chrome' }),
      part('waist', { shape: 'box', size: [0.646, 0.57, 0.024], at: [0, 0.014, 1.187], surface: 'chrome', rest: true }),
      part('bottles', { shape: 'turned', size: [0.079, 0.079, 0.206], profile: [[1, 0], [1, 0.67], [0.44, 0.83], [0.44, 1]],
        at: [-0.19, -0.04, 0.424], repeat: { count: 3, step: [0.097, 0, 0] }, surface: 'ceramic' }),
      door('door', 0.102, 1.084, enamel, 0.98),
      door('freezer', 1.212, 0.46, 'lacquer:' + set.soft, 1.32),
    ],
  }
}
