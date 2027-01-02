import { PLINTH } from '../../house/schema.js'
import type { Opening, Part } from '../../house/schema.js'
import { roundCm } from '../project.js'
import { civic } from './civic.js'
import { type Front, tryPushOpening } from './front.js'
import { doorstep, fascia } from './shop.js'

const red = '#bf2025'
const frame = '#303d46'

function post(x: number): Part[] {
  return [
    { shape: 'box', size: [0.14, 0.14, 0.95], at: [x, -0.41, -PLINTH], surface: '#efb82a' },
    { shape: 'box', size: [0.15, 0.15, 0.16], at: [x, -0.41, 0.5], surface: frame },
  ]
}

export const fireStation: Front = {
  is: ['fire_station'],
  defaultStoreys: 1,
  defaultGroundHeight: 4.8,
  preferWide: true,
  make(at) {
    const { id, length, height, storey, isFront, name } = at
    if (storey || !isFront || length < 4.2 || height < 2.2) return civic.make(at)

    const openings: Opening[] = []
    const entrance = length >= 5.8 ? 1.6 : 0
    const available = length - entrance - 0.3
    const gates = Math.max(1, Math.floor(available / 4))
    const step = available / gates
    const width = roundCm(Math.min(4, step - 0.4))
    const band = Math.min(0.7, height - 2)
    const top = roundCm(height - band - 0.1)
    const parts = fascia(name, length - 0.2, top + 0.08, band, frame, 0.28)
    for (let i = 0; i < gates; i++) {
      const gate: Opening = {
        id: `${id}-gate-${i + 1}`,
        type: 'garage',
        at: roundCm(0.15 + (i + 0.5) * step),
        width,
        height: top,
        sill: 0,
        surface: red,
      }
      if (!tryPushOpening(openings, length, height, gate)) continue
      const x = gate.at - length / 2
      parts.push({ shape: 'box', size: [width + 0.08, 1.5, 0.06], at: [x, -0.75, -PLINTH], surface: 'concrete' })
      parts.push(...post(x - step / 2))
      if (i === gates - 1) parts.push(...post(x + step / 2))
    }

    if (entrance) {
      const door: Opening = {
        id: `${id}-door`,
        type: 'glassdoor',
        at: roundCm(length - 1),
        width: 1.16,
        height: Math.min(2.35, top),
        sill: 0,
        surface: frame,
      }
      if (tryPushOpening(openings, length, height, door)) {
        const x = door.at - length / 2
        parts.push(doorstep(door, length, 0.96))
        parts.push({ shape: 'box', size: [1.6, 0.96, 0.09], at: [x, -0.48, door.height + 0.08], surface: red })
      }
    }
    return { openings, parts }
  },
}
