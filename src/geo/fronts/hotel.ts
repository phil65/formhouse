import { PLINTH, type Opening, type Part } from '../../house/schema.js'
import { pick } from '../../scenery/dice.js'
import { clamp, roundCm } from '../project.js'
import { box, windows } from './fittings.js'
import { type Front, type Stretch, tryPushOpening } from './front.js'
import { doorstep, fascia } from './shop.js'

const brass = 'metal:#d6aa63'
const frame = '#373838'

function rooms(at: Stretch, quiet: boolean) {
  const { id, length, height } = at
  const openings: Opening[] = []
  const count = Math.max(1, Math.round(length / (quiet ? 2.85 : 3.25)))
  const step = length / count
  const width = roundCm(Math.min(step - 0.85, quiet ? 1.22 : 1.65))
  const sill = quiet ? 0.83 : 0.62
  for (let i = 0; i < count; i++) {
    tryPushOpening(openings, length, height, {
      id: id + '-w' + (i + 1),
      type: 'window',
      at: roundCm(step * (i + 0.5)),
      width,
      height: roundCm(Math.min(height - sill - 0.32, quiet ? 1.48 : 1.92)),
      sill,
      surface: frame,
      panes: 2,
    })
  }
  return openings
}

function hangingSign({ height, length, name, seed }: Stretch, color: string): Part[] {
  const x = (seed < 0.5 ? 1 : -1) * (length / 2 - 0.22)
  const high = Math.min(3.2, height - 0.16)
  const parts: Part[] = [
    box(brass, [0.17, 0.66, high], [x, -0.57, 0.08]),
    box(color, [0.19, 0.6, high - 0.1], [x, -0.57, 0.13]),
  ]
  for (const side of [-1, 1]) {
    parts.push(box(frame, [0.09, 0.24, 0.08], [x, -0.12, side < 0 ? 0.24 : high - 0.16]))
    if (name?.trim())
      parts.push({
        shape: 'text',
        text: name.trim(),
        size: [high - 0.26, 0, 0.5],
        at: [x + side * 0.105, -0.57 - side * 0.25, high / 2 + 0.08],
        rotate: [0, 90, side * 90],
        surface: '#fff0bd',
        font: 'serif',
        glow: true,
      })
  }
  return parts
}

function entrance(at: Stretch, quiet: boolean, color: string) {
  const { id, length, height, name } = at
  const openings: Opening[] = []
  const top = roundCm(clamp(height - 0.64, 1.9, quiet ? 2.24 : 2.55))
  const width = roundCm(Math.min(length - 0.84, quiet ? 1.68 : 2.56))
  const door: Opening = {
    id: id + '-door',
    type: 'glassdoor',
    at: roundCm(length / 2),
    width,
    height: top,
    sill: 0,
    panes: 2,
    surface: color,
  }
  if (!tryPushOpening(openings, length, height, door)) return { openings }
  const span = (length - width) / 2
  const sill = quiet ? 0.58 : 0.23
  windows(openings, at, 0.28, span - 0.38, sill, top, color)
  windows(openings, at, length - span + 0.38, length - 0.28, sill, top, color)

  const wide = Math.min(length - 0.16, quiet ? 2.9 : 4.7)
  const depth = quiet ? 0.92 : 1.62
  const band = Math.min(0.55, height - top - 0.08)
  const parts = fascia(name, wide, top + 0.05, band, color, depth)
  for (const part of parts)
    if (part.shape === 'text') {
      part.font = 'serif'
      part.glow = !quiet
    }
  parts.push(doorstep(door, length, 0.72))
  parts.push(box(brass, [wide, depth + 0.04, 0.04], [0, -depth / 2 - 0.02, top + 0.02]))
  if (!quiet) {
    const step = wide / 7
    parts.push({
      ...box('#fff1bd', [0.11, 0.11, 0.02], [-3 * step, -depth + 0.2, top + 0.005]),
      repeat: { count: 7, step: [step, 0, 0] },
      glow: true,
    })
  }
  for (const side of [-1, 1]) {
    const x = side * (width / 2 + 0.18)
    parts.push(box(color, [0.26, 0.25, top + PLINTH + 0.02], [x, -0.125, -PLINTH]))
    parts.push(box(brass, [0.05, 0.03, top + PLINTH + 0.02], [x, -0.265, -PLINTH]))
    if (!quiet) parts.push({ ...box('#ffe4a0', [0.11, 0.1, 0.54], [x, -0.32, 1.32]), glow: true })
  }
  return { openings, parts }
}

function lodging(is: string[], quiet: boolean): Front {
  return {
    is,
    shop: true,
    preferWide: true,
    make(at) {
      const color = pick(['#26394e', '#21453c', '#682539', '#423234'], at.seed)
      if (!at.storey && at.isFront && at.height >= 2.2) return entrance(at, quiet, color)
      const openings = rooms(at, quiet)
      if (at.storey === 1 && at.isFront && !quiet) return { openings, parts: hangingSign(at, color) }
      return { openings }
    },
  }
}

export const hotel = lodging(['hotel', 'hostel'], false)
export const guestHouse = lodging(['guest_house'], true)
