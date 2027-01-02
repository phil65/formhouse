import { pointInPolygon } from '../house/plan.js'
import { dist, polygonArea } from './project.js'
import type { GeoBuilding, GeoTenant } from './types.js'

export const amenities = ['cafe', 'restaurant', 'bar', 'pub', 'fast_food', 'pharmacy', 'bank']

export function signNameOf(building: GeoBuilding): string | undefined {
  return (building.signName ?? building.name) || undefined
}

function nameKey(name?: string): string {
  return name?.toLowerCase().replace(/\s+/g, '') ?? ''
}

export function sameName(first?: string, second?: string): boolean {
  const name = nameKey(first)
  return !!name && name === nameKey(second)
}

export function mergedTenants(base: GeoBuilding, overlay: GeoBuilding): GeoTenant[] {
  const kept: GeoTenant[] = []
  for (const tenant of [...(base.tenants ?? []), ...(overlay.tenants ?? [])]) {
    const name = nameKey(tenant.name)
    const duplicate = kept.some(
      (other) =>
        name === nameKey(other.name) && (name !== '' || (tenant.kind === other.kind && dist(tenant.at, other.at) <= 3)),
    )
    if (!duplicate) kept.push(tenant)
  }
  return kept
}

/** A point belongs to the smallest enclosing building, even where outlines overlap. */
export function houseTenant(buildings: GeoBuilding[], tenant: GeoTenant): boolean {
  let host: GeoBuilding | undefined
  let smallest = Infinity
  for (const building of buildings) {
    if (!pointInPolygon(tenant.at, building.footprint)) continue
    if (building.holes?.some((hole) => pointInPolygon(tenant.at, hole))) continue
    const area = Math.abs(polygonArea(building.footprint))
    if (area < smallest) {
      host = building
      smallest = area
    }
  }
  if (!host) return false
  host.tenants ??= []
  host.tenants.push(tenant)
  return true
}
