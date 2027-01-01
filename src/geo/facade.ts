import { wallPoint } from '../house/plan.js'
import type { HouseObject, Opening, Wall } from '../house/schema.js'
import { angleOf, chance } from '../scenery/dice.js'
import type { Front, Stretch } from './fronts/front.js'
import * as fronts from './fronts/index.js'
import { shop } from './fronts/shop.js'
import { type Place, stretches } from './fronts/tenants.js'
import { classifyBuildingUse } from './geom.js'
import { dist, roundMm } from './project.js'
import type { GeoBuilding } from './types.js'

const kinds = Object.values(fronts)

export function frontOf(use?: string): Front {
  const kind = use?.trim().toLowerCase()
  return kinds.find((front) => kind && front.is.includes(kind)) ?? fronts[classifyBuildingUse(use)]
}

export function shopFront(kind: string): Front | undefined {
  return kinds.find((front) => front.shop && front.is.includes(kind))
}

/** Outside objects are visible even when the scenery omits everything inside. */
export function faceWall(
  wall: Wall,
  { building, front, objects }: { building: GeoBuilding; front: Front; objects: HouseObject[] },
  {
    storey,
    height,
    lift,
    isFront,
    isStreet,
    places,
  }: Pick<Stretch, 'storey' | 'height' | 'isFront' | 'isStreet'> & { lift: number; places?: Place[] },
): void {
  const { id, from, to } = wall
  const length = dist(from, to)
  if (length < 1.8 || height < 1.5) return
  const at: Stretch = {
    id,
    length,
    height,
    storey,
    isFront,
    isStreet,
    name: building.name,
    seed: chance(building.id, id),
  }
  function make(front: Front, stretch: Stretch, offset: number): Opening[] {
    const { openings, parts } = front.make(stretch)
    if (parts?.length) {
      const [x, y] = wallPoint(wall, offset + stretch.length / 2, -wall.thickness / 2)
      objects.push({
        id: `${stretch.id}-front`,
        type: 'custom',
        solid: false,
        parts,
        lift,
        position: [roundMm(x), roundMm(y)],
        rotation: angleOf([to[0] - from[0], to[1] - from[1]]),
      })
    }
    return offset ? openings.map((o) => ({ ...o, at: roundMm(offset + o.at) })) : openings
  }
  wall.openings = make(front, at, 0)
  if (!places?.length || height < 2.2) return
  for (const [i, span] of stretches(places, length, wall.openings).entries()) {
    const { tenant, from: start, length: width } = span
    const shopId = `${id}-shop-${i + 1}`
    const openings = make(
      shopFront(tenant.kind) ?? shop,
      {
        ...at,
        id: shopId,
        name: tenant.name,
        length: width,
        isFront: true,
        seed: chance(building.id, shopId),
      },
      start,
    )
    wall.openings = wall.openings.filter((o) => o.at + o.width / 2 <= start || o.at - o.width / 2 >= start + width)
    wall.openings.push(...openings)
  }
}
