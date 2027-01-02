import { PLINTH } from '../../house/schema.js'
import { clamp, roundCm } from '../project.js'
import { commercial } from './commercial.js'
import type { Front } from './front.js'
import { doorstep, fascia, glazing } from './shop.js'

const panel = '#1c4852'
const trim = '#e9ad45'

export const supermarket: Front = {
  is: ['supermarket'],
  shop: true,
  defaultStoreys: 1,
  make(at) {
    if (at.storey > 0) return commercial.make(at)
    const { length, height, isFront, isStreet, name } = at
    if (!isStreet || height < 2.2) return { openings: [] }
    const bays = 2 * Math.floor((length + 0.6) / 5.8) + 1
    const top = roundCm(clamp(height - 0.85, 1.9, 2.85))
    const openings = glazing(at, top, bays, Math.floor(bays / 2), panel)
    const width = length - 0.16
    const parts = fascia(isFront ? name : undefined, width, top + 0.1, Math.min(0.7, height - top - 0.12), panel, 0.22)
    parts.push({ shape: 'box', size: [width, 0.25, 0.075], at: [0, -0.125, top + 0.03], surface: trim })
    const door = openings.find((o) => o.type === 'glassdoor')
    if (door) {
      parts.push(doorstep(door, length, 1.08))
      const canopy = Math.min(width, 5.4)
      parts.push({ shape: 'box', size: [canopy, 1.05, 0.09], at: [0, -0.525, top + 0.02], surface: panel })
      for (const side of [-1, 1]) {
        parts.push({
          shape: 'box',
          size: [0.105, 0.16, top + PLINTH + 0.02],
          at: [side * (door.width / 2 + 0.08), -0.08, -PLINTH],
          surface: panel,
        })
        parts.push({
          shape: 'box',
          size: [0.13, 0.13, top + 0.02 + PLINTH],
          at: [side * (canopy / 2 - 0.12), -0.89, -PLINTH],
          surface: panel,
        })
      }
    }
    return { openings, parts }
  },
}
