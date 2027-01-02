/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Deck and steps',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Legs and handrails',
  },
  accent: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#cf8a3c',
    description: 'Sides of the chute',
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Painted, steel or timber sides to the platform',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A playground slide with a ladder, a guarded platform and a low runout',
  roles: ['play'],
  tags: ['garden', 'wood', 'playful'],
} as const

export const options = {
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Deck and steps' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Legs and handrails' },
  accent: { type: 'string', means: 'color', format: 'color', default: '#cf8a3c', description: 'Sides of the chute' },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Painted, steel or timber sides to the platform' },
} as const

export default function slide(_: Where, _dice: Dice, { wood, metal, accent, era }: OptionsOf<typeof options>) {
  const frame = 'metal:' + metal
  const timber = 'wood:' + wood
  const panel = era === 'rustic' ? timber : era === 'classic' ? frame : accent
  // The straight part falls about one in two. Flatten at both ends.
  const path = [[-1.94, 0.19], [-1.47, 0.21], [-1.18, 0.28], [0.62, 1.28], [0.84, 1.36], [1, 1.36]] as const
  const edge = (x: number, dz: number) => path.map(([y, z]): [number, number, number] => [x, y, z + dz])
  return {
    name: 'Slide',
    parts: [
      part('chute', { shape: 'sheet', lines: [edge(-0.31, 0), edge(0.31, 0)], thick: 0.035, surface: 'metal:#cad3d9' }),
      part('side', { shape: 'outline', rotate: 90, thick: 0.053, mirror: 'x', surface: accent, material: 'plywood', at: [0.315, 0, 0],
        outline: [...path.map(([y, z]): [number, number] => [y, z - 0.06]), [1, 1.64], [0.69, 1.52],
          [-1.13, 0.49], [-1.45, 0.4], [-1.88, 0.36], [-1.97, 0.3]] }),
      part('foot', { shape: 'tube', path: [[0.27, -1.61, 0], [0.27, -1.61, 0.18], [-0.27, -1.61, 0.18],
        [-0.27, -1.61, 0]], thick: 0.063, bend: 0.06, surface: frame }),
      part('deck', { shape: 'box', at: [0, 1.28, 1.28], size: [0.73, 0.58, 0.09], surface: timber, rest: true }),
      part('upright', { shape: 'cylinder', size: [0.082, 0.082, 1.43], at: [0.315, 1, 0], surface: frame, mirror: 'x' }),
      part('ladder', { shape: 'tube', path: [[0.315, 1.96, 0], [0.315, 1.55, 1.38]],
        thick: 0.075, foot: true, surface: frame, mirror: 'x' }),
      part('step', { shape: 'box', at: [0, 1.89, 0.18], size: [0.68, 0.14, 0.05],
        repeat: { count: 5, step: [0, -0.068, 0.228] }, surface: timber, rest: true }),
      part('handrail', { shape: 'tube', path: [[0.315, 0.71, 1.4], [0.315, 0.83, 2.1], [0.315, 1.55, 2.1],
        [0.315, 1.78, 1.42], [0.315, 1.55, 1.32]], thick: 0.053, bend: 0.15, surface: frame, mirror: 'x' }),
      part('guard', { shape: 'outline', outline: [[0.71, 1.36], [1.57, 1.33], [1.57, 1.88], [0.77, 1.88]],
        at: [0.315, 0, 0], thick: 0.05, rotate: 90, surface: panel, material: 'plywood', mirror: 'x' }),
    ],
  }
}
`

export default text
