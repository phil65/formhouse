import { pointInPolygon } from '../house/plan.js'
import type { P2 } from '../house/schema.js'
import { isCanopy } from './canopy.js'
import { shopFront } from './facade.js'
import { closestOnSegment, overlapFraction } from './geom.js'
import { dist, polygonArea } from './project.js'
import { signNameOf } from './tenants.js'
import type { GeoBuilding } from './types.js'

export type FuelSite = { name?: string } & ({ at: P2 } | { outline: P2[]; holes?: P2[][] })

export function hasFuel(tags: Record<string, string>): boolean {
  return tags.amenity?.trim().toLowerCase() === 'fuel'
}

export function stationName(tags: Record<string, string>): string | undefined {
  return tags.name?.trim() || tags.brand?.trim() || tags.operator?.trim() || undefined
}

function contains(site: FuelSite, building: GeoBuilding): boolean {
  if ('at' in site)
    return pointInPolygon(site.at, building.footprint) && !building.holes?.some((hole) => pointInPolygon(site.at, hole))
  return overlapFraction(building.footprint, site.outline, site.holes) > 0.5
}

function shopDistance(shop: GeoBuilding, roof: GeoBuilding): number {
  let nearest = Infinity
  for (const point of shop.footprint) {
    for (const [i, a] of roof.footprint.entries()) {
      const b = roof.footprint[(i + 1) % roof.footprint.length]!
      nearest = Math.min(nearest, dist(point, closestOnSegment(point, a, b)))
    }
  }
  return nearest
}

/** A forecourt may also contain a small shelter. Prefer the largest roof on the site. */
export function fuelStations(buildings: GeoBuilding[], sites: FuelSite[]): void {
  const roofs = buildings.filter(isCanopy).sort((a, b) => polygonArea(b.footprint) - polygonArea(a.footprint))
  const stations = new Map<GeoBuilding, FuelSite | undefined>()
  for (const roof of roofs) if (roof.use === 'fuel') stations.set(roof, undefined)
  for (const site of sites) {
    const roof = roofs.find((b) => contains(site, b))
    if (!roof) continue
    roof.use = 'fuel'
    if (site.name) {
      roof.name = site.name
      delete roof.signName
    }
    if ('outline' in site || !stations.get(roof)) stations.set(roof, site)
  }
  for (const [roof, site] of stations) {
    const bounded = site && 'outline' in site
    let nearest = bounded ? Infinity : 8
    let shop: GeoBuilding | undefined
    for (const candidate of buildings) {
      if (isCanopy(candidate) || candidate.tenants?.length) continue
      if (
        !candidate.shop &&
        (!signNameOf(candidate) || (candidate.use && !['shop', 'retail', 'commercial'].includes(candidate.use)))
      )
        continue
      if (bounded && !contains(site, candidate)) continue
      const distance = shopDistance(candidate, roof)
      if (distance < nearest) {
        nearest = distance
        shop = candidate
      }
    }
    // Not its use: roofs are guessed from that.
    if (shop && !(shop.shop && shopFront(shop.shop))) shop.shop = 'fuel_shop'
  }
}
