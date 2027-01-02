/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 2,
    maximum: 6.11,
    multipleOf: 0.01,
    default: 3.11,
  },
  depth: {
    type: 'number',
    minimum: 2,
    maximum: 6.11,
    multipleOf: 0.01,
    default: 3.11,
  },
  eavesHeight: {
    type: 'number',
    minimum: 1.9,
    maximum: 2.6,
    multipleOf: 0.1,
    default: 2.1,
    description: 'Height at the edge of the roof',
  },
  walls: {
    type: 'string',
    enum: ['none', 'back', 'three'],
    default: 'none',
    description: 'Cloth that hangs down on some sides',
  },
  lights: {
    type: 'boolean',
    default: true,
    description: 'A string of small lamps along the edge',
  },
  fabric: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#6f8a80',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'The border that hangs from the roof',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A folding gazebo: a pointed roof of cloth on four thin legs',
  roles: ['gazebo'],
  tags: ['camp', 'garden', 'cloth', 'festive'],
  mass: 25,
} as const

export const options = {
  width: { type: 'number', minimum: 2, maximum: 6.11, multipleOf: 0.01, default: 3.11 },
  depth: { type: 'number', minimum: 2, maximum: 6.11, multipleOf: 0.01, default: 3.11 },
  eavesHeight: { type: 'number', minimum: 1.9, maximum: 2.6, multipleOf: 0.1, default: 2.1, description: 'Height at the edge of the roof' },
  walls: { type: 'string', enum: ['none', 'back', 'three'], default: 'none', description: 'Cloth that hangs down on some sides' },
  lights: { type: 'boolean', default: true, description: 'A string of small lamps along the edge' },
  fabric: { type: 'string', means: 'color', format: 'color', default: '#6f8a80' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'The border that hangs from the roof' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
} as const

type V3 = [number, number, number]

export default function gazebo(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const height = set.eavesHeight
  // The borders project 45 mm on each side and are 20 mm thick.
  const width = set.width - 0.11
  const depth = set.depth - 0.11
  const cloth = \`fabric:\${set.fabric}\`
  const metal = \`metal:\${set.metal}\`
  const [x, y] = [width / 2 - 0.04, depth / 2 - 0.04]
  const rise = 0.28 * Math.min(width, depth)
  /** The border has points: \`long\` metres of it, seen from outside. */
  const border = (long: number): [number, number][] => {
    const count = Math.round(long / 0.25)
    const low = Array.from({ length: count }, (_, i) => {
      const [a, b] = [-long / 2 + (i / count) * long, -long / 2 + ((i + 1) / count) * long]
      return [[a + 0.012, -0.12], [(a + b) / 2, -0.21], [b - 0.012, -0.12]] as [number, number][]
    }).flat()
    return [[-long / 2, 0.02], [-long / 2, -0.12], ...low, [long / 2, -0.12], [long / 2, 0.02]]
  }
  /** From leg to leg below the border, with a lamp every half metre. */
  const lamps = (name: string, from: [number, number], to: [number, number]) => {
    const count = Math.round((Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1])) / 0.5)
    const on = (t: number): V3 => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, height - 0.24 - 0.16 * t * (1 - t)]
    const wire = Array.from({ length: 2 * count + 1 }, (_, i) => on(i / (2 * count)))
    return [
      part(\`\${name} wire\`, { shape: 'tube', path: wire, thick: 0.012, surface: '#3a3a38' }),
      Array.from({ length: count }, (_, i) => {
        const [a, b, z] = wire[2 * i + 1]!
        return part(\`\${name} lamp \${i + 1}\`, { shape: 'sphere', size: [0.06, 0.06, 0.07], glow: true, surface: '#ffdc93', at: [a, b, z - 0.066] })
      }),
    ]
  }
  return {
    name: 'Gazebo',
    parts: [
      part('leg', { shape: 'box', size: [0.05, 0.05, height], at: [x, y, 0], surface: metal, mirror: 'xy' }),
      part('foot', { shape: 'box', size: [0.13, 0.13, 0.015], at: [x, y, 0], surface: metal, mirror: 'xy' }),
      // Crossed rods below the edge, as it folds.
      part('front rod', { shape: 'tube', path: [[-x, y, height - 0.05], [0, y, height - 0.36], [x, y, height - 0.05]], thick: 0.022, sharp: true, surface: metal, mirror: 'y' }),
      part('front rod 2', { shape: 'tube', path: [[-x, y, height - 0.36], [0, y, height - 0.05], [x, y, height - 0.36]], thick: 0.022, sharp: true, surface: metal, mirror: 'y' }),
      part('side rod', { shape: 'tube', path: [[x, -y, height - 0.05], [x, 0, height - 0.36], [x, y, height - 0.05]], thick: 0.022, sharp: true, surface: metal, mirror: 'x' }),
      part('side rod 2', { shape: 'tube', path: [[x, -y, height - 0.36], [x, 0, height - 0.05], [x, y, height - 0.36]], thick: 0.022, sharp: true, surface: metal, mirror: 'x' }),
      // Four flat sides, a little hollow on the way up.
      part('roof', {
        shape: 'body', square: 1, sharp: true, surface: cloth,
        sections: [[height - 0.01, width + 0.08, depth + 0.08], [height + rise * 0.42, width * 0.52, depth * 0.52], [height + rise * 0.78, width * 0.2, depth * 0.2], [height + rise, 0.05, 0.05]],
      }),
      part('tip', { shape: 'sphere', size: [0.1, 0.1, 0.1], at: [0, 0, height + rise - 0.04], surface: set.accent }),
      part('border', { shape: 'outline', outline: border(width + 0.1), thick: 0.02, at: [0, depth / 2 + 0.045, height], surface: \`fabric:\${set.accent}\`, mirror: 'y' }),
      part('side border', { shape: 'outline', outline: border(depth + 0.1), thick: 0.02, at: [width / 2 + 0.045, 0, height], rotate: [0, 0, 90], surface: \`fabric:\${set.accent}\`, mirror: 'x' }),
      set.walls !== 'none' && part('back wall', { shape: 'box', size: [width - 0.14, 0.02, height - 0.08], at: [0, y + 0.01, 0.03], surface: cloth }),
      set.walls === 'three' && part('side wall', { shape: 'box', size: [0.02, depth - 0.14, height - 0.08], at: [x + 0.01, 0, 0.03], surface: cloth, mirror: 'x' }),
      set.lights && [
        lamps('front', [-x, -y - 0.028], [x, -y - 0.028]),
        lamps('right', [x + 0.028, -y], [x + 0.028, y]),
        lamps('left', [-x - 0.028, -y], [-x - 0.028, y]),
      ],
    ],
  }
}
`

export default text
