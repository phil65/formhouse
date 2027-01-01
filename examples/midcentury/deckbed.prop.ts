import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A low bed: a thin deck that seems to float, and a long headboard on spindles',
  roles: ['bed'],
  tags: ['midcentury', 'elegant', 'wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.8, maximum: 2.16, multipleOf: 0.02, default: 1.76, description: 'Across the deck, two pillows from 1.54' },
  head: { type: 'number', minimum: 0.6, maximum: 1.4, multipleOf: 0.05, default: 0.9, description: 'How high its headboard is' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Of the blanket' },
  cover: { type: 'string', enum: ['fabric', 'knit', 'checked', 'floral', 'patchwork'], default: 'fabric', description: 'Of the blanket' },
  bolster: { type: 'boolean', default: true, description: 'A long roll before the pillows' },
  throw: { type: 'boolean', default: true, description: 'A second blanket over the foot' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of roll and second blanket' },
} as const

const LONG = 2
const DECK = 0.25
const TOP = DECK + 0.2
type P2 = [number, number]

export default function deckbed(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width: wide, head } = set
  const wood = `wood:${set.wood}`
  const sheet = '#f7f4ec'
  const width = wide - 0.16
  const back = LONG / 2 + 0.03
  const high = Math.min(0.26, head - 0.42)
  const sleepers = wide >= 1.54 ? 2 : 1
  const pillow = Math.min(0.75, (width - 0.06) / sleepers)
  const spindles = Math.round(wide / 0.12)
  const x = wide / 2
  // The headboard from the front: straight below, a flat arch above, round at its ends.
  const board: P2[] = [[x - 0.06, 0], [x, high * 0.35], [x - 0.05, high * 0.75], [x * 0.5, high * 0.95], [0, high]]
  const outline = [...board, ...board.slice(0, -1).toReversed().map(([a, b]): P2 => [-a, b])]
  return {
    name: 'Deck bed',
    parts: [
      part('leg', { shape: 'tube', path: [[x - 0.24, 0.74, DECK - 0.02], [x - 0.09, 0.9, 0]], thick: 0.055, top: 0.5, foot: true, mirror: 'xy', surface: wood }),
      part('bearer', { shape: 'box', size: [wide - 0.36, 0.06, 0.05], at: [0, 0.75, DECK - 0.08], mirror: 'y', surface: wood }),
      part('deck', { shape: 'box', size: [wide, LONG + 0.1, 0.035], at: [0, 0, DECK - 0.035], round: 0.01, surface: wood }),
      part('headboard', { shape: 'outline', outline, smooth: true, thick: 0.028, round: 0.008, at: [0, back + 0.04, head - high], rotate: [-6, 0, 0], surface: wood }),
      part('spindle', {
        shape: 'tube', path: [[-x + 0.06, back - 0.01, DECK - 0.01], [-x + 0.06, back + 0.04, head - high + 0.02]], thick: 0.018,
        repeat: { count: spindles, step: [(wide - 0.12) / (spindles - 1), 0, 0] }, surface: wood,
      }),
      part('mattress', { shape: 'box', size: [width, LONG - 0.04, TOP - DECK], at: [0, -0.01, DECK], round: 0.05, surface: sheet }),
      Array.from({ length: sleepers }, (_, i) =>
        part(`pillow ${i + 1}`, {
          shape: 'cushion', size: [pillow - 0.04, 0.4, 0.13], at: [(i - (sleepers - 1) / 2) * pillow, LONG / 2 - 0.24, TOP - 0.015],
          rotate: [12, 0, dice.between(`pillow ${i}`, -4, 4)], surface: sheet,
        })),
      set.bolster &&
        part('bolster', {
          shape: 'cylinder', size: [0.16, 0.16, width * 0.62], at: [-width * 0.31, LONG / 2 - 0.54, TOP + 0.075], rotate: [0, 90, 0], surface: `fabric:${set.accent}`,
        }),
      part('blanket', { shape: 'box', size: [width + 0.03, 1.36, TOP - DECK + 0.02], at: [0, -0.32, DECK + 0.002], round: 0.04, surface: `${set.cover}:${set.soft}` }),
      set.throw &&
        part('throw', {
          shape: 'box', size: [width + 0.05, dice.between('throw', 0.42, 0.52), TOP - DECK + 0.03], at: [0, -0.62, DECK + 0.004], round: 0.03, surface: `knit:${set.accent}`,
        }),
    ],
  }
}
