import type { Opening } from '../../house/schema.js'
import { clamp, roundCm } from '../project.js'
import { type Front, fitWidth, tryPushOpening } from './front.js'
import { residential } from './residential.js'

export const commercial: Front = {
  is: ['commercial'],
  make(at) {
    if (at.storey !== 0 || !at.isStreet) return residential.make(at)
    const { id, length, height, isFront } = at
    const openings: Opening[] = []
    if (length < 2.2) return { openings: [] }
    const margin = 0.55
    const usable = length - 2 * margin
    if (usable < 0.9) return { openings: [] }
    const baySpacing = 2.75
    const bays = Math.max(1, Math.min(12, Math.round(usable / baySpacing)))
    const step = usable / bays
    const maxW = bays === 1 ? length - 0.55 : step - 0.38
    const doorBay = isFront && height >= 2.15 ? Math.floor(bays / 2) : -1
    const doorH = roundCm(clamp(Math.min(2.3, height - 0.25), 1.9, 2.4))
    const sill = 0.35
    const winH = roundCm(clamp(height - sill - 0.3, 1.1, 2.35))

    for (let i = 0; i < bays; i++) {
      const at = roundCm(margin + (i + 0.5) * step)
      if (i === doorBay) {
        const doorW = fitWidth(1.5, 0.9, Math.min(1.6, maxW))
        if (doorW) {
          tryPushOpening(openings, length, height, {
            id: `${id}-door`,
            type: 'glassdoor',
            at,
            width: doorW,
            height: doorH,
            sill: 0,
            panes: doorW >= 1.3 ? 2 : 1,
          })
        }
        continue
      }
      const w = fitWidth(2.1, 0.75, Math.min(2.2, maxW))
      if (!w) continue
      tryPushOpening(openings, length, height, {
        id: `${id}-w${i + 1}`,
        type: 'window',
        at,
        width: w,
        height: winH,
        sill,
        panes: w >= 1.85 ? 3 : w >= 1.1 ? 2 : 1,
      })
    }
    return { openings }
  },
}
