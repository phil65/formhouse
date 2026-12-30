import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A standing andon with paper stretched over a frame of wood, and a handle above',
  roles: ['floorlamp'],
  tags: ['japanese', 'wood', 'paper', 'early-modern'],
} as const

export const options = {
  height: { type: 'number', minimum: 0.6, maximum: 1.6, multipleOf: 0.05, default: 1.05 },
  wood: { type: 'string', format: 'color', default: '#523225' },
  paper: { type: 'string', format: 'color', default: '#ffd091' },
  lit: { type: 'boolean', default: true },
} as const

export default function andon(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { height } = set
  const wood = 'wood:' + set.wood
  const w = height * 0.18 + 0.14
  const h = height - 0.26
  return {
    name: 'Andon',
    parts: [
      part('foot', { shape: 'box', size: [w + 0.04, w + 0.04, 0.046], surface: wood }),
      part('plinth', { shape: 'box', size: [w, w, 0.105], at: [0, 0, 0.045], surface: wood }),
      part('paper', {
        shape: 'box',
        size: [w - 0.018, w - 0.018, h],
        at: [0, 0, 0.15],
        surface: set.paper,
        glow: set.lit,
      }),
      part('frame', {
        shape: 'box',
        size: [0.025, 0.025, height - 0.15],
        at: [w / 2 - 0.01, w / 2 - 0.01, 0.045],
        mirror: 'xy',
        surface: wood,
      }),
      part('bands', {
        shape: 'box',
        size: [w + 0.008, w + 0.008, 0.016],
        at: [0, 0, 0.148],
        repeat: { count: 4, step: [0, 0, h / 3] },
        surface: wood,
      }),
      part('handle', {
        shape: 'tube',
        path: [
          [-w * 0.33, 0, height - 0.1],
          [-w * 0.33, 0, height - 0.012],
          [w * 0.33, 0, height - 0.012],
          [w * 0.33, 0, height - 0.1],
        ],
        bend: 0,
        thick: 0.024,
        surface: wood,
      }),
    ],
  }
}
