import { wallPoint } from '../house/plan.js'
import type { HouseObject, Opening, Part, Wall } from '../house/schema.js'
import { angleOf, chance } from '../scenery/dice.js'
import type { Front, Stretch } from './fronts/front.js'
import * as fronts from './fronts/index.js'
import { shop } from './fronts/shop.js'
import { iconOf } from './fronts/sign.js'
import { signedCivic } from './fronts/signed-civic.js'
import { type Place, stretches } from './fronts/tenants.js'
import { classifyBuildingUse } from './geom.js'
import { groundUse } from './grounds.js'
import { dist, roundMm } from './project.js'
import { sameName, signNameOf } from './tenants.js'
import type { GeoBuilding, GeoTenant } from './types.js'

const kinds = Object.values(fronts)

/** A point naming the shop that occupies the building describes the same entrance. */
export function frontOf(building: GeoBuilding): { front: Front; tenants?: GeoTenant[]; kind?: string } {
  const { use, tenants } = building
  const kind = use?.trim().toLowerCase()
  const specialty = building.shop && shopFront(building.shop)
  const trade = building.shop ?? (kind === 'pharmacy' ? kind : undefined)
  const base = specialty || kinds.find((f) => kind && f.is.includes(kind)) || fronts[classifyBuildingUse(use)]
  const ordinary = base === fronts.commercial || base === fronts.residential
  const front = ordinary && trade && iconOf(trade) ? shop : base
  if (front === fronts.civic && building.signName && groundUse(kind)) return { front: signedCivic, tenants }
  if (!tenants?.length || !(front.shop || trade || front === fronts.commercial)) return { front, tenants, kind: trade }
  const name = signNameOf(building)
  const own = tenants.find((tenant) => sameName(tenant.name, name))
  if (!own) return { front, tenants, kind: trade }
  return {
    kind: trade ?? own.kind,
    front: front.shop ? front : (shopFront(own.kind) ?? shop),
    tenants: tenants.filter((tenant) => !sameName(tenant.name, name)),
  }
}

export function shopFront(kind: string): Front | undefined {
  return kinds.find((front) => front.shop && front.is.includes(kind))
}

interface Facade {
  building: GeoBuilding
  front: Front
  kind?: string
  objects: HouseObject[]
}

interface Site {
  storey: number
  height: number
  lift: number
  isFront: boolean
  isStreet: boolean
  places?: Place[]
}

/** Outside objects are visible even when the scenery omits everything inside. */
function outside(wall: Wall, stretch: Stretch, offset: number, lift: number, parts: Part[]): HouseObject {
  const { from, to } = wall
  const [x, y] = wallPoint(wall, offset + stretch.length / 2, -wall.thickness / 2)
  return {
    id: `${stretch.id}-front`,
    type: 'custom',
    solid: false,
    parts,
    lift,
    position: [roundMm(x), roundMm(y)],
    rotation: angleOf([to[0] - from[0], to[1] - from[1]]),
  }
}

export function faceWall(wall: Wall, { building, front, kind, objects }: Facade, site: Site): void {
  const { id, from, to } = wall
  const { lift, places, ...floor } = site
  const length = dist(from, to)
  if (length < 1.8 || site.height < 1.5) return
  const at: Stretch = { id, length, ...floor, kind, name: signNameOf(building), seed: chance(building.id, id) }
  function put(stretch: Stretch, offset: number, { openings, parts }: { openings: Opening[]; parts?: Part[] }) {
    if (parts?.length) objects.push(outside(wall, stretch, offset, lift, parts))
    for (const opening of openings) {
      const along = offset ? roundMm(offset + opening.at) : opening.at
      if (along < 200) wall.openings.push(offset ? { ...opening, at: along } : opening)
    }
  }

  const whole = front.make(at)
  const shops = places && site.height >= 2.2 ? stretches(places, length, whole.openings) : []
  if (!shops.length) return put(at, 0, whole)

  // Keep the original windows and entrance wherever the shops leave room for them.
  if (!whole.parts?.length) {
    wall.openings = whole.openings.filter((o) =>
      shops.every((s) => o.at + o.width / 2 <= s.from || o.at - o.width / 2 >= s.from + s.length),
    )
  } else {
    // A building with its own fascia needs a shorter one on each stretch it keeps.
    const door = whole.openings.find((o) => o.type !== 'window')
    let start = 0
    for (let i = 0; i <= shops.length; i++) {
      const end = shops[i]?.from ?? length
      if (end - start >= 1.8) {
        const isFront = !!door && door.at > start && door.at < end
        const rest = { ...at, id: `${id}-part-${i + 1}`, length: end - start, isFront }
        put(rest, start, front.make(rest))
      }
      if (shops[i]) start = end + shops[i]!.length
    }
  }
  for (const [i, span] of shops.entries()) {
    const { tenant, from: start, length: width } = span
    const shopId = `${id}-shop-${i + 1}`
    const stretch = {
      ...at,
      id: shopId,
      name: tenant.name,
      kind: tenant.kind,
      length: width,
      isFront: true,
      seed: chance(building.id, shopId),
    }
    put(stretch, start, (shopFront(tenant.kind) ?? shop).make(stretch))
  }
}
