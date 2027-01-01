import type { Opening } from '../../house/schema.js'
import { clamp, roundCm } from '../project.js'
import { type Front, fitWidth, tryPushOpening } from './front.js'

export const residential: Front = {
  is: ['residential'],
  make(at) {
    const isGround = at.storey === 0
    const { id, length, height, isFront } = at
    const openings: Opening[] = []
    if (length < 2.2) return { openings: [] }
    const margin = 0.65
    const usable = length - 2 * margin
    if (usable < 0.9) return { openings: [] }
    const baySpacing = 2.6
    const bays = Math.max(1, Math.min(12, Math.round(usable / baySpacing)))
    const step = usable / bays
    const maxW = bays === 1 ? length - 0.55 : step - 0.45
    const doorBay = isGround && isFront && height >= 2.05 ? Math.floor(bays / 2) : -1
    const doorH = roundCm(clamp(Math.min(2.15, height - 0.25), 1.85, 2.25))
    const winH = roundCm(clamp(height - 1.35, 0.85, 1.55))
    const winSill = roundCm(clamp(0.88, 0.45, Math.max(0.45, height - winH - 0.2)))

    for (let i = 0; i < bays; i++) {
      const at = roundCm(margin + (i + 0.5) * step)
      if (i === doorBay) {
        const doorW = fitWidth(1.05, 0.8, Math.min(1.15, maxW))
        if (doorW) {
          tryPushOpening(openings, length, height, {
            id: `${id}-door`,
            type: 'door',
            at,
            width: doorW,
            height: doorH,
            sill: 0,
          })
        }
        continue
      }
      const w = fitWidth(1.3, 0.65, Math.min(1.35, maxW))
      if (!w) continue
      tryPushOpening(openings, length, height, {
        id: `${id}-w${i + 1}`,
        type: 'window',
        at,
        width: w,
        height: winH,
        sill: winSill,
        panes: w >= 1.15 ? 2 : 1,
      })
    }
    return { openings }
  },
}
