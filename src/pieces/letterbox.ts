/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 1,
    maximum: 1.5,
    multipleOf: 0.05,
    default: 1.2,
  },
  paint: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#d8b13a',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
  letter: {
    type: 'boolean',
    default: true,
    description: 'A letter sticks out of the slot',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, P2, Where } from 'formhouse/piece'

export const meta = {
  about: 'A letterbox on a wooden post with a curved roof and a hinged front for collecting the post',
  roles: ['mailbox'],
  tags: ['suburb', 'garden', 'wood', 'metal'],
} as const

export const options = {
  height: { type: 'number', minimum: 1, maximum: 1.5, multipleOf: 0.05, default: 1.2 },
  paint: { type: 'string', means: 'color', format: 'color', default: '#d8b13a' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  letter: { type: 'boolean', default: true, description: 'A letter sticks out of the slot' },
} as const

export default function letterbox(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const z = set.height - 0.34
  const paint = 'lacquer:' + set.paint
  const metal = 'metal:' + set.metal
  const outline: P2[] = [[-0.17, 0], [0.17, 0], ...arcPoints({ center: [0, 0.23], radius: [0.17, 0.11], from: 0, to: 180, steps: 10 })]
  const door: Joint = { name: 'door', axis: 'x', at: [0, -0.11, 0.01], turn: 85 }
  return {
    as: 'mailbox',
    parts: [
      part('post', { shape: 'box', size: [0.08, 0.08, z], at: [0, 0.025, 0], round: 0.006, surface: 'wood:' + set.wood }),
      group('box', { at: [0, 0, z], parts: [
        part('shell', { shape: 'outline', outline, holes: [offset(outline, -0.01)], thick: 0.22, at: [0, 0.01, 0], surface: paint }),
        part('back', { shape: 'outline', outline: offset(outline, -0.006), thick: 0.008, at: [0, 0.116, 0], surface: paint }),
        part('front', {
          shape: 'outline', outline: offset(outline, -0.003), thick: 0.01, at: [0, -0.105, 0],
          holes: [[[-0.13, 0.21], [0.13, 0.21], [0.13, 0.24], [-0.13, 0.24]]], surface: paint, joint: door,
        }),
        part('hood', { shape: 'box', size: [0.28, 0.035, 0.019], at: [0, -0.122, 0.242], round: 0.005, surface: paint, joint: door }),
        set.letter && part('letter', { shape: 'box', size: [0.19, 0.004, 0.115], at: [0.01, -0.056, 0.245], rotate: [115, 3, 0], surface: '#fff8e4', joint: door }),
        part('slot', { shape: 'box', size: [0.26, 0.014, 0.005], at: [0, -0.106, 0.208], surface: metal, joint: door }),
        part('horn', { shape: 'ring', size: [0.068, 0.008, 0.068], thick: 0.01, at: [0, -0.112, 0.116], surface: metal, joint: door }),
        part('lock', { shape: 'sphere', size: [0.028, 0.02, 0.028], at: [0, -0.11, 0.043], surface: 'chrome', joint: door }),
      ] }),
    ],
  }
}
`

export default text
