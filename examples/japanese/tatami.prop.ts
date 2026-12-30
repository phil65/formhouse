import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Rush mats laid edge to edge, each bound in dark cloth on its long sides',
  roles: ['rug'],
  tags: ['japanese', 'cloth', 'plain'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.8, maximum: 4, multipleOf: 0.1, default: 2.7 },
  shape: {
    type: 'string',
    enum: ['oblong', 'round'],
    default: 'oblong',
    description: 'For a round table the mats fill a square',
  },
  depth: { type: 'number', minimum: 0.8, maximum: 4, multipleOf: 0.1, default: 1.8 },
  reed: { type: 'string', format: 'color', default: '#cabb88' },
  edge: { type: 'string', format: 'color', default: '#3e493d' },
} as const

export default function tatami(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width } = set
  const rush = 'fabric:' + set.reed
  const binding = 'fabric:' + set.edge
  function mat(i: number, x: number, y: number, w: number, d: number, across = false) {
    const rotate = across ? 90 : 0
    return [
      part('rush ' + i, { shape: 'box', size: [w - 0.066, d, 0.018], at: [x, y, 0], rotate, surface: rush }),
      [-1, 1].map((s) => {
        const offset = (w / 2 - 0.017) * s
        return part('edge ' + i + '-' + s, {
          shape: 'box',
          size: [0.032, d, 0.019],
          rotate,
          at: [x + (across ? 0 : offset), y + (across ? offset : 0), 0],
          surface: binding,
        })
      }),
    ]
  }

  // Four mats around a half mat, so that no four corners meet.
  if (set.shape === 'round' && width >= 2.1) {
    const a = width / 3
    return {
      name: 'Tatami',
      parts: [
        mat(0, 0, 0, a, a),
        mat(1, -a, -a / 2, a, 2 * a),
        mat(2, a, a / 2, a, 2 * a),
        mat(3, -a / 2, a, a, 2 * a, true),
        mat(4, a / 2, -a, a, 2 * a, true),
      ],
    }
  }
  const depth = set.shape === 'round' ? width : set.depth
  const count = Math.round(width / 0.9)
  const w = width / count
  return {
    name: 'Tatami',
    parts: Array.from({ length: count }, (_, i) => mat(i, (i + 0.5) * w - width / 2, 0, w, depth)),
  }
}
