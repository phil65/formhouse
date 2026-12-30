import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A table with a top like a boat, wider in its middle, that reaches far over its slanting legs',
  roles: ['table'],
  tags: ['midcentury', 'elegant', 'wood'],
} as const

export const options = {
  shape: { type: 'string', enum: ['oblong', 'round'], default: 'oblong' },
  width: { type: 'number', minimum: 0.7, maximum: 2.8, multipleOf: 0.1, default: 1.7, description: 'A round one is 1.6 at most' },
  depth: { type: 'number', minimum: 0.6, maximum: 1.1, multipleOf: 0.05, default: 0.9, description: 'Of an oblong one, in its middle' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  runner: { type: 'boolean', default: false, description: 'A strip of cloth across the middle' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Of that cloth' },
} as const

const HIGH = 0.75
type P2 = [number, number]

export default function boattable(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const isRound = set.shape === 'round'
  const width = isRound ? Math.min(1.6, set.width) : set.width
  const depth = isRound ? width : set.depth
  const wood = `wood:${set.wood}`
  const [x, y] = [width / 2, depth / 2]
  // One corner of the top, against the clock; the others are the same, turned over.
  const corner: P2[] = isRound
    ? [0, 18, 36, 54, 72, 90].map((a): P2 => [x * Math.cos((a * Math.PI) / 180), x * Math.sin((a * Math.PI) / 180)])
    : [[x, 0], [x * 0.99, y * 0.45], [x * 0.94, y * 0.74], [x * 0.81, y * 0.86], [x * 0.45, y * 0.96], [0, y]]
  const half = [...corner, ...corner.slice(0, -1).toReversed().map(([a, b]): P2 => [-a, b])]
  const outline = [...half, ...half.slice(1, -1).toReversed().map(([a, b]): P2 => [a, -b])]
  // Where the legs meet the frame, and where they stand.
  const top: P2 = isRound ? [x * 0.3, x * 0.3] : [x * 0.52, y * 0.4]
  const foot: P2 = isRound ? [x * 0.52, x * 0.52] : [Math.min(x * 0.76, x - 0.1), y * 0.74]
  const at = (share: number): P2 => [top[0] + (foot[0] - top[0]) * share, top[1] + (foot[1] - top[1]) * share]
  const [low, wide] = at(0.55)
  return {
    name: 'Boat table',
    parts: [
      part('top', { shape: 'outline', flat: true, smooth: true, outline, thick: 0.028, round: 0.009, at: [0, 0, HIGH - 0.028], surface: wood }),
      part('leg', { shape: 'tube', path: [[...top, HIGH - 0.03], [...foot, 0]], thick: 0.056, top: 0.45, foot: true, mirror: 'xy', surface: wood }),
      part('bearer', { shape: 'box', size: [0.05, top[1] * 2 + 0.12, 0.05], at: [top[0], 0, HIGH - 0.075], round: 0.01, mirror: 'x', surface: wood }),
      part('beam', { shape: 'box', size: [top[0] * 2, 0.05, 0.05], at: [0, 0, HIGH - 0.075], surface: wood }),
      part('stretcher', { shape: 'tube', path: [[low, -wide, 0.35], [low, wide, 0.35]], thick: 0.026, mirror: 'x', surface: wood }),
      part('rod', { shape: 'tube', path: [[-low, 0, 0.35], [low, 0, 0.35]], thick: 0.026, surface: wood }),
      set.runner && part('runner', { shape: 'box', size: [0.34, depth - 0.1, 0.004], at: [0, 0, HIGH], surface: `fabric:${set.soft}` }),
    ],
  }
}
