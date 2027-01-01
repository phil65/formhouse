import type { Opening } from '../../house/schema.js'
import { clamp, roundCm } from '../project.js'
import { type Front, fitWidth, tryPushOpening } from './front.js'

export const industrial: Front = {
  is: ['industrial'],
  make(at) {
    const isGround = at.storey === 0
    const { id, length, height, isFront } = at
    const openings: Opening[] = []
    if (length < 2.4) return { openings: [] }
    const highClerestory = height >= 3.2
    const sill = highClerestory
      ? roundCm(clamp(height - 1.35, 1.85, height - 0.95))
      : roundCm(clamp(height - 1.15, 1.3, height - 0.8))
    const winH = roundCm(clamp(height - sill - 0.25, 0.6, 1.05))
    const margin = 0.7
    const usable = length - 2 * margin
    const baySpacing = 3.2
    const bays = Math.max(1, Math.min(12, Math.round(usable / baySpacing)))
    const step = usable / bays
    const doorBay = isGround && isFront && length >= 3.8 && height >= 2.5 ? Math.floor(bays / 2) : -1

    if (doorBay !== -1) {
      const doorAt = roundCm(margin + (doorBay + 0.5) * step)
      const doorW = roundCm(clamp(3.0, 2.5, Math.min(3.2, length - 1.0)))
      const doorH = roundCm(clamp(height - 0.35, 2.2, 2.8))
      tryPushOpening(openings, length, height, {
        id: `${id}-loading`,
        type: 'garage',
        at: doorAt,
        width: doorW,
        height: doorH,
        sill: 0,
      })
    }

    const maxW = bays === 1 ? length - 0.7 : step - 0.55
    for (let i = 0; i < bays; i++) {
      if (i === doorBay) continue
      const at = roundCm(margin + (i + 0.5) * step)
      const w = fitWidth(2.05, 0.9, Math.min(2.3, maxW))
      if (!w) continue
      tryPushOpening(openings, length, height, {
        id: `${id}-w${i + 1}`,
        type: 'window',
        at,
        width: w,
        height: winH,
        sill,
        panes: w >= 1.9 ? 3 : w >= 1.2 ? 2 : 1,
      })
    }
    return { openings }
  },
}
