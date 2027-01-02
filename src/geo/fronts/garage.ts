import type { Opening } from '../../house/schema.js'
import { clamp, roundCm } from '../project.js'
import { type Front, tryPushOpening } from './front.js'

export const garage: Front = {
  is: ['garage'],
  make(at) {
    const isGround = at.storey === 0
    const { id, length, height, isFront } = at
    const openings: Opening[] = []
    if (isGround && isFront) {
      if (length >= 3.2 && height >= 2.3) {
        const doorH = roundCm(clamp(Math.min(2.1, height - 0.2), 1.9, 2.15))
        if (length >= 7.4) {
          const w = 2.6
          tryPushOpening(openings, length, height, {
            id: `${id}-garage-1`,
            type: 'garage',
            at: roundCm(length * 0.3),
            width: w,
            height: doorH,
            sill: 0,
          })
          tryPushOpening(openings, length, height, {
            id: `${id}-garage-2`,
            type: 'garage',
            at: roundCm(length * 0.7),
            width: w,
            height: doorH,
            sill: 0,
          })
        } else {
          const w = roundCm(clamp(length - 0.7, 2.5, 2.8))
          tryPushOpening(openings, length, height, {
            id: `${id}-garage`,
            type: 'garage',
            at: roundCm(length / 2),
            width: w,
            height: doorH,
            sill: 0,
          })
        }
        return { openings }
      }
      if (length >= 1.8 && height >= 2.05) {
        const doorH = roundCm(clamp(Math.min(2.05, height - 0.2), 1.8, 2.1))
        tryPushOpening(openings, length, height, {
          id: `${id}-door`,
          type: 'door',
          at: roundCm(length / 2),
          width: 0.95,
          height: doorH,
          sill: 0,
        })
      }
      return { openings }
    }
    if (length < 5.5 || height < 2.2) return { openings: [] }
    const margin = 0.9
    const usable = length - 2 * margin
    const bays = Math.max(1, Math.min(4, Math.floor(usable / 3.8)))
    const step = usable / bays
    const h = 0.65
    const sill = roundCm(clamp(height - 0.9, 1.2, height - h - 0.15))
    for (let i = 0; i < bays; i++) {
      tryPushOpening(openings, length, height, {
        id: `${id}-w${i + 1}`,
        type: 'window',
        at: roundCm(margin + (i + 0.5) * step),
        width: 0.9,
        height: h,
        sill,
        panes: 1,
      })
    }
    return { openings }
  },
}
