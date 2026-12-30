import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A floor lamp that reaches over: a heavy foot at the back, a bow of metal, a dome at its end',
  roles: ['floorlamp'],
  tags: ['midcentury', 'elegant', 'metal'],
} as const

export const options = {
  height: { type: 'number', minimum: 1.4, maximum: 2.1, multipleOf: 0.05, default: 1.8 },
  reach: { type: 'number', minimum: 0.4, maximum: 1.3, multipleOf: 0.05, default: 0.8, description: 'From its foot to the light, to the front' },
  shade: { type: 'number', minimum: 0.24, maximum: 0.44, multipleOf: 0.02, default: 0.34, description: 'How wide the dome is' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Of the grip' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of the dome' },
} as const

type P3 = [number, number, number]

export default function arclamp(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { height, reach, shade } = set
  const metal = `metal:${set.metal}`
  // With its foot and its light the same way from the middle.
  const [back, front] = [reach / 2, -reach / 2]
  const straight = height * 0.5
  // Up to the top and a little down again.
  const bow = [0, 21, 42, 63, 84, 105, 126].map((degrees): P3 => {
    const a = (degrees * Math.PI) / 180
    return [0, back - ((1 - Math.cos(a)) / 1.588) * reach, straight + Math.sin(a) * (height - straight)]
  })
  const hang = bow.at(-1)![2]
  return {
    name: 'Arc lamp',
    parts: [
      part('foot', { shape: 'cylinder', size: [0.32, 0.32, 0.05], at: [0, back, 0], top: 0.94, surface: metal }),
      part('bow', { shape: 'tube', path: [[0, back, 0.03], [0, back, straight / 2], ...bow], thick: 0.022, surface: metal }),
      part('grip', { shape: 'cylinder', size: [0.036, 0.036, 0.26], at: [0, back, straight * 0.72], surface: `wood:${set.wood}` }),
      part('dome', { shape: 'sphere', half: true, hollow: 0.005, size: [shade, shade, shade * 0.52], at: [0, front, hang - shade * 0.5], surface: `metal:${set.accent}` }),
      part('bulb', { shape: 'sphere', size: [shade * 0.36, shade * 0.36, shade * 0.36], at: [0, front, hang - shade * 0.42], glow: true, surface: '#ffe2ad' }),
      part('socket', { shape: 'cylinder', size: [0.04, 0.04, shade * 0.2], at: [0, front, hang - shade * 0.14], surface: metal }),
    ],
  }
}
