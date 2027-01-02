/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.18,
    maximum: 2.1,
    multipleOf: 0.01,
    default: 0.46,
  },
  stand: {
    type: 'string',
    enum: ['table', 'floor'],
    default: 'table',
  },
  longitude: {
    type: 'integer',
    minimum: -180,
    maximum: 179,
    default: 5,
    description: 'Longitude facing the front',
  },
  ocean: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#497e94',
  },
  land: {
    type: 'string',
    format: 'color',
    default: '#dbbf83',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
}

const text: string = `import type { Dice, OptionsOf, P3, Where } from 'formhouse/piece'

export const meta = {
  about: 'A world globe on a tilted axis in a meridian ring, for a desk or the floor',
  roles: ['ornament'],
  tags: ['wood', 'metal', 'victorian'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.18, maximum: 2.1, multipleOf: 0.01, default: 0.46 },
  stand: { type: 'string', enum: ['table','floor'], default: 'table' },
  longitude: { type: 'integer', minimum: -180, maximum: 179, default: 5, description: 'Longitude facing the front' },
  ocean: { type: 'string', means: 'color', format: 'color', default: '#497e94' },
  land: { type: 'string', format: 'color', default: '#dbbf83' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
} as const

// The west and east coasts at successive latitudes, in degrees.
const MAP = {
  Africa: [[-35,18,27],[-23,13,35],[-6,12,39],[3,9,44],[10,-14,51],[15,-17,39],[30,-10,32],[36,-3,14]],
  Europe: [[36,-8,2],[43,-9,39],[50,0,59],[57,8,58],[67,13,53],[71,22,29]],
  Asia: [[8,76,80],[21,70,89],[26,55,108],[34,40,122],[45,39,134],[54,59,139],[65,55,170],[74,79,115]],
  Arabia: [[13,44,47],[23,40,59],[31,34,48]],
  Indochina: [[1,103,105],[12,98,109],[24,91,116]],
  Australia: [[-39,141,148],[-31,115,153],[-22,114,150],[-14,129,143],[-11,131,135]],
  North: [[8,-83,-78],[17,-104,-89],[26,-113,-98],[32,-118,-81],[45,-125,-65],[55,-132,-58],[65,-164,-69],[73,-156,-92]],
  South: [[-55,-72,-66],[-39,-74,-61],[-23,-71,-43],[-8,-80,-35],[0,-80,-50],[9,-75,-60],[12,-73,-69]],
  Greenland: [[60,-47,-43],[70,-55,-22],[79,-68,-17],[83,-44,-28]],
  Madagascar: [[-25,44,46],[-19,44,49],[-12,48,49]],
  Japan: [[32,130,132],[37,136,141],[44,141,145]],
}

export default function globe(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { longitude, ocean, land } = set
  const wood = 'wood:' + set.wood, metal = 'metal:' + set.metal
  const floor = set.stand === 'floor'
  const d = set.width / (floor ? 1.359 : 1.16)
  const h = floor ? 0.57 : d*0.34, z = h+0.58*d
  const rad = Math.PI/180
  const line = Math.max(0.001, 0.0044*d), coastThick = Math.max(0.001, 0.006*d)
  const coast = ([lat,west,east]: number[]) => Array.from({ length: 15 }, (_,i): P3 => {
    const a = (west!+(east!-west!)*i/14-longitude)*rad
    const radius = d*0.502*Math.cos(lat!*rad)
    return [radius*Math.sin(a),-radius*Math.cos(a),d*0.502*Math.sin(lat!*rad)]
  })
  return {
    name: 'Globe',
    parts: [
      part('stand', { shape: 'turned', size: [0.79*d,0.79*d,h], surface: wood,
        profile: [[1,0],[1,0.07],[0.92,0.12],[0.46,0.19],[0.18,0.26],[0.15,0.62],[0.29,0.76],[0.17,0.89],[0.26,1]] }),
      part('meridian', { shape: 'ring', size: [1.16*d,0.037*d,1.16*d], at: [0,0,h], thick: 0.03*d, surface: metal }),
      part('sea', { shape: 'sphere', size: [d,d,d], at: [0,0,z-0.5*d], surface: ocean }),
      group('earth', { at: [0,0,z], rotate: [0,23.4,0], parts: [
        part('longitude', { shape: 'ring', size: [1.006*d,line,1.006*d], at: [0,0,-0.503*d],
          repeat: { count: 6, around: 'z', angle: 150 }, surface: '#c4b38c' }),
        [-60,-30,0,30,60].map(lat => {
          const width = 1.006*d*Math.cos(lat*rad)
          return part('latitude '+lat, { shape: 'ring', size: [width,width,line],
            at: [0,0,d*(0.502*Math.sin(lat*rad)-0.0022)], surface: '#c4b38c' })
        }),
        Object.entries(MAP).map(([name,edges]) => part(name, { shape: 'sheet', lines: edges.map(coast), thick: coastThick, surface: land })),
        [-1,1].map(side => part('axle '+side, { shape: 'tube', thick: d*0.031, surface: 'brass',
          path: [[0,0,0.499*d*side],[0,0,0.59*d*side]] })),
      ] }),
      floor && [
        part('bracket', { shape: 'tube', path: [[0.56*d,0,z],[0.61*d,0,z]], thick: 0.035*d, mirror: 'x', surface: metal }),
        part('horizon', { shape: 'ring', size: [d*1.35,d*1.35,d*0.048], at: [0,0,z-d*0.024], thick: d*0.095, surface: wood }),
        part('rim', { shape: 'ring', size: [d*1.359,d*1.359,d*0.012], at: [0,0,z-d*0.006], surface: metal }),
      ],
    ],
  }
}
`

export default text
