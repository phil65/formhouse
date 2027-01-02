import { PLINTH, type Opening, type Part } from '../../house/schema.js'
import { chance, pick } from '../../scenery/dice.js'
import { clamp, roundCm } from '../project.js'
import { type Front, type Stretch, tryPushOpening } from './front.js'
import { doorstep, fascia, shop } from './shop.js'

type Kind = 'cafe' | 'restaurant' | 'pub' | 'bar' | 'fast_food'

function food(kind: Kind, sill: number, spacing: number, colors: string[]): Front {
  return {
    is: [kind],
    shop: true,
    make(at) {
      if (at.storey || !at.isFront || at.height < 2.2 || at.length < 2.35) return shop.make(at)
      const { length, height, seed } = at
      const color = pick(colors, seed, 'color')
      const top = roundCm(clamp(height - (kind === 'fast_food' ? 0.8 : 0.6), 1.9, 2.45))
      const side = seed < 0.5 && length < 200 ? -1 : 1
      const openings = bays(at, kind, color, side, top, sill, spacing)
      const [door, ...windows] = openings
      const first = windows[0]
      if (!door || !first) return { openings }
      const parts = surround(at, door, color, kind)
      const start = first.at - (side * first.width) / 2 - length / 2
      if (kind === 'cafe') {
        const span = length / 2 - side * start - 0.24
        parts.push(...terrace(start + (side * span) / 2, span, top, color, side))
      }
      if (kind === 'restaurant') parts.push(...menu(start - side * 0.3, color))
      if (kind === 'bar' || kind === 'pub') {
        parts.push(...hangingSign(at, side * (length / 2 - 0.16), top, color, kind === 'bar'))
      }
      for (const window of windows) {
        const x = window.at - length / 2
        if (kind === 'restaurant') parts.push(...planter(x, window.width, window.sill, seed))
        if (kind === 'bar' || kind === 'pub') {
          const post = x - side * (window.width / 2 + 0.11)
          parts.push(box(color, [0.2, 0.1, top + PLINTH], [post, -0.05, -PLINTH]))
          parts.push(...panels(x, window.width, window.sill, top, color, kind))
        }
        if (kind === 'fast_food') parts.push(...counter(x, window.width, window.sill, top, color))
      }
      return { openings, parts }
    },
  }
}

export const cafe = food('cafe', 0.22, 2.85, ['#238780', '#c45245', '#527b43', '#417aaa', '#af6530'])
export const restaurant = food('restaurant', 0.67, 2.2, ['#734435', '#44584a', '#8d3e31', '#384958', '#66623e'])
export const pub = food('pub', 0.98, 1.75, ['#12392d', '#511d23', '#202e39', '#422619'])
export const bar = food('bar', 0.85, 2.35, ['#282438', '#26262a', '#203338', '#3e2032'])
export const fastFood = food('fast_food', 1, 3.2, ['#db3121', '#ed6718', '#1176c2', '#b91d46'])

function bays(at: Stretch, kind: Kind, color: string, side: number, top: number, usualSill: number, spacing: number) {
  const { id, length, height, seed } = at
  const openings: Opening[] = []
  const along = (distance: number) => roundCm(side === 1 ? distance : length - distance)
  // Leave room for a stretch of its own if a second tenant moves up to the entrance.
  const door = length >= 4 ? 1.44 : 0.9
  tryPushOpening(openings, length, height, {
    id: id + '-door',
    type: 'glassdoor',
    at: along(0.24 + door / 2),
    width: door,
    height: top,
    sill: 0,
    surface: color,
    panes: door > 1 ? 2 : 1,
  })
  const start = 0.24 + door + (kind === 'restaurant' ? 0.6 : 0.22)
  const span = length - start - 0.24
  const count = Math.max(1, Math.round(span / spacing))
  const step = (span + 0.22) / count
  const width = roundCm(step - 0.22)
  const panes = kind === 'pub' ? (width > 1.3 ? 3 : 2) : width > 2.6 ? 2 : 1
  const arch = kind === 'restaurant' && chance(seed, 'arch') < 0.6 ? 0.2 : undefined
  // A wide pub or bar has a low display window beside the door.
  const display = count >= 3 && (kind === 'pub' || kind === 'bar')
  for (let i = 0; i < count; i++) {
    const sill = display && i === 0 ? 0.36 : usualSill
    tryPushOpening(openings, length, height, {
      id: id + '-w' + (i + 1),
      type: 'window',
      at: along(start + i * step + width / 2),
      width,
      height: roundCm(top - sill),
      sill,
      surface: color,
      panes,
      ...(arch && { arch }),
    })
  }
  return openings
}

