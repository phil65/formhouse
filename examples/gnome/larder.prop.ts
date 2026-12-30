import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A cool hollow stump with stone shelves, an arched door and a crop of mushrooms',
  roles: ['fridge'],
  tags: ['fairy-tale', 'forest', 'wood'],
} as const

export const options = {
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Door boards' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Hinges' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Mushroom caps' },
} as const

export default function larder(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const door: Joint = { name: 'door', at: [0.225, -0.277, 0], turn: 88 }
  const metal = 'metal:' + set.metal
  return {
    name: 'Stump larder', as: 'fridge',
    parts: [
      part('trunk', { shape: 'body', sharp: true, square: 0.65, surface: 'bark',
        sections: [[0, 0.65, 0.63], [0.22, 0.6, 0.56], [1.32, 0.62, 0.56]],
        cut: [{ shape: 'box', size: [0.43, 0.6, 1.06], at: [0, -0.105, 0.13], round: 0.04 }] }),
      part('shelves', { shape: 'box', size: [0.44, 0.38, 0.038], at: [0, 0, 0.36], repeat: { count: 3, step: [0, 0, 0.25] }, surface: 'stone', rest: true }),
      part('door', { shape: 'outline', outline: [[-0.228, 0.11], [0.228, 0.11], [0.228, 1.196], [0.12, 1.26], [0, 1.286], [-0.12, 1.26], [-0.228, 1.196]],
        thick: 0.038, at: [0, -0.272, 0], surface: 'planks:' + set.wood, joint: door }),
      part('straps', { shape: 'box', size: [0.29, 0.017, 0.045], at: [0.092, -0.297, 0.22], repeat: { count: 2, step: [0, 0, 0.85] }, surface: metal, joint: door }),
      part('handle', { shape: 'sphere', size: [0.07, 0.05, 0.07], at: [-0.16, -0.3, 0.62], surface: 'brass', joint: door }),
      part('moss', { shape: 'body', sections: [[0, 0.64, 0.61], [0.045, 0.62, 0.59], [0.1, 0.42, 0.4]], at: [0, 0, 1.31], surface: 'grass:#66863d' }),
      [-1, 0, 1].map((s, i) => {
        const h = dice.between('stem ' + i, 0.085, 0.18)
        const x = s * 0.15
        const y = s ? 0 : 0.135
        return [
          part('stem ' + i, { shape: 'cylinder', size: [0.055, 0.055, h], top: 0.65, at: [x, y, 1.38], surface: '#edd9a6' }),
          part('cap ' + i, { shape: 'sphere', half: true, size: [0.17, 0.17, 0.14], at: [x, y, 1.38 + h], surface: 'dots:' + set.accent }),
        ]
      }),
    ],
  }
}
