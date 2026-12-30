import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A tall case on slanting legs: doors with slats, and from 1.2 on beside them a column with a cupboard, an open niche and drawers',
  roles: ['wardrobe'],
  tags: ['midcentury', 'elegant', 'wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.6, maximum: 3, multipleOf: 0.1, default: 1.6, description: 'With the column from 1.2 on' },
  height: { type: 'number', minimum: 1.7, maximum: 2.4, multipleOf: 0.05, default: 2 },
  column: { type: 'string', enum: ['left', 'right'], default: 'right', description: 'Where it is, seen from the front' },
  mirror: { type: 'boolean', default: false, description: 'On one door' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Of handles and knobs' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of the back of the niche' },
} as const

const DEEP = 0.56
const BOARD = 0.026
const LEG = 0.24
const FRONT = -DEEP / 2
type P2 = [number, number]
type P3 = [number, number, number]

export default function tallcase(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, height } = set
  const [wood, metal] = [`wood:${set.wood}`, `metal:${set.metal}`]
  const [low, high] = [LEG + BOARD, height - LEG - 2 * BOARD]
  const box = (name: string, size: P3, at: P3, joint?: Joint) => part(name, { shape: 'box', size, at, surface: wood, ...(joint && { joint }) })

  // Built with the column on the right; `side` turns it round.
  const side = set.column === 'left' ? -1 : 1
  const inner = width - 2 * BOARD
  const column = width > 1.15 ? Math.min(0.62, inner * 0.36) : 0
  const bay = inner - (column && column + BOARD)
  const [from, middle] = [side < 0 ? inner / 2 - bay : -inner / 2, side * (inner / 2 - column / 2)]
  const doors = Math.max(1, Math.round(bay / 0.5))
  // Two doors to an opening, and a wall between every two openings.
  const wide = (bay - (Math.ceil(doors / 2) - 1) * BOARD) / doors

  /** A door that fills its opening, with its hinge at its front edge; `end` is the side of its handle. */
  const door = (name: string, x: number, w: number, z: number, tall: number, end: number, turn: number, face: 'slats' | 'mirror' | 'smooth') => {
    const joint: Joint = { name, at: [x - end * (w / 2 - 0.002), FRONT, 0], turn: -end * turn }
    const count = Math.round((w - 0.09) / 0.058)
    const step = (w - 0.09) / count
    const half = [-90, -60, -30, 0, 30, 60, 90].map((a): P2 => [-end * 0.055 * Math.cos((a * Math.PI) / 180), 0.055 * Math.sin((a * Math.PI) / 180)])
    return [
      part(name, { shape: 'box', size: [w - 0.006, 0.02, tall - 0.006], at: [x, FRONT + 0.011, z + 0.003], surface: wood, joint }),
      face === 'slats' &&
        part(`${name} slat`, {
          shape: 'box', size: [step - 0.022, 0.02, tall - 0.04], at: [x - end * 0.025 - (w - 0.09) / 2 + step / 2, FRONT - 0.008, z + 0.02],
          repeat: { count, step: [step, 0, 0] }, surface: wood, joint,
        }),
      face === 'mirror' &&
        part(`${name} glass`, { shape: 'box', size: [w - 0.13, 0.006, tall - 0.12], at: [x, FRONT - 0.001, z + 0.06], surface: 'mirror', joint }),
      // Half a disc at its edge: two doors make a whole one.
      part(`${name} handle`, {
        shape: 'outline', outline: half, thick: 0.026, round: 0.003, at: [x + end * (w / 2 - 0.004), FRONT - 0.011, z + tall * 0.5], surface: metal, joint,
      }),
    ]
  }

  // Clothes hang behind the first pair, shelves are behind the next.
  const mirrored = set.mirror ? Math.floor((doors - 1) / 2) : -1
  const walls = Array.from({ length: Math.ceil(doors / 2) - 1 }, (_, i) => from + (i + 1) * 2 * wide + (i + 0.5) * BOARD)
  const ends = [from - BOARD / 2, ...walls, from + bay + BOARD / 2]
  const rooms = ends.slice(1).map((end, i) => {
    const [x, w] = [(ends[i]! + end) / 2, end - ends[i]! - BOARD]
    const board = (name: string, z: number) => box(`${name} ${i + 1}`, [w, DEEP - 0.05, 0.02], [x, 0.012, z])
    if (i % 2) return [0.25, 0.5, 0.75].map((share, j) => board(`shelf ${j + 1}`, low + high * share))
    const rail = low + high - 0.34
    return [board('hat shelf', rail + 0.06), part(`rail ${i + 1}`, { shape: 'tube', path: [[x - w / 2, 0, rail], [x + w / 2, 0, rail]], thick: 0.022, surface: metal })]
  })

  const besides = () => {
    const [drawer, niche] = [0.2, 0.34]
    const [sill, lintel] = [low + 3 * drawer, low + 3 * drawer + niche]
    return [
      box('wall', [BOARD, DEEP - 0.01, high], [middle - side * (column / 2 + BOARD / 2), 0.004, low]),
      box('sill', [column, DEEP - 0.03, 0.02], [middle, 0.005, sill]),
      box('lintel', [column, DEEP - 0.03, 0.02], [middle, 0.005, lintel]),
      part('niche', { shape: 'box', size: [column, 0.01, niche - 0.02], at: [middle, DEEP / 2 - 0.022, sill + 0.02], surface: set.accent }),
      door('small door', middle, column, lintel + 0.02, low + high - lintel - 0.02, -side, 95, 'smooth'),
      box('shelf', [column, DEEP - 0.05, 0.02], [middle, 0.012, (lintel + low + high) / 2]),
      [0, 1, 2].map((i) => {
        const [z, joint]: [number, Joint] = [low + i * drawer, { name: `drawer ${i + 1}`, by: [0, -0.36, 0] }]
        const [w, deep, y] = [column - 0.03, DEEP - 0.08, -0.018]
        return [
          i > 0 && box(`runner ${i}`, [column, DEEP - 0.06, 0.008], [middle, 0.012, z - 0.004]),
          box(`drawer ${i + 1}`, [column - 0.006, 0.02, drawer - 0.008], [middle, FRONT + 0.011, z + 0.004], joint),
          // Behind its front, open at the top.
          box(`tray ${i + 1}.1`, [w, deep, 0.008], [middle, y, z + 0.012], joint),
          box(`tray ${i + 1}.2`, [w, 0.01, 0.13], [middle, y + deep / 2, z + 0.012], joint),
          box(`tray ${i + 1}.3`, [0.01, deep, 0.13], [middle - w / 2, y, z + 0.012], joint),
          box(`tray ${i + 1}.4`, [0.01, deep, 0.13], [middle + w / 2, y, z + 0.012], joint),
          part(`knob ${i + 1}`, {
            shape: 'cylinder', size: [0.034, 0.034, 0.026], top: 1.35, at: [middle, FRONT + 0.003, z + drawer / 2], rotate: [90, 0, 0], surface: metal, joint,
          }),
        ]
      }),
    ]
  }

  return {
    name: 'Tall case',
    parts: [
      part('leg', {
        shape: 'tube', path: [[width / 2 - 0.17, 0.16, LEG - 0.02], [width / 2 - 0.06, 0.24, 0]], thick: 0.056, top: 0.5, foot: true, mirror: 'xy', surface: wood,
      }),
      part('bearer', { shape: 'box', size: [0.055, 0.44, 0.04], at: [width / 2 - 0.17, 0, LEG - 0.04], mirror: 'x', surface: wood }),
      part('beam', { shape: 'box', size: [width - 0.34, 0.035, 0.04], at: [0, -0.16, LEG - 0.04], mirror: 'y', surface: wood }),
      box('floor', [width, DEEP, BOARD], [0, 0, LEG]),
      box('top', [width, DEEP, BOARD], [0, 0, height - BOARD]),
      part('side', { shape: 'box', size: [BOARD, DEEP, high + 0.01], at: [width / 2 - BOARD / 2, 0, low - 0.005], mirror: 'x', surface: wood }),
      box('back', [inner + 0.01, 0.01, high + 0.01], [0, DEEP / 2 - 0.012, low - 0.005]),
      walls.map((x, i) => box(`partition ${i + 1}`, [BOARD, DEEP - 0.05, high], [x, 0.012, low])),
      rooms,
      Array.from({ length: doors }, (_, i) => {
        // In pairs that open from the middle; the last one alone has its handle on the left.
        const end = i % 2 || (doors % 2 && i === doors - 1 && doors > 1) ? -1 : 1
        // Two that hang on one wall have less room, and one beside the drawers.
        const isFree = end > 0 ? i === 0 : i === doors - 1 && !column
        const turn = isFree ? 95 : 86
        return door(`door ${i + 1}`, from + (i + 0.5) * wide + Math.floor(i / 2) * BOARD, wide, low, high, end, turn, i === mirrored ? 'mirror' : 'slats')
      }),
      column > 0 && besides(),
    ],
  }
}
