/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  game: {
    type: 'string',
    enum: ['pool', 'snooker'],
    default: 'pool',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  felt: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#267356',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Feet and sights',
  },
  cues: {
    type: 'boolean',
    default: true,
  },
}

const text: string = `import type { Cut, Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A pool or snooker table with six drop pockets, two cues and the balls set for the break',
  roles: ['play'],
  tags: ['wood', 'cloth'],
} as const

export const options = {
  game: { type: 'string', enum: ['pool','snooker'], default: 'pool' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  felt: { type: 'string', means: 'color', format: 'color', default: '#267356' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Feet and sights' },
  cues: { type: 'boolean', default: true },
} as const

const COLORS = ['#e9b223','#2656ae','#c92823','#62357c','#e97323','#178253','#852635','#171515']
const RACK = [1,10,3,4,8,12,14,2,11,6,7,9,5,13,15]

export default function billiards(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const pool = set.game === 'pool'
  const wood = 'wood:' + set.wood, felt = 'fabric:' + set.felt, metal = 'metal:' + set.metal
  const x = pool ? 1.143 : 1.7845, y = x/2, z = pool ? 0.76 : 0.8
  const d = pool ? 0.05715 : 0.0525, pocket = pool ? 0.138 : 0.116
  const baulk = -x+0.737
  const white = '#fff8df'
  const holes: Cut[] = [0,x+0.023].map(at => ({
    shape: 'cylinder', size: [pocket,pocket,0.34], at: [at,y+0.023,z-0.24], mirror: at ? 'xy' : 'y',
  }))
  const ball = (name: string, a: number, b: number, color: string, stripe = false) => [
    part(name, { shape: 'sphere', size: [d,d,d], at: [a,b,z], surface: stripe ? white : color }),
    stripe && part(name+' stripe', { shape: 'turned', size: [d+0.001,d+0.001,d*0.56], at: [a,b,z+d*0.22],
      profile: [[0.83,0],[0.96,0.25],[1,0.5],[0.96,0.75],[0.83,1]], surface: color }),
  ]
  return {
    name: pool ? 'Pool table' : 'Snooker table',
    parts: [
      [x-0.18,...(pool ? [] : [0.55])].map((a,i) => group('pair '+i, { parts: [
        part('foot', { shape: 'cylinder', size: [0.156,0.156,0.04], at: [a,y-0.145,0], mirror: 'xy', surface: metal }),
        part('leg', { shape: 'turned', size: [0.195,0.195,z-0.216], at: [a,y-0.145,0.04], mirror: 'xy', surface: wood,
          profile: [[0.75,0],[0.84,0.09],[0.52,0.22],[0.78,0.55],[0.96,0.65],[0.72,0.76],[1,0.83],[1,1]] }),
      ] })),
      part('apron', { shape: 'box', size: [2*x,2*y-0.16,0.12], at: [0,0,z-0.176], bevel: 0.015, surface: wood }),
      cutAll([
        part('slate', { shape: 'box', size: [2*x+0.3,2*y+0.3,0.048], at: [0,0,z-0.056], round: 0.009, surface: wood }),
        part('cloth', { shape: 'box', size: [2*x+0.1,2*y+0.1,0.008], at: [0,0,z-0.008], surface: felt }),
        part('side', { shape: 'box', size: [2*x+0.3,0.1,0.06], at: [0,y+0.1,z-0.008], mirror: 'y', round: 0.006, surface: wood }),
        part('end', { shape: 'box', size: [0.1,2*y+0.1,0.06], at: [x+0.1,0,z-0.008], mirror: 'x', round: 0.006, surface: wood }),
        part('long cushion', { shape: 'box', size: [2*x+0.1,0.05,0.042], at: [0,y+0.025,z], mirror: 'y', round: 0.008, surface: felt }),
        part('short cushion', { shape: 'box', size: [0.05,2*y,0.042], at: [x+0.025,0,z], mirror: 'x', round: 0.008, surface: felt }),
      ],holes),
      holes.map(({at,mirror},i) => part('pocket '+i, { shape: 'body', hollow: 0.006, surface: 'leather:#241c1c',
        at: [at![0],at![1],z-0.231], mirror, sections: [[0,0.081,0.081],[0.07,pocket,pocket],[0.175,pocket+0.012,pocket+0.012]] })),
      part('sights', { shape: 'cylinder', size: [0.016,0.016,0.002], at: [x/4,y+0.071,z+0.052], mirror: 'xy',
        repeat: { count: 3, step: [x/4,0,0] }, surface: metal }),
      !pool && [
        part('baulk', { shape: 'box', size: [0.005,2*y,0.001], at: [baulk,0,z], surface: white }),
        part('D', { shape: 'ring', size: [0.589,0.589,0.002], thick: 0.005, at: [baulk,0,z], from: 90, to: 270, surface: white }),
        ball('yellow',baulk,-0.292,COLORS[0]!),ball('brown',baulk,0,'#804220'),ball('green',baulk,0.292,COLORS[5]!),
        ball('blue',0,0,COLORS[1]!),ball('pink',x/2,0,'#ee879c'),ball('black',x-0.324,0,COLORS[7]!),
      ],
      ball('cue ball',pool ? -x/2 : baulk-0.16,0.09,white),
      [0,1,2,3,4].map(row => Array.from({ length: row+1 }, (_,i) => {
        const n = RACK[row*(row+1)/2+i]!
        return ball(pool ? 'ball '+n : 'red '+(i+row*(row+1)/2+1),x/2+d*(row*0.866026+(pool ? 0 : 1.02)),
          (i-row/2)*d,COLORS[pool ? (n-1)%8 : 2]!,pool && n>8)
      })),
      set.cues && [-1,1].map(side => group('cue '+side, { at: [0,side*(y+0.118),z+0.067], rotate: side*90, parts: [
        part('butt', { shape: 'tube', path: [[0,-0.73,0],[0,-0.26,-0.003]], thick: 0.03, top: 0.8, surface: '#452f24' }),
        part('shaft', { shape: 'tube', path: [[0,-0.26,-0.003],[0,0.73,-0.009]], thick: 0.024, top: 0.5, surface: 'wood:#e5be86' }),
      ] })),
    ],
  }
}
`

export default text
