import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A long low case high up on slanting legs: two sliding doors, one of slats, and drawers beside them',
  roles: ['dresser'],
  tags: ['midcentury', 'elegant', 'wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.5, maximum: 1.8, multipleOf: 0.1, default: 1.4, description: 'Only drawers up to 0.8' },
  height: { type: 'number', minimum: 0.6, maximum: 1.3, multipleOf: 0.05, default: 0.75 },
  rows: { type: 'integer', minimum: 2, maximum: 5, default: 3, description: 'Of drawers' },
  drawers: { type: 'string', enum: ['left', 'right'], default: 'right', description: 'Where they are, seen from the front' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Of the knobs' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of the smooth door' },
} as const

const DEEP = 0.45
const BOARD = 0.024
const FRONT = -DEEP / 2
type P3 = [number, number, number]

export default function longcase(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, height, rows } = set
  const wood = `wood:${set.wood}`
  const leg = Math.min(0.27, height * 0.33)
  const [low, high] = [leg + BOARD, height - leg - 2 * BOARD]
  const box = (name: string, size: P3, at: P3, joint?: Joint) => part(name, { shape: 'box', size, at, surface: wood, ...(joint && { joint }) })
  const knob = (name: string, x: number, y: number, z: number, joint: Joint) =>
    part(name, { shape: 'cylinder', size: [0.034, 0.034, 0.026], top: 1.35, at: [x, y, z], rotate: [90, 0, 0], surface: `metal:${set.metal}`, joint })

  // Built with the drawers on the right; `side` turns it round.
  const side = set.drawers === 'left' ? -1 : 1
  const inner = width - 2 * BOARD
  const doors = width > 0.85 ? inner * 0.62 : 0
  const chest = inner - (doors && doors + BOARD)
  const middle = side * (inner / 2 - chest / 2)

  // The lower ones are the higher ones.
  const share = (row: number) => 1 + row * 0.25
  const all = Array.from({ length: rows }, (_, row) => share(row)).reduce((sum, one) => sum + one, 0)
  let z = low + high
  const drawers = Array.from({ length: rows }, (_, row) => {
    const tall = (high * share(row)) / all
    z -= tall
    const joint: Joint = { name: `drawer ${row + 1}`, by: [0, -0.3, 0] }
    const [wide, deep, wall] = [chest - 0.03, DEEP - 0.08, tall * 0.65]
    return [
      row < rows - 1 && box(`runner ${row + 1}`, [chest, DEEP - 0.05, 0.008], [middle, 0.012, z - 0.004]),
      part(`drawer ${row + 1}`, {
        shape: 'box', size: [chest - 0.006, 0.02, tall - 0.008], at: [middle, FRONT + 0.03, z + 0.004], round: 0.003, surface: wood, joint,
      }),
      // Behind its front, open at the top.
      box(`tray ${row + 1}.1`, [wide, deep, 0.008], [middle, -0.004, z + 0.012], joint),
      box(`tray ${row + 1}.2`, [wide, 0.01, wall], [middle, deep / 2 - 0.004, z + 0.012], joint),
      box(`tray ${row + 1}.3`, [0.01, deep, wall], [middle - wide / 2, -0.004, z + 0.012], joint),
      box(`tray ${row + 1}.4`, [0.01, deep, wall], [middle + wide / 2, -0.004, z + 0.012], joint),
      (chest > 0.6 ? [-1, 1] : [0]).map((end) => knob(`knob ${row + 1}.${end + 2}`, middle + end * chest * 0.28, FRONT + 0.021, z + tall / 2, joint)),
    ]
  })

  const sliding = () => {
    const [from, wide] = [(-side * inner) / 2, doors / 2 + 0.01]
    const [near, far] = [from + (side * wide) / 2, from + side * (doors - wide / 2)]
    // The one of slats runs before the smooth one, each over the other.
    const slats: Joint = { name: 'slatted door', by: [side * (doors - wide), 0, 0] }
    const smooth: Joint = { name: 'smooth door', by: [-side * (doors - wide), 0, 0] }
    const count = Math.round(wide / 0.034)
    const step = wide / count
    return [
      box('wall', [BOARD, DEEP - 0.03, high], [from + side * (doors + BOARD / 2), 0.01, low]),
      box('shelf', [doors, DEEP - 0.09, 0.016], [from + (side * doors) / 2, 0.035, low + high * 0.48]),
      box('slats behind', [wide, 0.008, high - 0.004], [near, FRONT + 0.031, low + 0.002], slats),
      part('slat', {
        shape: 'box', size: [step - 0.012, 0.014, high - 0.004], at: [near - wide / 2 + step / 2, FRONT + 0.021, low + 0.002],
        repeat: { count, step: [step, 0, 0] }, surface: wood, joint: slats,
      }),
      part('smooth door', { shape: 'box', size: [wide, 0.014, high - 0.004], at: [far, FRONT + 0.047, low + 0.002], surface: set.accent, joint: smooth }),
      // Flat, so that the other door passes over it.
      part('pull', {
        shape: 'cylinder', size: [0.05, 0.05, 0.004], at: [far + side * (wide / 2 - 0.045), FRONT + 0.041, low + high / 2], rotate: [90, 0, 0],
        surface: `metal:${set.metal}`, joint: smooth,
      }),
    ]
  }

  return {
    name: 'Long case',
    parts: [
      part('leg', {
        shape: 'tube', path: [[width / 2 - 0.15, 0.12, leg - 0.02], [width / 2 - 0.05, 0.19, 0]], thick: 0.046, top: 0.5, foot: true, mirror: 'xy', surface: wood,
      }),
      part('bearer', { shape: 'box', size: [0.045, 0.34, 0.035], at: [width / 2 - 0.15, 0, leg - 0.035], mirror: 'x', surface: wood }),
      part('beam', { shape: 'box', size: [width - 0.3, 0.03, 0.035], at: [0, -0.12, leg - 0.035], mirror: 'y', surface: wood }),
      // A frame around the fronts, which are a little behind its edge.
      part('floor', { shape: 'box', size: [width, DEEP, BOARD], at: [0, 0, leg], round: 0.005, surface: wood }),
      part('top', { shape: 'box', size: [width, DEEP, BOARD], at: [0, 0, height - BOARD], round: 0.005, surface: wood }),
      part('side', { shape: 'box', size: [BOARD, DEEP, high + 0.01], at: [width / 2 - BOARD / 2, 0, low - 0.005], round: 0.005, mirror: 'x', surface: wood }),
      box('back', [inner + 0.01, 0.01, high + 0.01], [0, DEEP / 2 - 0.012, low - 0.005]),
      doors > 0 && sliding(),
      drawers,
    ],
  }
}
