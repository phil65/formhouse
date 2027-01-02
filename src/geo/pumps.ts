import type { P2, P3, Part } from '../house/schema.js'
import { angleOf, pick } from '../scenery/dice.js'
import { closestOnSegment } from './geom.js'
import { dist, pointsBounds, roundCm, roundMm } from './project.js'
import type { GeoWay } from './types.js'

export function drivingAngle(centre: P2, ways: readonly GeoWay[], fallback: number): number {
  let nearest = Infinity
  let angle = fallback
  for (const way of ways) {
    if (way.is === 'footpath' || way.is === 'stairs') continue
    for (let i = 1; i < way.line.length; i++) {
      const a = way.line[i - 1]!,
        b = way.line[i]!
      const distance = dist(centre, closestOnSegment(centre, a, b))
      if (distance >= nearest || dist(a, b) < 0.2) continue
      angle = angleOf([b[0] - a[0], b[1] - a[1]])
      nearest = distance
    }
  }
  return angle
}

function lettering(outline: P2[], name: string, bottom: number, height: number): Part[] {
  const parts: Part[] = []
  const faces: P2[] = []
  const edges = outline
    .map((a, i) => {
      const b = outline[(i + 1) % outline.length]!
      return { a, b, length: dist(a, b) }
    })
    .sort((a, b) => b.length - a.length)
  for (const { a, b, length } of edges) {
    if (length < 2.4 || faces.length === 4) break
    const x = (b[0] - a[0]) / length,
      y = (b[1] - a[1]) / length
    if (faces.some(([u, v]) => x * u + y * v > 0.65)) continue
    faces.push([x, y])
    parts.push({
      shape: 'text',
      text: name,
      size: [Math.min(8, length - 0.4), 0, roundMm(height * 0.88)],
      at: [
        roundMm((a[0] + b[0]) / 2 + y * 0.018),
        roundMm((a[1] + b[1]) / 2 - x * 0.018),
        roundMm(bottom + height * 0.06),
      ],
      rotate: angleOf([x, y]),
      surface: '#fffaf0',
    })
  }
  return parts
}

function pump([x, y]: P2, height: number, colour: string): Part[] {
  const parts: Part[] = []
  const box = ([along, across, bottom]: P3, [width, depth, tall]: P3, surface: string) => {
    parts.push({
      shape: 'box',
      size: [width, depth, roundMm(tall)],
      at: [roundMm(x + along), roundMm(y + across), bottom],
      surface,
    })
  }
  const white = '#edece6',
    dark = '#242a30'
  box([0, 0, 0], [4.2, 1.1, 0.15], 'concrete:#c6c5bf')
  box([0, 0, 0.07], [4.21, 1.11, 0.05], '#ffc035')
  box([0, 0, 0.15], [1.18, 0.64, 0.14], dark)
  box([0, 0, 0.29], [1.12, 0.6, 0.8], colour)
  box([0, 0, 1.09], [1.25, 0.64, 0.77], white)
  box([0, 0, 1.86], [1.31, 0.7, 0.17], colour)
  box([0, 0, 1.18], [1.1, 0.655, 0.57], dark)
  box([0, 0, 1.41], [0.59, 0.67, 0.22], '#adcac7')
  box([-1.6, 0, 0.15], [0.32, 0.32, height - 0.15], white)
  box([-1.6, 0, 0.15], [0.36, 0.36, 0.62], dark)
  box([-1.6, 0, 0.77], [0.36, 0.36, 0.12], '#ffc035')
  box([-1.6, 0, height - 0.66], [0.34, 0.34, 0.5], colour)
  parts.push({
    shape: 'tube',
    path: [
      [x + 1.6, y - 0.35, 0.15],
      [x + 1.6, y - 0.35, 0.92],
      [x + 1.6, y + 0.35, 0.92],
      [x + 1.6, y + 0.35, 0.15],
    ],
    bend: 0.14,
    thick: 0.09,
    surface: '#ffc035',
  })
  const hose: P2[] = [
    [0.6, 1.92],
    [0.92, 1.8],
    [1.04, 0.59],
    [0.8, 0.39],
    [0.61, 1.38],
  ]
  for (const side of [-1, 1]) {
    box([0, side * 0.37, height - 0.06], [2.1, 0.22, 0.06], '#fffada')
    box([0.44 * side, 0, 1.27], [0.12, 0.69, 0.33], side === 1 ? '#25945e' : '#f6ab22')
    parts.push({
      shape: 'tube',
      thick: 0.055,
      surface: dark,
      path: hose.map(([along, z]) => [roundMm(x + side * along), y, z]),
    })
  }
  return parts
}

// A row needs room for a car between islands. Try offset rows where a roof has a recess.
function islands(outline: P2[], free: (point: P2, radius: number) => boolean): P2[] {
  const [west, south, east, north] = pointsBounds(outline)
  const columns = Math.max(1, Math.floor((east - west + 1) / 6))
  const rows = Math.max(1, Math.floor((north - south + 1) / 5.5))
  const along = Math.max(6, (east - west) / columns)
  const across = Math.max(5.5, (north - south) / rows)
  let best: P2[] = []
  for (const shift of [0, -1.5, 1.5]) {
    const places: P2[] = []
    for (let j = 0; j < rows; j++) {
      const y = roundCm((north + south) / 2 + (j - (rows - 1) / 2) * across + shift)
      for (let i = 0; i < columns; i++) {
        const x = roundCm((west + east) / 2 + (i - (columns - 1) / 2) * along)
        if ([-1.8, -0.9, 0, 0.9, 1.8].every((offset) => free([x + offset, y], 0.72))) places.push([x, y])
        // Keep even the largest station below the scenery limit of 1,500 parts.
        if (places.length === 64) return places
      }
    }
    if (places.length > best.length) best = places
  }
  return best
}

export type Slab = Part & { outline: P2[]; at: P3; thick: number }

export function station(roof: Slab, name: string | undefined, free: (point: P2, radius: number) => boolean): Part[] {
  const {
    at: [, , height],
    outline,
    thick,
  } = roof
  const colour = pick(['#b62b30', '#07559a', '#00736a', '#d74519'], name ?? 'fuel')
  const band = roundMm(thick * 0.76)
  const bottom = roundMm(height + thick * 0.17)
  const parts: Part[] = [
    { ...roof, thick: roundMm(thick * 0.12), surface: '#e4e6e3' },
    { ...roof, at: [0, 0, roundMm(height + thick * 0.12)], thick: roundMm(thick * 0.05), surface: '#ffb624' },
    { ...roof, at: [0, 0, bottom], thick: band, surface: colour },
    { ...roof, at: [0, 0, roundMm(bottom + band)], thick: roundMm(thick * 0.07) },
  ]
  if (name) parts.push(...lettering(outline, name, bottom, band))
  for (const site of islands(outline, free)) parts.push(...pump(site, height, colour))
  return parts
}
