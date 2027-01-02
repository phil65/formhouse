/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  rim: {
    type: 'string',
    enum: ['bowl', 'table', 'stones'],
    default: 'bowl',
  },
  diameter: {
    type: 'number',
    minimum: 0.8,
    maximum: 1.6,
    multipleOf: 0.05,
    default: 1.2,
  },
  rimColor: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b66b47',
  },
  fuel: {
    type: 'string',
    enum: ['logs', 'coals'],
    default: 'logs',
  },
  lit: {
    type: 'boolean',
    default: true,
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A garden fire in a spun bowl, a concrete table or a ring of fieldstones',
  roles: ['hearth'],
  tags: ['garden', 'camp', 'cosy'],
} as const

export const options = {
  rim: { type: 'string', enum: ['bowl', 'table', 'stones'], default: 'bowl' },
  diameter: { type: 'number', minimum: 0.8, maximum: 1.6, multipleOf: 0.05, default: 1.2 },
  rimColor: { type: 'string', means: 'color', format: 'color', default: '#b66b47' },
  fuel: { type: 'string', enum: ['logs', 'coals'], default: 'logs' },
  lit: { type: 'boolean', default: true },
} as const

export default function firepit(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { diameter: d, rim, rimColor } = set
  const table = rim === 'table'
  const bowl = rim === 'bowl'
  const metal = 'metal:' + rimColor
  const stone = 'concrete:' + rimColor
  const iron = 'metal:#312727'
  const w = d * (table ? 0.5 : bowl ? 0.82 : 0.6)
  const bed = table ? 0.34 : bowl ? 0.315 : 0.048
  const log = w * 0.108
  return {
    name: 'Fire pit',
    parts: [
      bowl && [
        part('foot', { shape: 'turned', size: [d * 0.46, d * 0.46, 0.12], surface: metal,
          profile: [[1, 0], [1, 0.12], [0.93, 0.23], [0.75, 0.94], [0.75, 1]] }),
        part('bowl', { shape: 'body', hollow: 0.018, surface: metal,
          sections: [[0.12, d * 0.38, d * 0.38], [0.22, d * 0.73, d * 0.73], [0.39, d - 0.022, d - 0.022]] }),
        part('bead', { shape: 'ring', size: [d, d, 0.024], at: [0, 0, 0.378], surface: metal }),
      ],
      table && [
        part('plinth', { shape: 'cylinder', size: [d * 0.72, d * 0.72, 0.28], surface: stone }),
        part('reveal', { shape: 'cylinder', size: [d * 0.68, d * 0.68, 0.023], at: [0, 0, 0.28], surface: iron }),
        part('ledge', { shape: 'turned', size: [d, d, 0.07], at: [0, 0, 0.303], surface: stone, rest: true,
          profile: [[0.96, 0], [1, 0.3], [1, 0.92], [0.99, 1], [0.52, 1], [0.5, 0.9], [0.5, 0]] }),
      ],
      rim === 'stones' && Array.from({ length: 13 }, (_, i) => {
        const a = i * 2 * Math.PI / 13
        const h = dice.between('height' + i, 0.115, 0.174) * d
        const size = d * 0.196
        return part('stone ' + i, { shape: 'body', square: 0.34, rotate: i * 360 / 13,
          at: [d * 0.4 * Math.cos(a), d * 0.4 * Math.sin(a), 0], surface: i % 3 ? stone : 'concrete:#978779',
          sections: [[0, size * 0.76, size * 0.8], [h * 0.38, size, size * 0.96],
            [h * 0.82, size * 0.84, size * 0.88], [h, size * 0.48, size * 0.5, 0.012, -0.009]] })
      }),
      part('brazier', { shape: 'turned', size: [w, w, bowl ? 0.177 : 0.048], at: [0, 0, bowl ? 0.138 : bed - 0.048],
        profile: bowl ? [[0.43, 0], [0.8, 0.48], [1, 1]] : [[1, 0], [1, 1]], surface: iron }),
      part('ash', { shape: 'ring', size: [w, w, 0.022], at: [0, 0, bed - 0.003], surface: iron }),
      set.fuel === 'logs' ? [0, 1].map(layer => group('layer ' + layer, { at: [0, 0, bed + layer * log], rotate: 28 + layer * 90, parts: [
        part('log', { shape: 'tube', thick: log, path: [[-w * 0.38, log, log / 2], [w * 0.38, log, log / 2]],
          surface: 'bark:#644335', mirror: 'y' }),
        part('end', { shape: 'cylinder', size: [log * 0.84, log * 0.84, 0.004], at: [w * 0.38, log, log / 2],
          rotate: [0, 90, 0], surface: 'wood:#cb925e', mirror: 'xy' }),
      ] })) : [0, 1, 2].map(i => part('coal ' + i, { shape: 'sphere', size: [0.21 * w, 0.183 * w, 0.105 * w],
        at: [0.186 * w * i, 0, bed - 0.006], surface: i === 1 ? '#41393a' : '#554c48',
        ...(i ? { repeat: { count: 6 * i, around: 'z' as const } } : {}) })),
      set.lit && Array.from({ length: 9 }, (_, i) => {
        const a = i * Math.PI / 4
        const h = w * (i ? dice.between('flame' + i, 0.24, 0.51) : 0.61)
        const r = i ? w * 0.213 : 0
        return part('flame ' + i, { shape: 'body', glow: true, surface: ['#ffb13c', '#fc6c2b', '#ffdc72'][i % 3]!,
          at: [r * Math.cos(a), r * Math.sin(a), bed], rotate: i * 45,
          sections: [[0, log, log], [h * 0.34, 1.44 * log, 1.32 * log], [h * 0.68, log * 0.66, log * 0.6, -0.02, 0],
            [h, 0.003, 0.003, 0.016, 0.018]] })
      }),
    ],
  }
}
`

export default text
