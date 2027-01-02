import { PLINTH, type Opening, type Part } from '../../house/schema.js'
import { pick } from '../../scenery/dice.js'
import { clamp, polygonArea, roundCm } from '../project.js'
import type { GeoBuilding } from '../types.js'
import { box, windows } from './fittings.js'
import { type Front, tryPushOpening } from './front.js'
import { residential } from './residential.js'
import { doorstep, fascia } from './shop.js'

/** In a hut the counter belongs to the whole building. There is no separate entrance to flats. */
export function kioskHut(building: GeoBuilding): GeoBuilding {
  const { shop, use, tenants = [] } = building
  const point = tenants.find((tenant) => tenant.kind === 'kiosk')
  const shopInHut = point && !shop && (!use || use === 'yes' || use === 'retail')
  if (shop !== 'kiosk' && use !== 'kiosk' && !shopInHut) return building
  const area = Math.abs(polygonArea(building.footprint))
  if (area < 5 || area > 20 || building.parts?.length) return building
  if (!building.floorsGuessed && (building.floors ?? 1) > 1) return building
  const low = !(building.height || building.eaves || building.roof?.eaves || building.roof?.top)
  return {
    ...building,
    shop: 'kiosk',
    ...(point && { signName: point.name ?? building.signName, tenants: tenants.filter((tenant) => tenant !== point) }),
    ...(low && { floors: 1, roof: building.roof ?? { type: 'flat' } }),
  }
}

const cream = '#fff1cb'

function papers(x: number, color: string): Part[] {
  const parts: Part[] = [box('#2a2d32', [0.51, 0.32, 0.96], [x, -0.61, -PLINTH])]
  for (const [i, ink] of [color, '#cc3926', '#285590'].entries()) {
    const bottom = i * 0.28 - 0.03
    parts.push(
      box(cream, [0.42, 0.06, 0.26], [x, -0.8, bottom]),
      box(ink, [0.39, 0.01, 0.06], [x, -0.835, bottom + 0.18]),
      box(ink, [0.16, 0.01, 0.12], [x - 0.105, -0.835, bottom + 0.04]),
      {
        ...box('#47433d', [0.18, 0.01, 0.012], [x + 0.1, -0.835, bottom + 0.05]),
        repeat: { count: 4, step: [0, 0, 0.03] },
      },
      box('metal', [0.5, 0.11, 0.025], [x, -0.8, bottom - 0.01]),
    )
  }
  return parts
}

function display(x: number, seed: number, color: string): Part[] {
  const parts: Part[] = [box('#222329', [0.44, 0.12, 0.98], [x, -0.06, 0.85])]
  for (let row = 0; row < 3; row++) {
    const bottom = 0.86 + row * 0.32
    parts.push(box(color, [0.45, 0.24, 0.04], [x, -0.12, bottom]))
    for (const side of [-1, 1]) {
      const paint = pick(['#ee5538', '#eda323', '#75b37c', '#568fcb', cream], seed, row, side)
      const center = x + side * 0.105
      parts.push(
        {
          ...box(paint, [0.08, 0.08, 0.22], [center - 0.05, -0.17, bottom + 0.04]),
          repeat: { count: 2, step: [0.1, 0, 0] },
        },
        box(cream, [0.18, 0.012, 0.04], [center, -0.214, bottom + 0.16]),
      )
    }
  }
  return parts
}

export const kiosk: Front = {
  is: ['kiosk'],
  shop: true,
  make(at) {
    if (at.storey || !at.isFront || at.height < 2.2 || at.length < 2) return residential.make(at)
    const { id, length, height, seed, name } = at
    const openings: Opening[] = []
    const color = pick(['#a12424', '#136458', '#1d5089', '#883543'], seed)
    const top = roundCm(clamp(height - 0.69, 1.94, 2.28))
    const width = Math.min(4, length)
    const side = seed < 0.5 ? 1 : -1
    const doorWidth = width < 2.6 ? 0.8 : 0.94
    const door: Opening = {
      id: id + '-door',
      type: 'glassdoor',
      at: roundCm(length / 2 - side * (width / 2 - 0.24 - doorWidth / 2)),
      width: doorWidth,
      sill: 0,
      height: top,
      surface: color,
      panes: 1,
    }
    if (!tryPushOpening(openings, length, height, door)) return { openings }
    const wide = roundCm(width - doorWidth - 0.7)
    const x = (side * (doorWidth + 0.22)) / 2
    tryPushOpening(openings, length, height, {
      id: id + '-hatch',
      type: 'window',
      at: roundCm(length / 2 + x),
      width: wide,
      sill: 0.85,
      height: roundCm(top - 0.85),
      surface: color,
      panes: 1,
    })
    const extra = (length - width) / 2
    windows(openings, at, 0.26, extra - 0.16, 0.85, top, color)
    windows(openings, at, length - extra + 0.16, length - 0.26, 0.85, top, color)
    const band = Math.min(0.57, height - top - 0.07)
    const parts = fascia(name, width - 0.12, top + 0.04, band, color, 0.48)
    for (const part of parts) if (part.shape === 'text') part.glow = true
    parts.push(
      doorstep(door, length, 0.38),
      box(color, [wide + 0.16, 0.12, 0.79 + PLINTH], [x, -0.06, -PLINTH]),
      box('metal', [wide + 0.2, 0.44, 0.06], [x, -0.22, 0.79]),
      box(color, [width - 0.1, 0.69, 0.06], [0, -0.345, top]),
      { ...box(cream, [width - 0.15, 0.025, 0.045], [0, -0.7, top + 0.01]), glow: true },
      ...papers(x + side * (wide / 2 - 0.28), color),
    )
    if (wide >= 0.86) parts.push(...display(x + side * (wide / 2 - 0.24), seed, color))
    if (wide >= 1.7) parts.push(...display(x - side * (wide / 2 - 0.24), seed + 1, color))
    return { openings, parts }
  },
}
