/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 1.8,
    maximum: 2.5,
    multipleOf: 0.05,
    default: 2.15,
  },
  hour: {
    type: 'integer',
    minimum: 1,
    maximum: 12,
    default: 10,
  },
  minute: {
    type: 'integer',
    minimum: 0,
    maximum: 59,
    default: 10,
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Hands and dial markings',
  },
  arch: {
    type: 'boolean',
    default: true,
    description: 'Arched crown',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A grandfather clock with a Roman dial, twin weights and a pendulum behind a glazed door',
  roles: ['clock'],
  tags: ['wood', 'glass', 'victorian'],
} as const

export const options = {
  height: { type: 'number', minimum: 1.8, maximum: 2.5, multipleOf: 0.05, default: 2.15 },
  hour: { type: 'integer', minimum: 1, maximum: 12, default: 10 },
  minute: { type: 'integer', minimum: 0, maximum: 59, default: 10 },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Hands and dial markings' },
  arch: { type: 'boolean', default: true, description: 'Arched crown' },
} as const

export default function floorclock(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const wood = 'wood:' + set.wood, metal = 'metal:' + set.metal
  const top = set.height, head = top - 0.68, z = head + 0.27
  const joint: Joint = { name: 'door', at: [-0.185,-0.142,0], turn: -100 }
  const hands = (name: string, angle: number, length: number, thick: number, y: number) =>
    part(name, { shape: 'box', size: [thick,0.005,length], at: [0,y,z], rotate: [0,angle,0], top: 0.35, surface: metal })
  return {
    name: 'Grandfather clock',
    parts: [
      part('foot', { shape: 'box', size: [0.56,0.39,0.07], bevel: 0.012, surface: wood }),
      part('base', { shape: 'box', size: [0.51,0.34,0.32], at: [0,0,0.07], surface: wood }),
      part('panel', { shape: 'box', size: [0.415,0.02,0.24], at: [0,-0.18,0.11], bevel: 0.009, surface: wood }),
      part('sill', { shape: 'box', size: [0.54,0.37,0.04], at: [0,0,0.39], bevel: 0.008, surface: wood }),
      part('back', { shape: 'box', size: [0.38,0.02,head-0.43], at: [0,0.134,0.43], surface: wood }),
      part('side', { shape: 'box', size: [0.028,0.244,head-0.43], at: [0.176,0.002,0.43], mirror: 'x', surface: wood }),
      part('rod', { shape: 'cylinder', size: [0.014,0.014,head-0.61], at: [0,-0.055,0.61], surface: 'brass' }),
      part('bob', { shape: 'sphere', size: [0.185,0.046,0.185], at: [0,-0.055,0.53], surface: 'brass' }),
      [-1,1].map(s => {
        const drop = (head-0.67)*(s===1 ? 0.54 : 0.29)
        return [
          part('chain ' + s, { shape: 'cylinder', size: [0.005,0.005,drop], at: [s*0.104,0.035,head-drop], surface: metal }),
          part('weight ' + s, { shape: 'cylinder', size: [0.052,0.052,0.18], at: [s*0.104,0.035,head-drop-0.18], surface: 'brass' }),
        ]
      }),
      part('door', { shape: 'outline', thick: 0.022, at: [0,-0.131,0], surface: wood, joint,
        outline: [[-0.185,0.434],[0.185,0.434],[0.185,head-0.005],[-0.185,head-0.005]],
        holes: [[[-0.134,0.484],[0.134,0.484],...arcPoints({center:[0,head-0.184],radius:0.134,from:0,to:180})]] }),
      part('pane', { shape: 'box', size: [0.29,0.004,head-0.5], at: [0,-0.118,0.46], surface: 'glass', joint }),
      part('knob', { shape: 'sphere', size: [0.03,0.035,0.03], at: [0.158,-0.156,(head+0.4)/2], surface: 'brass', joint }),
      part('collar', { shape: 'box', size: [0.52,0.36,0.04], at: [0,0,head], bevel: 0.008, surface: wood }),
      part('hood', { shape: 'box', size: [0.48,0.32,0.46], at: [0,0,head+0.04], surface: wood }),
      part('cornice', { shape: 'box', size: [0.56,0.39,0.055], at: [0,0,head+0.5], bevel: 0.01, surface: wood }),
      part('crown', { shape: 'outline', thick: 0.33, at: [0,0,top-0.125], surface: wood,
        outline: set.arch ? arcPoints({radius:[0.245,0.125],from:0,to:180}) : [[-0.24,0],[0.24,0],[0,0.125]] }),
      part('dial', { shape: 'cylinder', size: [0.4,0.4,0.012], at: [0,-0.16,z], rotate: [90,0,0], surface: '#fff3d4' }),
      part('bezel', { shape: 'ring', size: [0.423,0.016,0.423], at: [0,-0.168,z-0.2115], surface: 'brass' }),
      part('minutes', { shape: 'box', size: [0.003,0.002,0.01], at: [0,-0.173,z+0.18],
        repeat: { count: 60, around: 'y', center: [0,0,z] }, surface: metal }),
      ['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'].map((text,i) => {
        const a = i*Math.PI/6
        return part('hour ' + i, { shape: 'text', font: 'serif', text, size: [0.013*text.length,0.002,0.034],
          at: [0.15*Math.sin(a),-0.173,z+0.15*Math.cos(a)-0.017], surface: metal })
      }),
      hands('hour hand',set.hour*30+set.minute/2,0.117,0.018,-0.178),
      hands('minute hand',set.minute*6,0.176,0.011,-0.184),
      part('pin', { shape: 'sphere', size: [0.028,0.026,0.028], at: [0,-0.181,z-0.014], surface: 'brass' }),
    ],
  }
}
`

export default text
