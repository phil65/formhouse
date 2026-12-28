import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const options = {
  shape: {
    type: 'string',
    enum: ['round', 'oblong', 'pair'],
    default: 'oblong',
    description: 'pair: two round ones, one half over the other',
  },
  width: { type: 'number', minimum: 0.4, maximum: 1.4, multipleOf: 0.05, default: 1.1 },
  height: {
    type: 'number',
    minimum: 0.3,
    maximum: 0.65,
    multipleOf: 0.01,
    default: 0.4,
    description: 'A small high one stands beside a seat',
  },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern' },
  top: { type: 'string', enum: ['wood', 'marble', 'glass'], default: 'wood' },
  wood: { type: 'string', format: 'color', default: '#9a6f47' },
  accent: { type: 'string', format: 'color', default: '#c9854a', description: 'Of what is on it' },
  laid: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.5, description: 'How much is on it' },
} as const

export default function coffeetable(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { shape, width, height, era, accent, laid } = set
  const wood = `wood:${set.wood}`
  const top = set.top === 'wood' ? wood : set.top
  const deep = shape === 'oblong' ? Math.min(0.62, width * 0.55) : width
  const thick = era === 'rustic' ? 0.05 : 0.025
  const under = height - thick

  const board = (name: string, x: number, y: number, wide: number, z: number) =>
    shape === 'oblong'
      ? part(name, { shape: 'box', size: [wide, deep, thick], at: [x, y, z], round: 0.01, surface: top })
      : part(name, { shape: 'cylinder', size: [wide, wide, thick], at: [x, y, z], surface: top })
  const legs = (name: string, x: number, y: number, wide: number, z: number) => {
    const reach = shape === 'oblong' ? [wide / 2 - 0.07, deep / 2 - 0.07] : [wide * 0.28, wide * 0.28]
    return [-1, 1].flatMap((a) =>
      [-1, 1].map((b) => {
        const at = [x + a * reach[0]!, y + b * reach[1]!]
        const id = `${name} ${a < 0 ? 'left' : 'right'} ${b < 0 ? 'front' : 'back'}`
        if (era === 'modern')
          return part(id, {
            shape: 'tube',
            path: [
              [at[0]! + a * 0.03, at[1]! + b * 0.03, 0],
              [at[0]!, at[1]!, z],
            ],
            thick: 0.03,
            top: 1.3,
            surface: wood,
          })
        if (era === 'classic')
          return part(id, {
            shape: 'turned',
            size: [0.06, 0.06, z],
            at: [at[0]!, at[1]!, 0],
            profile: [
              [0.4, 0],
              [0.8, 0.12],
              [0.45, 0.25],
              [0.9, 0.6],
              [0.5, 0.68],
              [1, 0.76],
              [1, 1],
            ],
            surface: wood,
          })
        return part(id, { shape: 'box', size: [0.075, 0.075, z], at: [at[0]!, at[1]!, 0], round: 0.01, surface: wood })
      }),
    )
  }
  const rim =
    era !== 'modern' &&
    shape === 'oblong' &&
    part('rim', {
      shape: 'box',
      size: [width - 0.12, deep - 0.12, 0.07],
      at: [0, 0, under - 0.07],
      round: 0.005,
      surface: wood,
    })
  const second = shape === 'pair' ? width * 0.62 : 0
  const parts = [
    board('top', -second / 4, 0, width - second / 2, under),
    legs('leg', -second / 4, 0, width - second / 2, under + 0.004),
    rim,
    second > 0 && [
      board('low top', width / 2 - second / 2, -0.06, second, under - 0.09),
      legs('low leg', width / 2 - second / 2, -0.06, second, under - 0.086),
    ],
  ]

  // Each on a place of its own, seen from the middle; not all in rows, and never over the edge.
  const wide = width - second / 2
  const spots =
    shape === 'oblong'
      ? [
          [-0.3, 0.05],
          [0.28, -0.12],
          [0.02, 0.18],
          [0.36, 0.24],
        ]
      : [
          [-0.2, 0.1],
          [0.2, -0.12],
          [0.08, 0.26],
          [-0.12, -0.24],
        ]
  const things = wide < 0.6 ? ['cup', 'books'] : ['books', 'bowl', 'cup', 'cup']
  const count = Math.round(laid * things.length)
  const laidOut = things.slice(0, count).map((what, i) => {
    const [x, y] = spots[i]!
    const size = what === 'books' || what === 'bowl' ? 0.02 : 0.04
    // By what it is there for: the last ones go first when there is less.
    return put(wide < 0.6 ? ['cup', 'books'][i]! : ['books', 'middle', 'cup', 'last'][i]!, {
      from: 'small.prop.ts',
      options: { what, accent },
      at: [
        -second / 4 + x! * wide * (wide < 0.6 ? 0.8 : 1) + dice.between(`x ${i}`, -size, size),
        y! * deep + dice.between(`y ${i}`, -size, size),
        height,
      ],
      turn: dice.between(`turn ${i}`, -35, 35),
    })
  })
  return { name: 'Coffee table', parts: [...parts, laidOut] }
}
