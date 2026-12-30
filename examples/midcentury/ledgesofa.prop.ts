import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A long low sofa: thin cushions on a ledge of wood that goes on at one end, as a table',
  roles: ['sofa'],
  tags: ['midcentury', 'elegant', 'wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 1.3, maximum: 3, multipleOf: 0.1, default: 2.2, description: 'Of the whole ledge' },
  table: { type: 'string', enum: ['left', 'right', 'none'], default: 'right', description: 'Where the ledge is bare, as one sits on it; from 1.7 on' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  fabric: { type: 'string', format: 'color', default: '#6f8a80' },
  cloth: { type: 'string', enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'], default: 'fabric' },
  bolster: { type: 'boolean', default: true, description: 'A roll at each end that has no table' },
  pillows: { type: 'integer', minimum: 0, maximum: 3, default: 1 },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of the pillows' },
} as const

const LEDGE = 0.28
const SEAT = 0.43
const ROLL = 0.17

export default function ledgesofa(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, table } = set
  const wood = `wood:${set.wood}`
  const cover = `${set.cloth}:${set.fabric}`
  // Seen from the front, the left hand of who sits there is on the right.
  const bare = table === 'none' || width < 1.7 ? 0 : 0.46
  const side = table === 'left' ? 1 : -1
  const long = width - bare - 0.03
  const middle = (-side * bare) / 2
  const seats = Math.max(2, Math.round(long / 0.8))
  const wide = long / seats
  const rolls = [-1, 1].filter((end) => set.bolster && !(bare && end === side))
  // Seen from its end: thick below, thin above, leaning back.
  const wedge: [number, number][] = [[-0.1, 0], [0.13, 0], [0.21, 0.36], [0.12, 0.37]]
  return {
    name: 'Ledge sofa',
    parts: [
      part('leg', {
        shape: 'tube', path: [[width / 2 - 0.34, 0.2, LEDGE - 0.02], [width / 2 - 0.2, 0.33, 0]], thick: 0.05, top: 0.5, foot: true, mirror: 'xy', surface: wood,
      }),
      part('bearer', { shape: 'box', size: [0.05, 0.6, 0.045], at: [width / 2 - 0.33, 0, LEDGE - 0.08], mirror: 'x', surface: wood }),
      part('ledge', { shape: 'box', size: [width, 0.78, 0.035], at: [0, 0, LEDGE - 0.035], round: 0.01, surface: wood }),
      part('post', {
        shape: 'tube', path: [[long / 2 - 0.25, 0.36, LEDGE - 0.01], [long / 2 - 0.25, 0.45, 0.7]].map(([x, y, z]) => [x! + middle, y!, z!] as [number, number, number]),
        thick: 0.032, repeat: { count: 2, step: [0.5 - long, 0, 0] }, surface: wood,
      }),
      part('rail', { shape: 'box', size: [long, 0.022, 0.09], at: [middle, 0.413, 0.6], rotate: [-12, 0, 0], round: 0.008, surface: wood }),
      part('seat', { shape: 'box', size: [long, 0.74, SEAT - LEDGE], at: [middle, -0.01, LEDGE], round: 0.035, surface: cover }),
      part('back', {
        shape: 'outline', outline: wedge, thick: wide - 0.004, round: 0.025, at: [middle - long / 2 + wide / 2, 0.2, SEAT - 0.01], rotate: 90,
        repeat: { count: seats, step: [wide, 0, 0] }, surface: cover,
      }),
      rolls.map((end) =>
        part(`bolster ${end < 0 ? 'left' : 'right'}`, {
          shape: 'cylinder', size: [ROLL, ROLL, 0.47], at: [middle + end * (long / 2 - ROLL / 2), 0.12, SEAT + ROLL / 2 - 0.01], rotate: [90, 0, 0], surface: cover,
        })),
      Array.from({ length: set.pillows }, (_, i) => {
        const x = [0.3, -0.24, 0.02][i]! * long * -side
        return part(`pillow ${i + 1}`, {
          shape: 'cushion', size: [0.4, 0.12, 0.4], at: [middle + x, 0.04, SEAT - 0.01],
          rotate: [-20, 0, dice.between(`turn ${i}`, -8, 8)], surface: `fabric:${set.accent}`,
        })
      }),
    ],
  }
}
