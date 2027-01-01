/** The last step before building: what a roof probably is where no source says it. */
import { dominantAngle, rotatePoint } from './geom.js'
import { pointsBounds } from './project.js'
import type { GeoBuilding, GeoScene } from './types.js'

/** What roofs in a place usually are. */
export type UsualRoof = 'flat' | 'gable'

const ALWAYS_FLAT = new Set(['garage', 'garages', 'carport', 'roof'])
const BIG_FLAT = new Set(['commercial', 'industrial', 'office', 'parking', 'retail', 'supermarket', 'warehouse'])

/** With fewer roofs that a source names, they say nothing of the others. */
const ENOUGH = 5

const isOpen = (b: GeoBuilding): boolean => !b.roof || b.roof.guessed === true

/** What the roofs that the sources name are for the most part. Nothing where they are few or mixed. */
function usualOf(buildings: readonly GeoBuilding[]): UsualRoof | undefined {
  const said = buildings.filter((b) => !isOpen(b))
  if (said.length < ENOUGH) return undefined
  const flat = said.filter((b) => b.roof!.type === 'flat').length / said.length
  return flat > 0.6 ? 'flat' : flat < 0.3 ? 'gable' : undefined
}

/** Nobody names the roof, but it is known to rise from the eaves. */
function rises(b: GeoBuilding): boolean {
  const eaves = b.eaves ?? b.roof?.eaves
  return eaves !== undefined && b.height !== undefined && b.height > eaves + 0.5
}

function widthOf({ footprint }: GeoBuilding): number {
  const angle = dominantAngle(footprint)
  const [w, s, e, n] = pointsBounds(footprint.map((p) => rotatePoint(p, -angle)))
  return Math.min(e - w, n - s)
}

/**
 * Measured on 4,856 buildings of Cologne, Munich and Rothenburg (LoD2): flat or not is right for 71 to 90 % with this, for
 * 59 to 81 % with "over 18 m wide" alone. One storey says most.
 */
function looksFlat(b: GeoBuilding, usual: UsualRoof | undefined): boolean {
  if (widthOf(b) > 18) return true
  if (b.height !== undefined ? b.height < 4 : b.floors === 1) return true
  if (b.use === undefined) return false
  // The warehouses of an old town have gables like the houses around them.
  return ALWAYS_FLAT.has(b.use) || (usual !== 'gable' && BIG_FLAT.has(b.use) && widthOf(b) > 12)
}

/**
 * Makes roofs flat that no source names and that probably are: all of them where flat is usual, else low buildings, garages,
 * very wide buildings and, unless gables are usual, large commercial ones. `usual` is what the roofs that are named say, unless the host knows the place better. The
 * others stay open, and become gables when they are built. A roof that a source names stays as it is.
 */
export function guessRoofs(scene: GeoScene, usual: UsualRoof | undefined = usualOf(scene.buildings)): GeoScene {
  return {
    ...scene,
    buildings: scene.buildings.map((b) =>
      // The parts of a building have roofs of their own.
      isOpen(b) && !rises(b) && !b.parts?.length && b.footprint.length >= 3 && (usual === 'flat' || looksFlat(b, usual))
        ? {
            ...b,
            roof: { ...(b.eaves === undefined ? {} : { eaves: b.eaves }), ...b.roof, type: 'flat', guessed: true },
          }
        : b,
    ),
  }
}
