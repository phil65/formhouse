import type { P2 } from '../house/schema.js'
import { closestOnSegment, interiorSample, overlapFraction } from './geom.js'
import { dist, polygonArea } from './project.js'
import { sameName, signNameOf } from './tenants.js'
import type { GeoBuilding, GeoWay } from './types.js'

export const groundUses = ['school', 'kindergarten', 'fire_station', 'hospital', 'college', 'university']

export interface Grounds {
  use: string
  name?: string
  outlines: P2[][]
  holes?: P2[][]
}

export function groundUse(value?: string): string | undefined {
  const use = value?.trim().toLowerCase()
  return use && groundUses.includes(use) ? use : undefined
}

function streetDistance(point: P2, streets: GeoWay[]): number {
  let nearest = Infinity
  for (const { line } of streets) {
    for (let i = 1; i < line.length; i++) {
      nearest = Math.min(nearest, dist(point, closestOnSegment(point, line[i - 1]!, line[i]!)))
    }
  }
  return nearest
}

function area(outline: P2[]): number {
  return Math.abs(polygonArea(outline))
}

/** A building belongs to the smallest grounds covering most of its footprint. All wings share one sign. */
export function applyGrounds(buildings: GeoBuilding[], grounds: Grounds[], ways: GeoWay[]): void {
  if (!grounds.length) return
  const streets = ways.filter((way) => !way.is || way.is === 'street' || way.is === 'lane')
  const claimed = new Set<GeoBuilding>()
  const size = (site: Grounds) => site.outlines.reduce((sum, ring) => sum + area(ring), 0)
  for (const site of grounds.sort((a, b) => size(a) - size(b))) {
    let entrance: GeoBuilding | undefined
    let best = -1
    for (const building of buildings) {
      const { footprint, use } = building
      if (claimed.has(building) || (use && use !== 'yes' && use !== site.use)) continue
      if (!site.outlines.some((ring) => overlapFraction(footprint, ring, site.holes) > 0.5)) continue
      claimed.add(building)
      building.use = site.use
      if (!site.name) continue
      // An existing sign wins. Otherwise a building twice as far back needs a larger footprint.
      const distance = streets.length ? streetDistance(interiorSample(footprint), streets) : 0
      const score = sameName(site.name, signNameOf(building)) ? Infinity : area(footprint) / (20 + distance)
      if (score > best || (score === best && entrance && building.id < entrance.id)) {
        best = score
        entrance = building
      }
    }
    if (entrance && site.name) entrance.signName = site.name
  }
}
