import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A small box beside a bed that hangs between two slim hoops: an open niche above a drawer, and nothing below',
  roles: ['nightstand'],
  tags: ['midcentury', 'elegant', 'wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.35, maximum: 0.6, multipleOf: 0.05, default: 0.5, description: 'With its hoops' },
  height: { type: 'number', minimum: 0.4, maximum: 0.7, multipleOf: 0.05, default: 0.5 },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Of hoops and knob' },
  book: { type: 'boolean', default: true, description: 'Something to read in the niche' },
} as const

const DEEP = 0.36
const BOARD = 0.016
const ROD = 0.016
type P3 = [number, number, number]

export default function hungbox(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, height } = set
  const [wood, metal] = [`wood:${set.wood}`, `metal:${set.metal}`]
  // The box is narrower than the hoops, by a gap on both sides.
  const wide = width - 0.07
  const high = Math.min(0.26, height * 0.46)
  const low = height - high
  const tall = (high - 3 * BOARD) * 0.55
  const shelf = low + BOARD + tall
  const drawer: Joint = { name: 'drawer', by: [0, -0.24, 0] }
  const box = (name: string, size: P3, at: P3, joint?: Joint) => part(name, { shape: 'box', size, at, surface: wood, ...(joint && { joint }) })
  const x = width / 2 - ROD / 2
  const [tray, deep, wall] = [wide - 2 * BOARD - 0.02, DEEP - 0.06, tall * 0.65]
  return {
    name: 'Hung box',
    parts: [
      // Wide on the floor, narrow above; a bar on the floor closes it.
      part('hoop', {
        shape: 'tube', closed: true, bend: 0.03, thick: ROD, mirror: 'x', surface: metal,
        path: [[x, -0.19, ROD / 2], [x, -0.1, height - 0.05], [x, 0.1, height - 0.05], [x, 0.19, ROD / 2]],
      }),
      part('pin', {
        shape: 'tube', path: [[x, -0.1, height - 0.05 - ROD], [wide / 2 - 0.005, -0.1, height - 0.05 - ROD]], thick: 0.012, mirror: 'xy', surface: metal,
      }),
      part('floor', { shape: 'box', size: [wide, DEEP, BOARD], at: [0, 0, low], round: 0.004, surface: wood }),
      part('top', { shape: 'box', size: [wide, DEEP, BOARD], at: [0, 0, height - BOARD], round: 0.004, surface: wood }),
      part('side', { shape: 'box', size: [BOARD, DEEP, high - 0.01], at: [wide / 2 - BOARD / 2, 0, low + 0.005], round: 0.004, mirror: 'x', surface: wood }),
      box('shelf', [wide - 0.02, DEEP - 0.02, BOARD], [0, 0.004, shelf]),
      box('back', [wide - 0.02, 0.01, high - 0.02], [0, DEEP / 2 - 0.012, low + 0.01]),
      box('drawer', [wide - 2 * BOARD - 0.006, 0.018, tall - 0.005], [0, -DEEP / 2 + 0.019, low + BOARD + 0.0025], drawer),
      // Behind its front, open at the top.
      box('tray 1', [tray, deep, 0.008], [0, 0.0, low + BOARD + 0.008], drawer),
      box('tray 2', [tray, 0.008, wall], [0, deep / 2 - 0.004, low + BOARD + 0.008], drawer),
      box('tray 3', [0.008, deep, wall], [-tray / 2, 0, low + BOARD + 0.008], drawer),
      box('tray 4', [0.008, deep, wall], [tray / 2, 0, low + BOARD + 0.008], drawer),
      part('knob', {
        shape: 'cylinder', size: [0.03, 0.03, 0.024], top: 1.35, at: [0, -DEEP / 2 + 0.011, low + BOARD + tall / 2], rotate: [90, 0, 0], surface: metal, joint: drawer,
      }),
      set.book &&
        part('book', {
          shape: 'box', size: [0.14, 0.2, 0.028], at: [-wide * 0.12, -0.03, shelf + BOARD], rotate: dice.between('book', -20, 20), round: 0.003,
          surface: dice.pick('cover', ['#33424f', '#8c4a3c', '#7f8c77', '#c9a35c']),
        }),
    ],
  }
}
