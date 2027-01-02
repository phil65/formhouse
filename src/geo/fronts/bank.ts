import { PLINTH, type Opening, type Part } from '../../house/schema.js'
import { pick } from '../../scenery/dice.js'
import { clamp, roundCm } from '../project.js'
import { commercial } from './commercial.js'
import { box, windows } from './fittings.js'
import { type Front, tryPushOpening } from './front.js'
import { doorstep, fascia } from './shop.js'

const steel = 'metal:#abb2b4'
const dark = '#1b2932'

function cashMachine(x: number, color: string): Part[] {
  return [
    box(color, [0.76, 0.16, 1.74 + PLINTH], [x, -0.08, -PLINTH]),
    box(steel, [0.67, 0.12, 1.02], [x, -0.22, 0.56]),
    box(dark, [0.55, 0.04, 0.37], [x, -0.3, 1.06]),
    { ...box('#8ddbea', [0.4, 0.02, 0.28], [x, -0.33, 1.1]), glow: true },
    { ...box('#37647a', [0.21, 0.01, 0.014], [x - 0.04, -0.345, 1.2]), repeat: { count: 3, step: [0, 0, 0.045] } },
    box(dark, [0.28, 0.04, 0.055], [x - 0.06, -0.3, 0.72]),
    box(dark, [0.15, 0.04, 0.08], [x + 0.19, -0.3, 0.93]),
    { ...box('#8bfb93', [0.12, 0.02, 0.02], [x + 0.19, -0.33, 0.96]), glow: true },
    box(steel, [0.38, 0.18, 0.055], [x - 0.08, -0.37, 0.9]),
    box(dark, [0.17, 0.13, 0.01], [x - 0.08, -0.37, 0.955]),
    box(color, [0.8, 0.44, 0.08], [x, -0.22, 1.73]),
    { ...box('#edfffa', [0.69, 0.08, 0.04], [x, -0.4, 1.69]), glow: true },
  ]
}

export const bank: Front = {
  is: ['bank'],
  shop: true,
  make(at) {
    if (at.storey || !at.isStreet || at.height < 2.2 || at.length < 2.2) return commercial.make(at)
    const { id, length, height, seed, name, isFront } = at
    const openings: Opening[] = []
    const color = pick(['#1c435f', '#215456', '#593039', '#363844'], seed)
    const trim = pick(['metal:#c1b9a7', 'metal:#aaa8a1', 'metal:#d2cabc'], seed)
    const top = roundCm(clamp(height - 0.7, 1.9, 2.7))
    const parts = fascia(
      isFront ? name : undefined,
      length - 0.14,
      top + 0.05,
      Math.min(0.62, height - top - 0.08),
      isFront ? color : trim,
    )
    parts.push(box(steel, [length - 0.14, 0.22, 0.05], [0, -0.11, top]))
    let left = 0.28
    let right = length - 0.28
    if (isFront) {
      const width = roundCm(Math.min(length - 1.3, 1.84))
      const side = seed < 0.5 ? -1 : 1
      const center = side * (length / 2 - 0.26 - width / 2)
      const door: Opening = {
        id: id + '-door',
        type: 'glassdoor',
        at: roundCm(length / 2 + center),
        width,
        height: top,
        sill: 0,
        panes: width >= 1.4 ? 2 : 1,
        surface: dark,
      }
      if (!tryPushOpening(openings, length, height, door)) return { openings }
      const machine = center - side * (width / 2 + 0.52)
      parts.push(doorstep(door, length, 0.5))
      parts.push(box(trim, [0.96, 0.08, top + PLINTH], [machine, -0.04, -PLINTH]))
      parts.push(...cashMachine(machine, color))
      if (side < 0) left = length / 2 + machine + 0.6
      else right = length / 2 + machine - 0.6
    }
    windows(openings, at, left, right, 0.34, top, dark)
    for (const side of [-1, 1]) {
      parts.push(box(trim, [0.16, 0.1, top + PLINTH], [side * (length / 2 - 0.15), -0.05, -PLINTH]))
    }
    return { openings, parts }
  },
}
