import type { Opening } from '../../house/schema.js'
import { clamp, roundCm } from '../project.js'
import { type Front, fitWidth, tryPushOpening } from './front.js'

export const church: Front = {
  is: ['church'],
  make(at) {
    const isGround = at.storey === 0
    const { id, length, height, isFront } = at
    const openings: Opening[] = []
    if (length < 2.2) return { openings: [] }
    const margin = 0.75
    const usable = length - 2 * margin
    if (usable < 0.7) return { openings: [] }
    const baySpacing = 3.4
    const bays = Math.max(1, Math.min(10, Math.round(usable / baySpacing)))
    const step = usable / bays
    const maxW = bays === 1 ? length - 0.6 : step - 0.45
    const doorBay = isGround && isFront && height >= 2.2 ? Math.floor(bays / 2) : -1

    const sill = roundCm(clamp(height * 0.22, 0.7, Math.max(0.7, height - 1.35)))
    const winH = roundCm(clamp(height - sill - 0.25, 0.95, Math.min(3.4, height - sill - 0.2)))

    for (let i = 0; i < bays; i++) {
      const at = roundCm(margin + (i + 0.5) * step)
      if (i === doorBay) {
        const doorW = fitWidth(1.6, 1.0, Math.min(1.7, maxW))
        const doorH = roundCm(clamp(Math.min(2.6, height - 0.25), 1.95, 2.7))
        if (doorW) {
          tryPushOpening(openings, length, height, {
            id: `${id}-door`,
            type: 'door',
            at,
            width: doorW,
            height: doorH,
            sill: 0,
            arch: roundCm(clamp(doorW * 0.4, 0.2, doorH * 0.35)),
          })
        }
        continue
      }
      const w = fitWidth(0.92, 0.6, Math.min(1.0, maxW))
      if (!w) continue
      tryPushOpening(openings, length, height, {
        id: `${id}-w${i + 1}`,
        type: 'window',
        at,
        width: w,
        height: winH,
        sill,
        panes: 1,
        arch: roundCm(clamp(w * 0.55, 0.15, winH * 0.38)),
      })
    }
    return { openings }
  },
}
