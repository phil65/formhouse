import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const options = {
  what: { type: 'string', enum: ['books', 'cup', 'bowl'], default: 'books' },
  accent: { type: 'string', format: 'color', default: '#c9854a' },
} as const

/** What lies on a table: a few centimetres each. */
export default function small(_: Where, dice: Dice, { what, accent }: OptionsOf<typeof options>) {
  if (what === 'cup') return { name: 'Cup', parts: cup(dice.pick('glaze', ['ceramic', `ceramic:${accent}`])) }
  if (what === 'bowl') return { name: 'Fruit', parts: bowl(dice) }
  let z = 0
  const parts = Array.from({ length: dice.whole('count', 1, 4) }, (_, i) => {
    const [wide, high] = [dice.between(`wide ${i}`, 0.15, 0.2), dice.between(`high ${i}`, 0.014, 0.032)]
    const turn = dice.between(`turn ${i}`, -14, 14)
    const cover = dice.pick(`cover ${i}`, ['#ece4d4', '#33424f', '#7f8c77', '#a8563f', accent])
    z += high
    return [
      part(`pages ${i}`, {
        shape: 'box',
        size: [wide - 0.008, 0.24, high],
        at: [0, 0, z - high],
        rotate: turn,
        surface: '#efe8d6',
      }),
      part(`cover ${i}`, {
        shape: 'box',
        size: [wide, 0.25, 0.003],
        at: [0, 0, z - 0.003],
        rotate: turn,
        surface: cover,
      }),
    ]
  })
  return { name: 'Books', parts }
}

const cup = (glaze: string) => [
  part('saucer', { shape: 'cylinder', size: [0.14, 0.14, 0.01], top: 1.15, surface: glaze }),
  part('cup', {
    shape: 'body',
    sections: [
      [0.008, 0.05, 0.05],
      [0.03, 0.075, 0.075],
      [0.075, 0.085, 0.085],
    ],
    hollow: 0.004,
    surface: glaze,
  }),
  part('coffee', { shape: 'cylinder', size: [0.074, 0.074, 0.003], at: [0, 0, 0.06], surface: '#4a2f1f' }),
]

const bowl = (dice: Dice) => [
  part('bowl', {
    shape: 'body',
    sections: [
      [0, 0.1, 0.1],
      [0.03, 0.2, 0.2],
      [0.08, 0.27, 0.27],
    ],
    hollow: 0.008,
    surface: 'wood:#8a5f3c',
  }),
  Array.from({ length: 5 }, (_, i) => {
    const angle = (i / 4) * 2 * Math.PI
    return part(`fruit ${i}`, {
      shape: 'sphere',
      size: [0.078, 0.078, 0.074],
      at: i < 4 ? [Math.cos(angle) * 0.062, Math.sin(angle) * 0.062, 0.03] : [0, 0, 0.075],
      surface: dice.pick(`fruit ${i}`, ['#d98a2b', '#c9472f', '#a9b04a']),
    })
  }),
]
