import type { Opening } from '../../house/schema.js'
import { clamp, roundCm } from '../project.js'
import { type Front, fitWidth, tryPushOpening } from './front.js'

export const civic: Front = {
  is: ['civic'],
  make(at) {
    const isGround = at.storey === 0
    const { id, length, height, isFront } = at
    const openings: Opening[] = []
    if (length < 2.2) return { openings: [] }
    const margin = 0.6
    const usable = length - 2 * margin
    if (usable < 0.9) return { openings: [] }
    const baySpacing = 2.7
    const bays = Math.max(1, Math.min(12, Math.round(usable / baySpacing)))
    const step = usable / bays
    const maxW = bays === 1 ? length - 0.55 : step - 0.42
    const doorBay = isGround && isFront && height >= 2.15 ? Math.floor(bays / 2) : -1
    const doorH = roundCm(clamp(Math.min(2.3, height - 0.25), 1.95, 2.4))
    const winH = roundCm(clamp(height - 1.15, 0.95, 1.85))
    const winSill = roundCm(clamp(0.85, 0.5, Math.max(0.5, height - winH - 0.2)))

    for (let i = 0; i < bays; i++) {
      const at = roundCm(margin + (i + 0.5) * step)
      if (i === doorBay) {
        const doorW = fitWidth(1.7, 1.0, Math.min(1.85, maxW))
        if (doorW) {
          tryPushOpening(openings, length, height, {
            id: `${id}-door`,
            type: 'glassdoor',
            at,
            width: doorW,
            height: doorH,
            sill: 0,
            panes: doorW >= 1.35 ? 2 : 1,
          })
        }
        continue
      }
      const w = fitWidth(1.65, 0.75, Math.min(1.8, maxW))
      if (!w) continue
      tryPushOpening(openings, length, height, {
        id: `${id}-w${i + 1}`,
        type: 'window',
        at,
        width: w,
        height: winH,
        sill: winSill,
        panes: w >= 1.65 ? 3 : w >= 1.1 ? 2 : 1,
      })
    }
    return { openings }
  },
}
