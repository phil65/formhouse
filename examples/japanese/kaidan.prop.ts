import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A stepped chest for clothes, with deep drawers below the treads and cubbyholes at the tall end',
  roles: ['wardrobe', 'dresser'],
  tags: ['japanese', 'early-modern', 'wood', 'metal'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.8, maximum: 2.2, multipleOf: 0.1, default: 1.6 },
  wood: { type: 'string', format: 'color', default: '#784328' },
  metal: { type: 'string', format: 'color', default: '#272221' },
  up: { type: 'string', enum: ['left', 'right'], default: 'right' },
} as const

export default function kaidan(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width } = set
  const wood = 'wood:' + set.wood
  const iron = 'iron:' + set.metal
  const n = Math.round(width / 0.32)
  const w = width / n
  const rise = 0.26
  const sign = set.up === 'left' ? -1 : 1
  return {
    name: 'Kaidan tansu',
    parts: [
      part('plinth', { shape: 'box', size: [width, 0.54, 0.05], surface: wood }),
      Array.from({ length: n }, (_, i) => {
        const x = sign * ((i + 0.5) * w - width / 2)
        const h = (i + 1) * rise
        const open = i > 1
        const high = open ? 2 * rise : h
        const joint = { name: 'drawer ' + i, by: [0, -0.36, 0] as [number, number, number] }
        return [
          part('wall ' + i, {
            shape: 'box',
            size: [0.018, 0.5, h],
            at: [x - w / 2 + 0.01, 0, 0.05],
            repeat: { count: 2, step: [w - 0.02, 0, 0] },
            surface: wood,
          }),
          part('back ' + i, { shape: 'box', size: [w, 0.02, h], at: [x, 0.24, 0.05], surface: wood }),
          part('tread ' + i, { shape: 'box', size: [w, 0.56, 0.041], at: [x, 0, h + 0.009], surface: wood, rest: true }),
          part(joint.name, {
            shape: 'box',
            size: [w - 0.048, 0.48, high - 0.055],
            at: [x, -0.023, 0.05],
            surface: wood,
            joint,
            cut: [{ shape: 'box', size: [w - 0.084, 0.42, high], at: [x, -0.018, 0.074] }],
          }),
          part('plate ' + i, {
            shape: 'box',
            size: [0.142, 0.01, 0.043],
            at: [x, -0.267, high * 0.68 + 0.024],
            surface: iron,
            joint,
          }),
          part('pull ' + i, {
            shape: 'tube',
            thick: 0.014,
            surface: iron,
            joint,
            path: [
              [x - 0.06, -0.27, high * 0.68 + 0.04],
              [x, -0.307, high * 0.68],
              [x + 0.06, -0.27, high * 0.68 + 0.04],
            ],
          }),
          open &&
            Array.from({ length: i - 1 }, (_, k) =>
              part('shelf ' + i + '-' + k, {
                shape: 'box',
                size: [w - 0.04, 0.48, 0.034],
                at: [x, -0.01, high + rise * k + 0.016],
                surface: wood,
              }),
            ),
        ]
      }),
    ],
  }
}
