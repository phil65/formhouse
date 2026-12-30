import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A low table for sitting on the floor, with a red lacquer line under the rim and tea for two',
  roles: ['table', 'coffeetable', 'desk'],
  tags: ['japanese', 'wood', 'cosy'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.4, maximum: 2.8, multipleOf: 0.05, default: 1.2 },
  depth: { type: 'number', minimum: 0.5, maximum: 1, multipleOf: 0.05, default: 0.75 },
  shape: { type: 'string', enum: ['oblong', 'round'], default: 'oblong' },
  wood: { type: 'string', format: 'color', default: '#593124' },
  laid: { type: 'boolean', default: true, description: 'Tea on tables at least 75 cm wide' },
} as const

export default function chabudai(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, laid } = set
  const round = set.shape === 'round'
  const depth = round ? width : set.depth
  const wood = 'wood:' + set.wood
  const x = round ? width * 0.27 : width / 2 - 0.1
  const y = round ? x : depth / 2 - 0.1
  const glaze = dice.pick('glaze', ['#627467', '#514134', '#344257'])
  const board = (name: string, inset: number, z: number, high: number, surface: string) =>
    part(name, {
      shape: round ? 'cylinder' : 'box',
      at: [0, 0, z],
      size: [width - inset, depth - inset, high],
      surface,
    })
  return {
    name: 'Chabudai',
    parts: [
      part('legs', { shape: 'box', at: [x, y, 0], size: [0.048, 0.048, 0.31], top: 1.55, mirror: 'xy', surface: wood }),
      board('apron', 0.16, 0.258, 0.048, wood),
      board('lip', 0.025, 0.306, 0.01, 'lacquer:#963426'),
      { ...board('top', 0, 0.316, 0.034, wood), rest: true },
      laid &&
        width >= 0.75 && [
          part('tray', { shape: 'cylinder', size: [0.41, 0.41, 0.015], at: [0, 0, 0.35], surface: 'lacquer:#321d1b' }),
          part('pot', {
            shape: 'turned',
            size: [0.15, 0.15, 0.117],
            at: [0, 0.052, 0.365],
            profile: [
              [0.56, 0],
              [1, 0.27],
              [1, 0.62],
              [0.65, 0.88],
              [0.68, 0.94],
              [0.18, 1],
            ],
            surface: 'iron',
          }),
          part('spout', {
            shape: 'tube',
            path: [
              [-0.058, 0.052, 0.41],
              [-0.11, 0.052, 0.463],
            ],
            thick: 0.043,
            top: 0.55,
            surface: 'iron',
          }),
          part('handle', {
            shape: 'tube',
            path: [
              [-0.06, 0.052, 0.445],
              [-0.055, 0.052, 0.52],
              [0, 0.052, 0.546],
              [0.055, 0.052, 0.52],
              [0.06, 0.052, 0.445],
            ],
            thick: 0.009,
            surface: wood,
          }),
          part('cups', {
            shape: 'cylinder',
            size: [0.066, 0.066, 0.066],
            top: 1.24,
            at: [0.085, -0.085, 0.365],
            mirror: 'x',
            surface: 'ceramic:' + glaze,
          }),
          part('tea', {
            shape: 'cylinder',
            size: [0.069, 0.069, 0.005],
            at: [0.085, -0.085, 0.427],
            mirror: 'x',
            surface: '#ac8731',
          }),
        ],
    ],
  }
}
