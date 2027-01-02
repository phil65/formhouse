import type { Opening, Part } from '../../house/schema.js'
import { PLINTH } from '../../house/schema.js'
import { chance, pick } from '../../scenery/dice.js'
import { clamp, roundCm } from '../project.js'
import { commercial } from './commercial.js'
import { type Front, type Stretch, tryPushOpening } from './front.js'
import { sign } from './sign.js'

const paint = ['#23534e', '#743b3b', '#284764', '#3b3b37', '#645137']

/** The text plane fits the lettering to both measures, including very long names. */
export function fascia(
  name: string | undefined,
  width: number,
  bottom: number,
  height: number,
  surface: string,
  depth = 0.13,
): Part[] {
  const parts: Part[] = [{ shape: 'box', size: [width, depth, height], at: [0, -depth / 2, bottom], surface }]
  if (name?.trim())
    parts.push({
      shape: 'text',
      text: name.trim(),
      size: [width - 0.32, 0, height * 0.85],
      at: [0, -depth - 0.01, bottom + height * 0.075],
      surface: '#fff5da',
    })
  return parts
}

/** A run of shop windows with a glazed door in one bay. */
export function glazing(
  { id, length, height, isFront }: Stretch,
  top: number,
  bays: number,
  entrance: number,
  surface: string,
): Opening[] {
  const openings: Opening[] = []
  const step = (length - 0.36) / bays
  for (let i = 0; i < bays; i++) {
    const door = isFront && i === entrance
    const width = roundCm(Math.min(door ? 2.6 : 4, step - 0.22))
    const sill = door ? 0 : 0.2
    tryPushOpening(openings, length, height, {
      id: door ? `${id}-door` : `${id}-w${i + 1}`,
      type: door ? 'glassdoor' : 'window',
      at: roundCm(0.18 + (i + 0.5) * step),
      width,
      height: roundCm(top - sill),
      sill,
      surface,
      panes: width < 1.3 ? 1 : width < 2.5 || door ? 2 : 3,
    })
  }
  return openings
}

export function doorstep(door: Opening, length: number, depth: number): Part {
  return {
    shape: 'box',
    size: [door.width + 0.32, depth, PLINTH],
    at: [door.at - length / 2, -depth / 2, -PLINTH],
    surface: 'stone:#b9b3a5',
  }
}

function awning(width: number, top: number, color: string): Part[] {
  const surface = 'stripes:' + color
  return [
    { shape: 'box', size: [width, 0.86, 0.035], at: [0, -0.5, top - 0.05], rotate: [12, 0, 0], surface },
    { shape: 'box', size: [width, 0.035, 0.11], at: [0, -0.92, top - 0.24], surface },
  ]
}

export const shop: Front = {
  is: [],
  make(at) {
    if (at.storey !== 0 || !at.isFront || at.height < 2.2) return commercial.make(at)
    const { length, height, name, seed } = at
    const shade = height >= 2.75 && chance(seed, 'awning') < 0.33
    const top = roundCm(clamp(height - (shade ? 0.5 : 0.67), 1.9, 2.38))
    const bays = Math.max(1, Math.round(length / 2.1))
    const color = pick(paint, seed)
    const openings = glazing(at, top, bays, seed < 0.5 ? 0 : bays - 1, color)
    const width = length - 0.28
    const parts = fascia(name, width, top + 0.08, Math.min(0.54, height - top - 0.1), color)
    const door = openings.find((o) => o.type === 'glassdoor')
    if (door) parts.push(doorstep(door, length, 0.46))
    for (const side of [-1, 1]) {
      parts.push({
        shape: 'box',
        size: [0.12, 0.1, top + 0.08 + PLINTH],
        at: [(side * (width - 0.12)) / 2, -0.05, -PLINTH],
        surface: color,
      })
    }
    const signParts = sign(at, color)
    if (signParts.length) {
      // Roll up the awning so someone coming along the pavement can see the sign.
      const surface = shade ? 'stripes:' + color : color
      parts.push({ shape: 'box', size: [width, 0.18, 0.09], at: [0, -0.09, top], surface }, ...signParts)
    } else if (shade) parts.push(...awning(width, top, color))
    else parts.push({ shape: 'box', size: [width, 0.32, 0.07], at: [0, -0.16, top + 0.02], surface: color })
    return { openings, parts }
  },
}
