/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1.1,
    maximum: 3.2,
    multipleOf: 0.1,
    default: 1.9,
  },
  height: {
    type: 'number',
    minimum: 1.9,
    maximum: 2.5,
    multipleOf: 0.05,
    default: 2.2,
  },
  glazed: {
    type: 'boolean',
    default: false,
  },
  goods: {
    type: 'string',
    enum: ['china', 'jars', 'empty'],
    default: 'china',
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
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, P2, Where } from 'formhouse/piece'

export const meta = {
  about: 'A kitchen dresser with cupboards and open or glazed shelves of china or pantry jars',
  roles: ['shelf', 'counter'],
  tags: ['wood', 'glass', 'cosy'],
} as const

export const options = {
  width: { type: 'number', minimum: 1.1, maximum: 3.2, multipleOf: 0.1, default: 1.9 },
  height: { type: 'number', minimum: 1.9, maximum: 2.5, multipleOf: 0.05, default: 2.2 },
  glazed: { type: 'boolean', default: false },
  goods: { type: 'string', enum: ['china','jars','empty'], default: 'china' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
} as const

export default function hutch(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, height, glazed, goods } = set
  const wood = 'wood:' + set.wood, metal = 'metal:' + set.metal
  const bays = Math.round((width-0.08)/0.6), span = (width-0.08)/bays
  const step = (height-0.97)/3
  const door = (upper: boolean, i: number) => {
    const z = upper ? 0.925 : 0.11, h = upper ? height-0.98 : 0.752
    const y = upper ? -0.045 : -0.235, edge = span/2-0.006, side = i%2 ? 1 : -1
    const joint: Joint = { name: 'door', at: [side*edge,-0.01,0], turn: side*84 }
    const panel = (r: number): P2[] => [[r-edge,r],[edge-r,r],[edge-r,h-r],[r-edge,h-r]]
    return group((upper ? 'upper ' : 'lower ') + (i+1), { at: [(i+0.5-bays/2)*span,y,z], parts: [
      part('frame', { shape: 'outline', outline: panel(0), holes: [panel(0.048)], thick: 0.02, bevel: 0.003, surface: wood,
        joint }),
      part('panel', { shape: 'box', size: [2*edge-0.096,0.008,h-0.096], at: [0,0.004,0.048], surface: upper ? 'glass' : wood,
        joint }),
      part('knob', { shape: 'sphere', size: [0.032,0.036,0.032], at: [-side*(edge-0.024),-0.026,upper ? 0.115 : h-0.15],
        surface: metal, joint }),
    ] })
  }
  const contents = (row: number, bay: number) => {
    const key = 'shelf ' + (row+1) + ' bay ' + (bay+1)
    const n = Math.floor((span-0.025)/0.135)
    const diameter = Math.min(0.265,step-0.052,(span-0.06)/2)
    const china = 'ceramic:#fff5de'
    return group(key, { at: [(bay+0.5-bays/2)*span,0,0.92+row*step], parts: goods === 'jars'
      ? Array.from({ length: n }, (_,i) => {
          const h = dice.between(key+i,0.13,0.21), x = (i+0.5-n/2)*0.135
          const color = dice.pick('glaze '+key+i,['#b96238','#768969','#cf9849','#864238'])
          return [
            part('jar '+i, { shape: 'turned', size: [0.115,0.115,h], at: [x,0.11,0], surface: 'ceramic:'+color,
              profile: [[0.86,0],[1,0.06],[1,0.8],[0.8,0.92],[0.8,1]] }),
            part('label '+i, { shape: 'box', size: [0.052,0.01,0.04], at: [x,0.056,h*0.35], surface: '#faedce' }),
            part('lid '+i, { shape: 'cylinder', size: [0.101,0.101,0.018], at: [x,0.11,h], surface: metal }),
          ]
        })
      : [
          part('stop', { shape: 'box', size: [span-0.034,0.014,0.014], at: [0,0.231,0], round: 0.003, surface: wood }),
          part('plate', { shape: 'cylinder', size: [diameter,diameter,0.017], rotate: [90,0,0], mirror: 'x',
            at: [span/4,0.255,diameter/2], surface: china }),
          part('rim', { shape: 'ring', size: [diameter-0.034,0.005,diameter-0.034], at: [span/4,0.237,0.017],
            mirror: 'x', surface: '#42638b' }),
          part('bowl', { shape: 'body', hollow: 0.007, at: [0,0.084,0], surface: china,
            sections: [[0,0.083,0.083],[0.028,0.14,0.14],[0.088,0.187,0.187]] }),
          part('lip', { shape: 'ring', size: [0.188,0.188,0.006], at: [0,0.084,0.083], surface: '#42638b' }),
        ] })
  }
  return {
    name: 'Kitchen dresser',
    parts: [
      part('plinth', { shape: 'box', size: [width-0.14,0.46,0.08], surface: wood }),
      part('bottom', { shape: 'box', size: [width-0.06,0.5,0.025], at: [0,0.025,0.08], surface: wood }),
      part('back', { shape: 'box', size: [width-0.06,0.02,0.765], at: [0,0.265,0.105], surface: wood }),
      part('sides', { shape: 'box', size: [0.02,0.48,0.765], at: [(width-0.08)/2,0.015,0.105], mirror: 'x', surface: wood }),
      Array.from({ length: bays-1 }, (_,i) => group('stile '+i, { at: [(i+1-bays/2)*span,0,0], parts: [
        part('lower', { shape: 'box', size: [0.036,0.024,0.765], at: [0,-0.213,0.105], surface: wood }),
        glazed && part('upper', { shape: 'box', size: [0.036,0.024,3*step], at: [0,-0.023,0.92], surface: wood }),
      ] })),
      part('shelf', { shape: 'box', size: [width-0.1,0.45,0.023], at: [0,0.03,0.47], surface: wood, rest: true }),
      part('counter', { shape: 'box', size: [width,0.55,0.05], at: [0,0,0.87], bevel: 0.008, surface: wood, rest: true }),
      part('upper back', { shape: 'box', size: [width-0.06,0.02,3*step], at: [0,0.265,0.92], surface: wood }),
      part('uprights', { shape: 'box', size: [0.02,0.29,3*step], at: [(width-0.08)/2,0.11,0.92], mirror: 'x', surface: wood }),
      part('boards', { shape: 'box', size: [width-0.1,0.264,0.024], at: [0,0.123,0.896+step],
        repeat: { count: 2, step: [0,0,step] }, surface: wood, rest: true }),
      part('crown', { shape: 'box', size: [width,0.36,0.05], at: [0,0.095,height-0.05], bevel: 0.009, surface: wood }),
      Array.from({ length: bays }, (_,i) => [door(false,i),glazed && door(true,i),
        goods !== 'empty' && [0,1,2].map(row => contents(row,i))]),
    ],
  }
}
`

export default text
