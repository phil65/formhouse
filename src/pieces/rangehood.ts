/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1.2,
    maximum: 2,
    multipleOf: 0.1,
    default: 1.6,
    description: 'Length of range',
  },
  metal: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#3b3d40',
    description: 'Oven doors and hotplates',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Enamel pots',
  },
  pots: {
    type: 'boolean',
    default: true,
    description: 'Saucepans on the hotplates',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A professional range with stockpots under a broad extractor canopy',
  roles: ['cooking'],
  tags: ['industrial', 'metal'],
} as const

export const options = {
  width: { type: 'number', minimum: 1.2, maximum: 2, multipleOf: 0.1, default: 1.6, description: 'Length of range' },
  metal: { type: 'string', means: 'color', format: 'color', default: '#3b3d40', description: 'Oven doors and hotplates' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Enamel pots' },
  pots: { type: 'boolean', default: true, description: 'Saucepans on the hotplates' },
} as const

export default function rangehood(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const box = (name: string, w: number, d: number, h: number, x: number, y: number, z: number, surface: string, rest = false) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y,z], surface, rest })
  const disc = (name: string, diameter: number, h: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,h], at: [x,y,z], surface })
  const face = (name: string, diameter: number, d: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,d], at: [x,y,z], rotate: [90,0,0], surface })
  const w = set.width, size = Math.floor(w/0.4+0.01)
  const steel = 'metal:#b8c2c5', iron = 'metal:' + set.metal
  return {
    name: 'Commercial range',
    parts: [
      box('foot',w-0.09,0.71,0.12,0,0,0,iron),
      box('body',w,0.8,0.72,0,0,0.12,steel),
      box('top',w,0.84,0.055,0,0,0.84,iron,true),
      box('splashback',w,0.035,1.02,0,0.393,0.89,steel),
      box('hood',w,0.91,0.16,0,0,1.87,steel),
      part('canopy', { shape: 'outline', thick: w, rotate: 90, surface: steel,
        outline: [[-0.45,2.03],[0.45,2.03],[0.45,2.29],[0.04,2.29]] }),
      box('vent',w*0.68,0.37,0.105,0,0.245,2.29,iron),
      box('strip',w-0.12,0.08,0.018,0,-0.31,1.852,'#fff1c8'),
      [-1,1].map(s => [
        box('oven ' + s,w/2-0.06,0.039,0.5,s*w/4,-0.41,0.16,iron),
        box('glass ' + s,w/2-0.16,0.015,0.27,s*w/4,-0.431,0.235,'#232e32'),
        box('handle ' + s,w/2-0.14,0.066,0.039,s*w/4,-0.448,0.56,steel),
      ]),
      Array.from({ length: size }, (_,i) => {
        const x = (i-(size-1)/2)*w/size
        const y = i%2 ? -0.18 : 0.18
        const h = dice.pick('depth ' + i,[0.145,0.225,0.27])
        return [
          face('dial ' + i,0.074,0.04,x,-0.399,0.75,iron),
          disc('ring ' + i,0.3,0.024,x,y,0.895,steel),
          disc('burner ' + i,0.25,0.024,x,-y,0.895,steel),
          set.pots && [
            disc('pot ' + i,0.28,h,x,y,0.919,i%2 ? steel : 'metal:' + set.accent),
            box('ears ' + i,0.385,0.041,0.026,x,y,0.86+h,iron),
            disc('lid ' + i,0.294,0.023,x,y,0.919+h,steel),
            disc('knob ' + i,0.052,0.045,x,y,0.942+h,iron),
          ],
        ]
      }),
    ],
  }
}
`

export default text
