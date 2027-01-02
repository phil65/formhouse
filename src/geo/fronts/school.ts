import { PLINTH } from '../../house/schema.js'
import type { Opening, Part } from '../../house/schema.js'
import { clamp, roundCm } from '../project.js'
import { type Front, tryPushOpening } from './front.js'
import { doorstep, fascia } from './shop.js'

const frame = '#345963'
const entrance = '#a5462b'

export const school: Front = {
  is: ['school'],
  make({ id, length, height, storey, isFront, name }) {
    const openings: Opening[] = []
    const parts: Part[] = []
    const bays = Math.max(1, Math.round((length - 0.5) / 3))
    const step = (length - 0.5) / bays
    const width = roundCm(Math.min(2.65, step - 0.4))
    const entry = storey === 0 && isFront && height >= 2.2 ? Math.floor(bays / 2) : -1
    for (let i = 0; i < bays; i++) {
      const at = roundCm(0.25 + (i + 0.5) * step)
      if (i === entry) {
        const top = roundCm(clamp(height - 0.62, 1.9, 2.52))
        const x = at - length / 2
        const wide = Math.min(length - 0.2, step + 0.12)
        const door = Math.min(2.25, width)
        const opening: Opening = {
          id: `${id}-door`,
          type: 'glassdoor',
          at,
          width: door,
          height: top,
          sill: 0,
          panes: 2,
          surface: frame,
        }
        if (!tryPushOpening(openings, length, height, opening)) continue
        parts.push(doorstep(opening, length, 1.05))
        const canopy = fascia(name, wide, top + 0.05, Math.min(0.52, height - top - 0.08), entrance, 1.05)
        for (const part of canopy) part.at![0] += x
        parts.push(...canopy)
        for (const side of [-1, 1]) {
          parts.push({
            shape: 'box',
            size: [0.18, 0.34, top + 0.05 + PLINTH],
            at: [x + side * (door / 2 + 0.14), -0.17, -PLINTH],
            surface: entrance,
          })
        }
      } else {
        tryPushOpening(openings, length, height, {
          id: `${id}-w${i + 1}`,
          type: 'window',
          at,
          width,
          height: roundCm(Math.min(2.3, height - 1.08)),
          sill: 0.76,
          panes: width < 1.6 ? 2 : 3,
          surface: frame,
        })
      }
    }
    return { openings, parts }
  },
}
