import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Half a cask with iron bands, a bent copper spout and a wooden bridge for the soap',
  roles: ['bathtub'],
  tags: ['fairy-tale', 'wood', 'rustic'],
} as const

export const options = {
  length: { type: 'number', minimum: 1.5, maximum: 1.9, multipleOf: 0.1, default: 1.7, description: 'Overall length along the wall' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Cask staves' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Bands around the cask' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Soap and tap handle' },
  filled: { type: 'boolean', default: true, description: 'Water in the cask' },
} as const

export default function caskbath(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { length, accent } = set
  const w = length - 0.03
  const d = length < 1.7 ? 0.67 : 0.75
  const wood = 'wood:' + set.wood
  const x = w / 2 - 0.048
  const tray = -w * 0.28
  const tap: Joint = { name: 'tap', at: [x, 0, 0.7], turn: -80 }
  return {
    as: 'bathtub', name: 'Cask bath',
    parts: [
      part('staves', { shape: 'body', sharp: true, hollow: 0.046, surface: wood,
        sections: [[0, w * 0.82, d * 0.82], [0.23, w * 0.96, d * 0.96], [0.45, w, d], [0.55, w, d]] }),
      Array.from({ length: 28 }, (_, i) => {
        const a = i * Math.PI / 14
        const point = (r: number, z: number): [number, number, number] => [Math.cos(a) * r * w / 2, Math.sin(a) * r * d / 2, z]
        return part('seam ' + i, { shape: 'tube', thick: 0.007, sharp: true, surface: '#45281b',
          path: [point(0.82, 0.005), point(0.96, 0.23), point(1, 0.45), point(1, 0.55)] })
      }),
      [0.09, 0.44].map((z, i) => {
        const r = i ? 1 : 0.885
        return part('band ' + i, { shape: 'ring', size: [w * r + 0.023, d * r + 0.022, 0.048], at: [0, 0, z], thick: 0.032, surface: 'metal:' + set.metal })
      }),
      set.filled && part('water', { shape: 'cylinder', size: [w - 0.08, d - 0.08, 0.012], at: [0, 0, 0.405], surface: 'water:#659fa5' }),
      part('bridge', { shape: 'box', size: [0.18, d - 0.02, 0.03], at: [tray, 0, 0.55], surface: 'wood:#d2a062', rest: true }),
      part('soap', { shape: 'box', size: [0.09, 0.13, 0.052], round: 0.024, at: [tray, dice.between('soap', -0.15, 0.15), 0.58], surface: accent }),
      part('pipe', { shape: 'tube', path: [[x, 0, 0.47], [x, 0, 0.67], [x - 0.18, 0, 0.67], [x - 0.18, 0, 0.62]], thick: 0.046, bend: 0.035, surface: 'copper' }),
      part('tap', { shape: 'box', size: [0.038, 0.14, 0.035], at: [x, 0, 0.686], round: 0.01, surface: accent, joint: tap }),
    ],
  }
}