function box(surface: string, size: [number, number, number], at: [number, number, number]): Part {
  return { shape: 'box', surface, size, at }
}

function surround({ length, height, name }: Stretch, door: Opening, color: string, kind: Kind): Part[] {
  const width = length - 0.16
  const top = door.height
  const parts = fascia(name, width, top + 0.04, Math.min(0.7, height - top - 0.06), color)
  const sign = parts.find((part) => part.shape === 'text')
  if (sign) {
    sign.font = kind === 'restaurant' || kind === 'pub' ? 'serif' : 'plain'
    sign.glow = kind === 'bar' || kind === 'fast_food'
  }
  parts.push(doorstep(door, length, 0.38))
  for (const edge of [-1, 1]) {
    parts.push(box(color, [0.15, 0.12, top + PLINTH + 0.04], [edge * (width / 2 - 0.075), -0.06, -PLINTH]))
  }
  parts.push(box(color, [width, 0.22, 0.055], [0, -0.11, top]))
  return parts
}

function terrace(x: number, width: number, top: number, color: string, side: number): Part[] {
  const count = Math.round((width + 0.16) / 0.42)
  const stripe = (width + 0.16) / (count * 2 + 1)
  const edgeHeight = Math.max(1.86, top - 0.31)
  const low = top < 2.17
  const cream = '#fff1cb'
  const board = x - side * (width / 2 - 0.32)
  const parts: Part[] = [
    {
      ...box(color, [width + 0.16, 0.91, 0.035], [x, -0.52, edgeHeight + (low ? 0.215 : 0.25)]),
      rotate: [low ? 10 : 14, 0, 0],
    },
    box(color, [width + 0.16, 0.03, 0.16], [x, -0.96, edgeHeight]),
    {
      ...box(cream, [stripe, 0.04, 0.164], [x - stripe * (count - 1), -0.96, edgeHeight - 0.002]),
      repeat: { count, step: [stripe * 2, 0, 0] },
    },
    box('wood', [0.54, 0.07, 0.9], [board, -0.72, 0]),
    box('#1c302c', [0.47, 0.015, 0.82], [board, -0.76, 0.04]),
    { ...box(cream, [0.19, 0.01, 0.12], [board, -0.77, 0.59]), top: 1.35 },
    box(cream, [0.31, 0.01, 0.02], [board, -0.77, 0.55]),
    { ...box(cream, [0.2, 0.01, 0.015], [board - 0.06, -0.77, 0.17]), repeat: { count: 4, step: [0, 0, 0.08] } },
    { ...box(cream, [0.045, 0.01, 0.015], [board + 0.13, -0.77, 0.17]), repeat: { count: 4, step: [0, 0, 0.08] } },
  ]
  for (const edge of [-1, 1]) parts.push(box('wood', [0.04, 0.22, PLINTH], [board + edge * 0.24, -0.72, -PLINTH]))
  if (width >= 2.3) {
    const table = x + side * 0.34
    parts.push({
      shape: 'piece',
      piece: 'roundtable',
      size: [0.6, 0.6, 0.74],
      at: [table, -0.5, -PLINTH],
      surface: 'wood',
    })
    for (const edge of [-1, 1]) {
      parts.push({
        shape: 'piece',
        piece: 'chair',
        size: [0.43, 0.44, 0.85],
        at: [table + edge * 0.51, -0.5, -PLINTH],
        rotate: -edge * 90,
        surface: color,
      })
    }
  }
  return parts
}

