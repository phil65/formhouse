import { pointInPolygon } from '../house/plan.js'
import { polygonArea } from './project.js'
import type { GeoBuilding, GeoTenant } from './types.js'

export const amenities = ['cafe', 'restaurant', 'bar', 'pub', 'fast_food', 'pharmacy', 'bank']

/** A point belongs to the smallest enclosing building, even where outlines overlap. */
export function houseTenant(buildings: GeoBuilding[], tenant: GeoTenant): void {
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
  if (host) {
    host.tenants ??= []
    host.tenants.push(tenant)
  }
}
