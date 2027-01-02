/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  hooks: {
    type: 'integer',
    minimum: 2,
    maximum: 6,
    default: 4,
  },
  junior: {
    type: 'boolean',
    default: false,
    description: 'Lower bench and shorter coats',
  },
  shelf: {
    type: 'boolean',
    default: true,
    description: 'Hat shelf',
  },
  pad: {
    type: 'boolean',
    default: true,
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
  },
  fabric: {
    type: 'string',
    format: 'color',
    default: '#6f8a80',
    description: 'First coat and seat pad',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Second coat',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A hall stand with coats on pegs, hats, a bench and shoes underneath',
  roles: ['coatrack', 'bench'],
  tags: ['wood', 'cloth', 'cosy'],
} as const

export const options = {
  hooks: { type: 'integer', minimum: 2, maximum: 6, default: 4 },
  junior: { type: 'boolean', default: false, description: 'Lower bench and shorter coats' },
  shelf: { type: 'boolean', default: true, description: 'Hat shelf' },
  pad: { type: 'boolean', default: true },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  fabric: { type: 'string', format: 'color', default: '#6f8a80', description: 'First coat and seat pad' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Second coat' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
} as const

export default function hallstand(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { hooks, junior, pad, shelf } = set
  const wood = 'wood:' + set.wood, metal = 'metal:' + set.metal
  const pitch = junior ? 0.365 : 0.42, width = pitch*hooks+0.08
  const seat = junior ? 0.31 : 0.42, rail = junior ? 1.22 : 1.72
  const colors = [set.fabric,set.accent,'#743337','#314559','#74774b','#423735']
  const place = (i: number) => {
    const cloth = 'fabric:' + colors[i]
    const long = dice.between('hem '+i,0.78,1.04)*(junior ? 0.65 : 1)
    const w = pitch*0.68
    return group('peg ' + (i+1), { at: [(i+0.5-hooks/2)*pitch,0,rail], parts: [
      part('hook', { shape: 'tube', path: [[0,0.19,0],[0,0.06,0],[0,0.045,0.035]], bend: 0.016, thick: 0.017, surface: metal }),
      part('loop', { shape: 'ring', size: [0.047,0.008,0.064], at: [0,0.083,-0.047], surface: '#654832' }),
      part('coat', { shape: 'body', square: 0.38, at: [0,0.083,0], surface: cloth,
        sections: [[-long,w,0.14],[-long*0.53,w*0.82,0.117],[-0.14,w,0.132],[-0.085,w*0.86,0.115],[-0.052,0.105,0.092]] }),
      part('collar', { shape: 'ring', size: [0.149,0.122,0.032], at: [0,0.083,-0.074], surface: cloth }),
      part('sleeve', { shape: 'tube', path: [[w*0.34,0.082,-0.14],[w*0.56,0.08,-long*0.35],[w*0.54,0.012,-long*0.79]],
        thick: 0.09, top: 0.76, mirror: 'x', surface: cloth }),
      part('lapels', { shape: 'outline', outline: [[0,-0.24],[0.076,-0.125],[0.045,-0.068]], thick: 0.016,
        at: [0,0.018,0], mirror: 'x', surface: cloth }),
      part('buttons', { shape: 'sphere', size: [0.014,0.012,0.014], at: [0,0.022,-0.25],
        repeat: { count: 4, step: [0,0,-long*0.115] }, surface: metal }),
      shelf && i%2===0 && [
        part('brim', { shape: 'cylinder', size: [0.275,0.277,0.012], at: [0,0.093,0.139], surface: cloth }),
        part('hat', { shape: 'body', at: [0,0.093,0.151], sections: [[0,0.185,0.2],[0.078,0.16,0.18],[0.096,0.13,0.138]], surface: cloth }),
        part('band', { shape: 'ring', size: [0.19,0.206,0.022], thick: 0.006, at: [0,0.093,0.154], surface: '#463127' }),
      ],
      part('shoe', { shape: 'body', at: [0.062,-0.06,0.07-rail], mirror: 'x', surface: i%2 ? 'leather:#764432' : 'leather:#34323a',
        sections: [[0,0.101,0.25],[0.056,0.104,0.25],[0.091,0.092,0.134,0,0.046],[0.153,0.096,0.116,0,0.057]], hollow: 0.009 }),
    ] })
  }
  return {
    name: 'Hall stand',
    parts: [
      part('ends', { shape: 'box', size: [0.04,0.46,seat], at: [width/2-0.02,0,0], mirror: 'x', round: 0.005, surface: wood }),
      part('rack', { shape: 'box', size: [width-0.08,0.37,0.025], at: [0,0,0.045], surface: wood }),
      part('seat', { shape: 'box', size: [width,0.48,0.035], at: [0,0,seat], round: 0.006, rest: true, surface: wood }),
      pad && part('pad', { shape: 'box', size: [width-0.1,0.37,0.056], at: [0,-0.037,seat+0.035], round: 0.022, rest: true, surface: 'fabric:'+set.fabric }),
      part('posts', { shape: 'box', size: [0.04,0.05,rail-seat+0.075], at: [width/2-0.02,0.21,seat+0.035], mirror: 'x', surface: wood }),
      part('rail', { shape: 'box', size: [width-0.08,0.04,0.18], at: [0,0.21,rail-0.07], surface: wood }),
      shelf && part('shelf', { shape: 'box', size: [width,0.31,0.029], at: [0,0.08,rail+0.11], bevel: 0.005, surface: wood, rest: true }),
      Array.from({ length: hooks }, (_,i) => place(i)),
    ],
  }
}
`

export default text
