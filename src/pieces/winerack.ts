/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.65,
    maximum: 3.8,
    default: 1.7,
  },
  height: {
    type: 'number',
    minimum: 0.65,
    maximum: 2.5,
    default: 1.75,
  },
  diagonal: {
    type: 'boolean',
    default: false,
  },
  back: {
    type: 'boolean',
    default: true,
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.05,
    default: 0.75,
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    means: 'color',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Foil on the bottle necks',
  },
}

const text: string = `import type { Dice, OptionsOf, P2, P3, PieceParts, Where } from 'formhouse/piece'

export const meta = {
  about: 'A wooden wine rack with square bins or a diagonal lattice and bottles laid on their sides',
  roles: ['shelf'],
  tags: ['rustic', 'wood', 'glass'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.65, maximum: 3.8, default: 1.7 },
  height: { type: 'number', minimum: 0.65, maximum: 2.5, default: 1.75 },
  diagonal: { type: 'boolean', default: false },
  back: { type: 'boolean', default: true },
  full: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.05, default: 0.75 },
  wood: { type: 'string', format: 'color', default: '#b38a5e', means: 'color' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Foil on the bottle necks' },
} as const

export default function winerack(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, height, diagonal, full } = set
  const wood = 'wood:' + set.wood
  const w = width - 0.08, h = height - 0.1
  const holes: P2[][] = []
  const stock: PieceParts[] = []
  const row = (id: string, x: number, z: number, count: number, step = 0.084) => {
    const repeat = count > 1 ? { count, step: [step, 0, 0] as P3 } : undefined
    const glass = dice.pick(id, ['#38543e', '#687644', '#473634', '#24403c'])
    const foil = stock.length === 0 ? set.accent : dice.pick('foil ' + id, [set.accent, '#922f39', '#e3c88a', '#432639'])
    stock.push([
      part('bottle ' + id, {
        shape: 'turned', size: [0.084, 0.084, 0.3], at: [x, 0.12, z], rotate: [90, 0, 0], surface: glass, repeat,
        profile: [[0.92, 0], [1, 0.02], [1, 0.58], [0.95, 0.64], [0.44, 0.74], [0.34, 0.79], [0.34, 1]],
      }),
      part('foil ' + id, {
        shape: 'turned', profile: [[0.86, 0], [0.86, 0.7], [1, 0.74], [1, 0.92], [0.91, 1]],
        size: [0.035, 0.035, 0.047], at: [x, -0.14, z], rotate: [90, 0, 0], surface: foil, repeat,
      }),
    ])
  }
  if (diagonal) {
    const nx = Math.min(6, Math.round(w / 0.59)), nz = Math.min(4, Math.round(h / 0.59))
    const dx = (w - 0.02) / (2 * nx), dz = (h - 0.02) / (2 * nz)
    const a = dx - 0.014, b = dz - 0.014
    for (let j = 0; j <= 2 * nz; j++) for (let i = (j + 1) % 2; i <= 2 * nx; i += 2) {
      const x = (i - nx) * dx, z = 0.07 + j * dz
      const diamond: P2[] = [[x, z - b], [x + a, z], [x, z + b], [x - a, z]]
      holes.push(diamond.filter(([u, v]) => Math.abs(u) <= w / 2 && v >= 0.06 && v <= h + 0.06))
      const id = i + '-' + j
      if (!i || i === 2 * nx || j === 2 * nz || !dice.chance(id, full)) continue
      // The first bottle touches both slopes. The next two touch it and one slope each.
      const slope = b / a
      const length = Math.sqrt(1 + slope * slope)
      const low = j ? z - b + 0.042 * length : z + 0.042
      row(id, x, low, 1)
      if (j && length < 2 && dice.chance('pair ' + id, full)) {
        const run = 0.084 / length
        row('pair ' + id, x - run, low + run * slope, 2, 2 * run)
      }
    }
  } else {
    const columns = Math.max(2, Math.round(w / 0.39)), rows = Math.min(6, Math.round(h / 0.35))
    const dx = w / columns, dz = h / rows
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
      const x = i * dx - w / 2 + 0.01, z = 0.07 + j * dz
      const right = x + dx - 0.02, top = z + dz - 0.02
      holes.push([[x, z], [right, z], [right, top], [x, top]])
      const id = i + '-' + j
      const count = Math.floor(Math.floor((right - x) / 0.084) * full + dice.between(id, 0, 0.999))
      if (count) row(id, x + 0.042, z + 0.042, count)
      if (count > 1 && dice.chance('stack ' + id, full)) row('stack ' + id, x + 0.084, z + 0.042 * (1 + Math.sqrt(3)), count - 1)
    }
  }
  return {
    name: 'Wine rack',
    parts: [
      part('side', { shape: 'box', size: [0.04, 0.38, h], at: [w / 2 + 0.02, 0, 0.06], round: 0.004, mirror: 'x', surface: wood }),
      part('base', { shape: 'box', size: [width, 0.38, 0.06], round: 0.005, surface: wood }),
      part('top', { shape: 'box', size: [width, 0.38, 0.04], at: [0, 0, height - 0.04], round: 0.004, surface: wood, rest: true }),
      set.back && part('back', { shape: 'box', size: [w, 0.016, h], at: [0, 0.182, 0.06], surface: wood }),
      part('bins', {
        shape: 'outline', thick: 0.32, holes, at: [0, 0.014, 0], surface: wood,
        outline: [[-w / 2, 0.06], [w / 2, 0.06], [w / 2, h + 0.06], [-w / 2, h + 0.06]],
      }),
      stock,
    ],
  }
}
`

export default text
