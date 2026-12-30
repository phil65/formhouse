import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A round paper lamp on a ring of wood, with fine hoops of bamboo',
  roles: ['tablelamp'],
  tags: ['japanese', 'paper', 'wood', 'cosy'],
} as const

export const options = {
  height: { type: 'number', minimum: 0.25, maximum: 0.65, multipleOf: 0.05, default: 0.35 },
  wood: { type: 'string', format: 'color', default: '#513225' },
  paper: { type: 'string', format: 'color', default: '#ffd091' },
  lit: { type: 'boolean', default: true },
} as const

export default function paperlamp(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const h = set.height
  const wood = 'wood:' + set.wood
  const wide = h * 0.78
  const ribs = [0.52, 0.79, 0.92, 0.98, 1, 0.98, 0.92, 0.79, 0.52]
  return {
    name: 'Paper lamp',
    parts: [
      part('foot', { shape: 'cylinder', size: [h * 0.56, h * 0.56, h * 0.13], surface: wood }),
      part('paper', {
        shape: 'turned',
        size: [wide, wide, h * 0.82],
        at: [0, 0, h * 0.13],
        glow: set.lit,
        surface: set.paper,
        profile: ribs.map((r, i): [number, number] => [r, i / 8]),
      }),
      ribs.map((r, i) =>
        part('hoop ' + i, {
          shape: 'cylinder',
          size: [wide * r + 0.005, wide * r + 0.005, 0.005],
          at: [0, 0, h * (0.13 + (0.82 * i) / 8) - 0.0025],
          surface: 'wood:#af7840',
        }),
      ),
      part('rim', {
        shape: 'cylinder',
        size: [wide * 0.54, wide * 0.54, h * 0.05],
        at: [0, 0, h * 0.95],
        surface: wood,
      }),
    ],
  }
}
