/** The land beyond the last ways of a city: lanes, yards, car parks and fields, with what is around them. */
import type * as THREE from 'three'
import type { P2 } from '../../house/schema.js'
import { corners, onPlan } from '../../scenery/box.js'
import { groundSurfaces } from '../../scenery/kinds.js'
import type { Grown, Lot } from '../../scenery/schema.js'
import { LANE, laneBoxes, PAVED, WAY } from '../../scenery/stand.js'
import type { Steps } from '../../steps.js'
import { Builder } from '../geometry.js'
import type { Materials } from '../types.js'
import { land, type Site, siteOf, slab, solid } from './outside.js'

/** Between two cars. */
const LINE = { wide: 0.1, up: 0.03 }

function lot(site: Site, one: Lot): void {
  const { kind, paved = [], bays = [], border, strips } = one
  for (const { surface, ...box } of paved) slab(site, corners(box), PAVED, surface)
  if (kind === 'parking') {
    const { lines = '#e8e6df' } = groundSurfaces(site.grown.ground, site.grown.city)
    const { b, lib, high } = site
    for (const bay of bays) {
      const box = { at: onPlan(bay, [1.35, 0]), rotation: bay.rotation, half: [LINE.wide / 2, 2.5] as P2 }
      const outline = corners(box)
      b.level(outline, (p) => high(p) + PAVED + LINE.up, lib.get(lines))
    }
  }
  if (strips) land(site, { ...one, strips })
  for (const line of border?.lines ?? []) solid(site, line, border!)
}

export function* outskirtsMeshes(grown: Grown, lib: Materials): Steps<THREE.Mesh[]> {
  const { outskirts } = grown.city ?? {}
  if (!outskirts) return []
  const { way, walk } = groundSurfaces(grown.ground, grown.city)
  const site = siteOf(new Builder(), grown, lib)
  for (const box of outskirts.lanes.flatMap(laneBoxes)) slab(site, corners(box), LANE, way)
  for (const box of outskirts.walks) slab(site, corners(box), WAY, walk!)
  yield
  for (const one of outskirts.lots) {
    lot(site, one)
    yield
  }
  return site.b.meshes()
}
