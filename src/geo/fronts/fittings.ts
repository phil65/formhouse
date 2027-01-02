import type { Opening, P3, Part } from '../../house/schema.js'
import { roundCm } from '../project.js'
import { type Stretch, tryPushOpening } from './front.js'

export function box(surface: string, size: P3, at: P3): Part {
  return { shape: 'box', surface, size, at }
}

/** Divide the distance between two jambs into equal windows. */
export function windows(
  openings: Opening[],
  { id, length, height }: Stretch,
  left: number,
  right: number,
  sill: number,
  top: number,
  surface: string,
) {
  if (right <= left) return
  const count = Math.max(1, Math.round((right - left) / 2.8))
  const step = (right - left + 0.24) / count
  for (let i = 0; i < count; i++) {
    tryPushOpening(openings, length, height, {
      id: id + '-w' + (openings.length + 1),
      type: 'window',
      at: roundCm(left + step * (i + 0.5) - 0.12),
      width: roundCm(step - 0.24),
      height: roundCm(top - sill),
      sill,
      surface,
      panes: step > 3 ? 2 : 1,
    })
  }
}
