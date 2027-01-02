/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  basins: {
    type: 'integer',
    minimum: 1,
    maximum: 2,
    default: 1,
    description: 'One 70 cm bay per bowl',
  },
  round: {
    type: 'boolean',
    default: false,
    description: 'A round bowl on top of the stand',
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Drawer chest, pedestal or open washstand',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Drawer fronts or frame',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Handles and tap levers',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Folded towels',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'One or two washbasins above drawers, a pedestal or a washstand with towels',
  roles: ['basin'],
  tags: ['wood', 'metal'],
} as const

export const options = {
  basins: { type: 'integer', minimum: 1, maximum: 2, default: 1, description: 'One 70 cm bay per bowl' },
  round: { type: 'boolean', default: false, description: 'A round bowl on top of the stand' },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Drawer chest, pedestal or open washstand' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Drawer fronts or frame' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Handles and tap levers' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Folded towels' },
} as const

export default function basin(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { basins, era } = set
  const w = basins * 0.7
  const wood = 'wood:' + set.wood
  const metal = 'metal:' + set.metal
  const chest = era === 'modern'
  const stand = era === 'rustic'
  const raised = stand || set.round
  const top = raised ? 0.73 : 0.85
  const tap = stand ? 'copper' : 'chrome'
  const drawer = (x: number, id: string, z: number) => {
    const joint: Joint = { name: id, by: [0, -0.29, 0] }
    return [
      part(id, { shape: 'box', size: [0.67, 0.019, 0.267], at: [x, -0.205, z], surface: wood, joint }),
      part(id + ' pull', { shape: 'box', size: [0.18, 0.025, 0.015], at: [x, -0.227, z + 0.2], surface: metal, joint }),
      part(id + ' base', { shape: 'box', size: [0.61, 0.358, 0.016], at: [x, -0.017, z + 0.02], surface: wood, joint, rest: true }),
      part(id + ' back', { shape: 'box', size: [0.61, 0.015, 0.155], at: [x, 0.15, z + 0.036], surface: wood, joint }),
      [-1, 1].map(s => part(id + ' side ' + s, { shape: 'box', size: [0.016, 0.34, 0.155], at: [x + 0.3 * s, -0.026, z + 0.036], surface: wood, joint })),
    ]
  }
  const bays = Array.from({ length: basins }, (_, i) => (i + 0.5) * 0.7 - w / 2)
  return {
    as: 'basin',
    parts: [
      part('top', {
        shape: 'box', size: [w, 0.48, raised ? 0.045 : 0.16], at: [0, 0, raised ? 0.685 : 0.69], rest: true,
        surface: stand ? wood : 'ceramic:#cbd9dc', round: !raised && era === 'classic' ? 0.065 : 0.014,
        cut: raised ? [] : bays.map(x => ({ shape: chest ? 'box' : 'cylinder', size: [0.53, 0.32, 0.2], at: [x, -0.03, 0.73], ...(chest && { round: 0.06 }) })),
      }),
      stand && [
        part('legs', { shape: 'box', size: [0.052, 0.052, 0.69], at: [w / 2 - 0.065, 0.18, 0], mirror: 'xy', surface: wood }),
        part('shelf', { shape: 'box', size: [w - 0.08, 0.39, 0.035], at: [0, 0, 0.18], surface: wood, rest: true }),
      ],
      bays.map((x, i) => {
        const joint: Joint = { name: 'tap ' + i, at: [x, 0.17, 0.94], turn: 66 }
        return [
          set.round && part('bowl ' + i, {
            shape: 'body', sections: [[0, 0.2, 0.2], [0.04, 0.34, 0.34], [0.11, 0.39, 0.39], [0.12, 0.39, 0.39]],
            at: [x, -0.04, top], hollow: 0.016, surface: 'ceramic:#cbd9dc',
          }),
          chest ? [
            part('foot ' + i, { shape: 'box', size: [0.62, 0.34, 0.13], at: [x, 0.03, 0], surface: metal }),
            part('case ' + i, { shape: 'box', size: [0.67, 0.42, 0.56], at: [x, 0.015, 0.13], surface: wood,
              cut: [{ shape: 'box', size: [0.63, 0.42, 0.53], at: [x, -0.014, 0.144] }] }),
            drawer(x, 'lower ' + i, 0.14), drawer(x, 'upper ' + i, 0.415),
          ] : stand ? [
            !set.round && part('bowl ' + i, { shape: 'body', sections: [[0, 0.27, 0.21], [0.07, 0.48, 0.32], [0.12, 0.52, 0.34]], at: [x, -0.04, top], hollow: 0.015, surface: 'ceramic:#cbd9dc' }),
            part('towels ' + i, { shape: 'box', size: [0.36, 0.27, 0.06], round: 0.025, at: [x, 0, 0.215], repeat: { count: 3, step: [0, 0, 0.06] }, surface: 'stripes:' + set.soft }),
          ] : part('pedestal ' + i, { shape: 'turned', size: [0.32, 0.34, 0.7], at: [x, 0, 0], surface: 'ceramic:#cbd9dc',
            profile: [[1, 0], [1, 0.05], [0.68, 0.1], [0.48, 0.65], [0.62, 0.9], [1, 1]] }),
          part('plug ' + i, { shape: 'cylinder', size: [0.048, 0.048, 0.007], at: [x, -0.03, raised ? 0.745 : 0.73], surface: metal }),
          part('spout ' + i, { shape: 'tube', path: [[x, 0.17, top], [x, 0.17, 0.938], [x, -0.005, 0.938], [x, -0.005, 0.905]], bend: 0.028, thick: 0.028, surface: tap }),
          part('lever ' + i, { shape: 'box', size: [0.11, 0.018, 0.018], at: [x + 0.045, 0.17, 0.948], surface: metal, joint }),
        ]
      }),
    ],
  }
}
`

export default text