function menu(x: number, color: string): Part[] {
  return [
    box(color, [0.48, 0.13, 0.69], [x, -0.065, 0.93]),
    box('#fff2d6', [0.4, 0.01, 0.61], [x, -0.135, 0.97]),
    box(color, [0.18, 0.01, 0.04], [x, -0.145, 1.46]),
    { ...box('#836143', [0.29, 0.01, 0.012], [x, -0.145, 1.05]), repeat: { count: 6, step: [0, 0, 0.06] } },
  ]
}

function planter(x: number, width: number, sill: number, seed: number): Part[] {
  const size = Math.min(width, 1.65)
  return [
    box('stone:#e4d6bb', [width + 0.14, 0.4, 0.085], [x, -0.2, sill - 0.085]),
    box('wood:#9a5132', [size, 0.28, 0.19], [x, -0.22, sill]),
    {
      shape: 'piece',
      piece: 'bush',
      size: [size, 0.29, 0.29],
      at: [x, -0.22, sill + 0.14],
      surface: '#466935',
      accent: pick(['#e25556', '#fff4cf', '#daa9e8'], seed),
    },
  ]
}

function panels(x: number, width: number, sill: number, top: number, color: string, kind: Kind): Part[] {
  const trim = kind === 'pub' ? '#d9af66' : '#f5846c'
  return [
    box('wood:' + color, [width + 0.21, 0.09, sill + PLINTH], [x, -0.045, -PLINTH]),
    box(trim, [width - 0.07, 0.03, sill - 0.11], [x, -0.1, 0]),
    box(color, [width - 0.12, 0.04, sill - 0.16], [x, -0.11, 0.025]),
    box(color, [width + 0.21, 0.19, 0.08], [x, -0.095, sill - 0.08]),
    box(color, [width, 0.055, 0.05], [x, -0.065, top - 0.33]),
  ]
}

function hangingSign({ name, height }: Stretch, x: number, top: number, color: string, lit: boolean): Part[] {
  const high = Math.min(top + 0.44, height - 0.09)
  const bottom = Math.max(1.85, high - 0.58)
  const size = high - bottom - 0.1
  const trim = lit ? '#f5846c' : '#d9af66'
  const parts: Part[] = [
    box('#242322', [0.055, 0.97, 0.05], [x, -0.485, high]),
    { ...box(trim, [0.09, 0.74, size], [x, -0.55, bottom]), glow: lit },
    box(color, [0.11, 0.69, size - 0.05], [x, -0.55, bottom + 0.025]),
  ]
  for (const side of [-1, 1]) {
    parts.push(box('#242322', [0.025, 0.025, 0.1], [x, -0.55 + side * 0.24, high - 0.1]))
    if (name?.trim())
      parts.push({
        shape: 'text',
        text: name.trim(),
        font: lit ? 'plain' : 'serif',
        surface: trim,
        glow: lit,
        size: [0.63, 0, size - 0.09],
        at: [x + side * 0.06, -0.55, bottom + 0.045],
        rotate: side * 90,
      })
  }
  return parts
}

function counter(x: number, width: number, sill: number, top: number, color: string): Part[] {
  return [
    box(color, [width + 0.12, 0.13, sill + PLINTH], [x, -0.065, -PLINTH]),
    box('metal', [width + 0.16, 0.47, 0.075], [x, -0.235, sill - 0.075]),
    box(color, [width + 0.16, 0.56, 0.1], [x, -0.28, top - 0.1]),
    { ...box('#fff1bb', [width + 0.16, 0.035, 0.055], [x, -0.56, top - 0.08]), glow: true },
  ]
}
