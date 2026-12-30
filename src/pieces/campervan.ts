/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  roof: {
    type: 'string',
    enum: ['flat', 'raised', 'loaded'],
    default: 'raised',
    description: 'Raised at the back with cloth around it, or with boards and a bag on it',
  },
  paint: {
    type: 'string',
    format: 'color',
    default: '#5a96a0',
    description: 'Below',
  },
  top: {
    type: 'string',
    format: 'color',
    default: '#f1ead9',
    description: 'Above, and the point at its front',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Curtains, the raised cloth, a board',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'An old camper van in two colors, with its nose at the front',
  roles: ['van'],
  tags: ['camp', 'midcentury'],
  mass: 2300,
} as const

export const options = {
  roof: { type: 'string', enum: ['flat', 'raised', 'loaded'], default: 'raised', description: 'Raised at the back with cloth around it, or with boards and a bag on it' },
  paint: { type: 'string', format: 'color', default: '#5a96a0', description: 'Below' },
  top: { type: 'string', format: 'color', default: '#f1ead9', description: 'Above, and the point at its front' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Curtains, the raised cloth, a board' },
} as const

const GLASS = 'lacquer:#33444f'
const DARK = '#26282a'

export default function campervan(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const paint = \`lacquer:\${set.paint}\`
  const top = \`lacquer:\${set.top}\`
  const stripes = \`stripes:\${set.accent}\`
  const wheel = (name: string, y: number) => [
    part(\`\${name} arch\`, { shape: 'cylinder', size: [0.78, 0.78, 0.14], at: [0.752, y, 0.4], rotate: [0, 90, 0], surface: DARK, mirror: 'x' }),
    part(\`\${name}\`, { shape: 'cylinder', size: [0.64, 0.64, 0.2], at: [0.71, y, 0.32], rotate: [0, 90, 0], surface: '#1d1e20', mirror: 'x' }),
    part(\`\${name} rim\`, { shape: 'cylinder', size: [0.4, 0.4, 0.015], at: [0.905, y, 0.32], rotate: [0, 90, 0], surface: top, mirror: 'x' }),
    part(\`\${name} cap\`, { shape: 'sphere', size: [0.22, 0.22, 0.06], at: [0.91, y, 0.32], rotate: [0, 90, 0], surface: 'chrome', mirror: 'x' }),
  ]
  // The side leans in a little above the belt.
  const pane = (name: string, y: number, long: number, hasCurtain: boolean) => [
    part(name, { shape: 'box', size: [0.03, long, 0.42], at: [0.832, y, 1.13], rotate: [0, -5.2, 0], round: 0.012, surface: GLASS, mirror: 'x' }),
    hasCurtain &&
      [-1, 1].map((side) =>
        part(\`\${name} curtain \${side}\`, { shape: 'box', size: [0.03, 0.12, 0.38], at: [0.835, y + side * (long / 2 - 0.09), 1.15], rotate: [0, -5.2, 0], surface: stripes, mirror: 'x' })),
  ]
  const board = (name: string, x: number, turn: number, z: number, surface: string) =>
    part(name, { shape: 'outline', flat: true, smooth: true, thick: 0.07, round: 0.03, at: [x, 0.25, z], rotate: turn, surface, outline: [[0, -1.15], [0.2, -0.75], [0.27, 0], [0.22, 0.7], [0, 1.05], [-0.22, 0.7], [-0.27, 0], [-0.2, -0.75]] })
  return {
    name: 'Camper van',
    parts: [
      part('below', { shape: 'body', square: 0.7, surface: paint, sections: [[0.26, 1.5, 4.08], [0.36, 1.7, 4.32], [0.66, 1.76, 4.42], [1.03, 1.73, 4.38]] }),
      part('above', { shape: 'body', square: 0.7, surface: top, sections: [[1.03, 1.71, 4.34], [1.12, 1.69, 4.26], [1.55, 1.61, 3.94, 0, 0.12], [1.76, 1.52, 3.68, 0, 0.17], [1.86, 1.34, 3.4, 0, 0.19], [1.91, 0.8, 2.7, 0, 0.2]] }),
      part('belt', { shape: 'body', square: 0.7, surface: 'chrome', sections: [[1.015, 1.755, 4.4], [1.045, 1.75, 4.395]] }),
      part('point', { shape: 'outline', outline: [[-0.7, 1.02], [0.7, 1.02], [0.34, 0.76], [0, 0.5], [-0.34, 0.76]], thick: 0.05, at: [0, -2.192, 0], surface: top }),
      part('badge', { shape: 'cylinder', size: [0.3, 0.3, 0.025], at: [0, -2.212, 0.82], rotate: [90, 0, 0], surface: 'chrome' }),
      part('badge middle', { shape: 'cylinder', size: [0.23, 0.23, 0.032], at: [0, -2.212, 0.82], rotate: [90, 0, 0], surface: paint }),
      part('lamp ring', { shape: 'cylinder', size: [0.25, 0.25, 0.06], at: [0.6, -2.17, 0.67], rotate: [90, 0, 0], surface: 'chrome', mirror: 'x' }),
      part('lamp', { shape: 'sphere', size: [0.2, 0.2, 0.08], at: [0.6, -2.195, 0.67], rotate: [90, 0, 0], surface: 'ceramic:#fff6dc', mirror: 'x' }),
      part('rear lamp', { shape: 'box', size: [0.1, 0.03, 0.2], at: [0.72, 2.185, 0.62], round: 0.012, surface: 'lacquer:#b3261e', mirror: 'x' }),
      part('bumper', { shape: 'tube', path: [[-0.86, -1.98, 0.42], [-0.8, -2.22, 0.42], [0, -2.27, 0.42], [0.8, -2.22, 0.42], [0.86, -1.98, 0.42]], thick: [0.045, 0.12], surface: top, mirror: 'y' }),
      part('windscreen', { shape: 'box', size: [0.68, 0.03, 0.46], at: [0.36, -2.118, 1.13], rotate: [-25.5, 0, 3], round: 0.012, surface: GLASS, mirror: 'x' }),
      part('rear window', { shape: 'box', size: [1.05, 0.03, 0.34], at: [0, 2.15, 1.15], rotate: [6, 0, 0], round: 0.012, surface: GLASS }),
      pane('door window', -1.26, 0.8, false),
      pane('window 1', -0.32, 0.86, true),
      pane('window 2', 0.62, 0.86, true),
      pane('window 3', 1.5, 0.74, true),
      // The joints of its doors.
      [-1.72, -0.8, 0.16].map((y, i) =>
        part(\`joint \${i + 1}\`, { shape: 'box', size: [0.01, 0.014, 0.56], at: [0.876, y, 0.45], surface: DARK, mirror: 'x' })),
      part('handle', { shape: 'box', size: [0.03, 0.14, 0.025], at: [0.885, -0.95, 0.9], round: 0.008, surface: 'chrome', mirror: 'x' }),
      part('mirror', { shape: 'tube', path: [[0.84, -1.66, 1.12], [1.0, -1.74, 1.2]], thick: 0.016, surface: 'chrome', mirror: 'x' }),
      part('mirror glass', { shape: 'cylinder', size: [0.15, 0.15, 0.02], at: [1.02, -1.74, 1.2], rotate: [90, 0, 0], surface: 'chrome', mirror: 'x' }),
      wheel('front wheel', -1.3),
      wheel('rear wheel', 1.3),
      set.roof === 'raised' && [
        part('cloth', { shape: 'outline', outline: [[-0.85, 1.86], [1.42, 1.86], [1.42, 2.62], [-0.85, 1.98]], thick: 1.12, rotate: [0, 0, 90], surface: stripes }),
        part('lid', { shape: 'outline', outline: [[-1.0, 1.93], [1.5, 2.62], [1.5, 2.72], [-0.9, 2.08], [-1.02, 2.0]], thick: 1.26, round: 0.03, rotate: [0, 0, 90], surface: top }),
      ],
      set.roof === 'loaded' && [
        part('rail', { shape: 'tube', path: [[0.62, -0.9, 1.84], [0.62, -0.88, 1.98], [0.62, 1.38, 1.98], [0.62, 1.4, 1.84]], thick: 0.03, sharp: true, surface: 'chrome', mirror: 'x' }),
        [-0.7, 0.25, 1.2].map((y, i) => part(\`bar \${i + 1}\`, { shape: 'tube', path: [[-0.62, y, 1.96], [0.62, y, 1.96]], thick: 0.026, surface: 'chrome' })),
        board('board', -0.3, 1.5, 1.975, set.accent),
        board('board 2', 0.0, -3, 2.05, set.top),
        part('bag', { shape: 'cushion', size: [0.42, 0.9, 0.3], at: [0.38, 0.65, 1.965], rotate: dice.between('bag', -6, 6), surface: 'leather:#7a5a3c' }),
      ],
    ],
  }
}
`

export default text
