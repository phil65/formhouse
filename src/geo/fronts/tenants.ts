import type { Opening, P2 } from '../../house/schema.js'
import { closestOnSegment } from '../geom.js'
import { clamp, dist, roundMm } from '../project.js'
import type { GeoTenant } from '../types.js'

export interface Place {
  tenant: GeoTenant
  along: number
  depth: number
}

export function byWall(tenants: GeoTenant[] | undefined, edges: [P2, P2][], street: Set<number>): Map<number, Place[]> {
  const walls = new Map<number, Place[]>()
  for (const tenant of tenants ?? []) {
    let edge = -1
    let along = 0
    let depth = Infinity
    for (const i of street) {
      const [a, b] = edges[i]!
      const foot = closestOnSegment(tenant.at, a, b)
      const distance = roundMm(dist(tenant.at, foot))
      if (distance < depth) {
        edge = i
        along = roundMm(dist(a, foot))
        depth = distance
      }
    }
    if (edge < 0) continue
    const list = walls.get(edge) ?? []
    list.push({ tenant, along, depth })
    walls.set(edge, list)
  }
  return walls
}

const least = 2.4
const usual = 7.5

/** Leave the house door where it was. Fill either side in street order, with the places nearest the street first in line. */
export function stretches(places: Place[], length: number, openings: Opening[]) {
  const door = openings.find((o) => o.type !== 'window')
  const left = door ? door.at - door.width / 2 - 0.15 : length
  const right = door ? door.at + door.width / 2 + 0.15 : length
  const before = Math.floor(left / least)
  const after = Math.floor((length - right) / least)
  const kept = places
    .toSorted((a, b) => a.depth - b.depth)
    .slice(0, before + after)
    .sort((a, b) => a.along - b.along)
  const split = clamp(kept.filter((p) => p.along < (door?.at ?? length)).length, kept.length - after, before)
  return [...row(kept.slice(0, split), 0, left), ...row(kept.slice(split), right, length)]
}

function row(places: Place[], start: number, end: number) {
  let next = start
  return places.map(({ tenant, along }, i) => {
    const remaining = places.length - i - 1
    const limit = end - remaining * least
    const middle = remaining ? (along + places[i + 1]!.along) / 2 : end
    const to = clamp(middle, next + least, limit)
    const length = Math.min(tenant.kind === 'kiosk' ? 4 : usual, to - next)
    const from = clamp(along - length / 2, next, to - length)
    next = to
    return { tenant, from, length }
  })
}
