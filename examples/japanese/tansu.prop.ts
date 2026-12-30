import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A clothes chest with iron straps, round lock plates and drop handles, small enough for a bedside in two rows',
  roles: ['dresser', 'nightstand'],
  tags: ['japanese', 'early-modern', 'wood', 'metal'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.4, maximum: 1.8, multipleOf: 0.05, default: 0.5 },
  wood: { type: 'string', format: 'color', default: '#884727' },
  metal: { type: 'string', format: 'color', default: '#302d2b' },
  rows: { type: 'integer', minimum: 2, maximum: 4, default: 3 },
} as const

export default function tansu(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width } = set
  const small = width < 0.7
  const pitch = small ? 0.17 : 0.235
  const n = small ? 2 : set.rows
  const h = pitch * n + 0.08
  const wood = 'wood:' + set.wood
  const iron = 'iron:' + set.metal
  return {
    name: 'Tansu',
    parts: [
      part('ends', { shape: 'box', size: [0.03, 0.44, h], at: [width / 2 - 0.015, 0, 0], mirror: 'x', surface: wood }),
      part('back', { shape: 'box', size: [width - 0.06, 0.02, h], at: [0, 0.21, 0], surface: wood }),
      part('floor', { shape: 'box', size: [width - 0.06, 0.42, 0.04], at: [0, -0.01, 0], surface: wood }),
      part('top', { shape: 'box', size: [width - 0.06, 0.42, 0.04], at: [0, -0.01, h - 0.04], surface: wood, rest: true }),
      part('straps', {
        shape: 'box',
        size: [0.03, 0.01, h],
        at: [width / 2 - 0.015, -0.225, 0],
        mirror: 'x',
        surface: iron,
      }),
      part('corners', {
        shape: 'box',
        size: [0.105, 0.01, 0.031],
        at: [width / 2 - 0.06, -0.225, 0.005],
        mirror: 'x',
        repeat: { count: 2, step: [0, 0, h - 0.041] },
        surface: iron,
      }),
      Array.from({ length: n }, (_, i) => {
        const z = i * pitch + 0.045
        const joint = { name: 'drawer ' + i, by: [0, -0.29, 0] as [number, number, number] }
        const mid = z + pitch * 0.57
        return [
          part(joint.name, {
            shape: 'box',
            size: [width - 0.064, 0.028, pitch - 0.01],
            at: [0, -0.206, z],
            surface: wood,
            joint,
          }),
          part('tray ' + i, {
            shape: 'box',
            size: [width - 0.09, 0.37, pitch - 0.055],
            at: [0, -0.007, z + 0.01],
            surface: 'wood:#b58553',
            joint,
            cut: [{ shape: 'box', size: [width - 0.122, 0.34, pitch], at: [0, -0.007, z + 0.024] }],
          }),
          !small &&
            part('lock ' + i, {
              shape: 'cylinder',
              size: [0.108, 0.108, 0.01],
              at: [0, -0.22, mid],
              rotate: [90, 0, 0],
              surface: iron,
              joint,
            }),
          !small &&
            part('key ' + i, {
              shape: 'box',
              size: [0.013, 0.01, 0.026],
              at: [0, -0.232, mid - 0.01],
              surface: 'brass',
              joint,
            }),
          (small ? [0] : [-1, 1]).map((s) => {
            const x = width * 0.268 * s
            return part('pull ' + i + '-' + s, {
              shape: 'tube',
              thick: 0.015,
              joint,
              surface: iron,
              path: [
                [x - 0.07, -0.217, mid],
                [x - 0.07, -0.247, mid],
                [x, -0.254, mid - 0.045],
                [x + 0.07, -0.247, mid],
                [x + 0.07, -0.217, mid],
              ],
            })
          }),
        ]
      }),
    ],
  }
}
