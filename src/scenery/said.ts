/** What a place lies on and which water it has, by all who may say so. */
import { heard, valuesOf } from 'madmanscript/options'
import { overlaid, rolled } from '../house/look.js'
import type { Look } from '../house/schema.js'
import type { Options } from '../sandbox/options.js'
import { PLANTING } from './climate.js'
import { treesOfFile } from './foliage.js'
import type { Horizon } from './horizon.js'
import { groundFrom, type GroundKind, isTint } from './kinds.js'
import { type Scenery, USUAL } from './schema.js'
import { waterFrom, type WaterSaid, type Wished } from './water/words.js'

/** What a style proposes. */
export interface Proposed {
  options: Options
  ground?: GroundKind
  water?: WaterSaid
}
export interface Land {
  kind: GroundKind
  color?: string
  horizon?: Horizon
  unpaved?: true
}

/** The ground: what the file says, else an option of the style with this name, else what a look says, else what the style proposes. The water: the same without an option, and last what goes with the ground. */
export function landOf(
  { seed = USUAL.seed, ground = {}, climate, trees, options: set, water: said }: Scenery,
  { options, ground: own, water: proposed }: Proposed,
  looks: readonly Look[],
): { land: Land; water: Wished | undefined; tint: string | undefined } {
  const { values } = rolled(overlaid(looks), String(seed))
  const chosen = Object.hasOwn(options, 'ground') && valuesOf(options, { ...heard(options, values), ...set }).ground
  const land = {
    ...groundFrom([ground.kind, ground.color, chosen, values.ground, own]),
    ...(ground.horizon && { horizon: ground.horizon }),
    ...(ground.unpaved && { unpaved: true as const }),
  }
  if (climate && !land.color && (land.kind === 'meadow' || land.kind === 'heath')) {
    const colors = PLANTING[climate]
    land.color = treesOfFile(trees).season === 'autumn' ? colors.autumn : colors.grass
  }
  // As the ground, water may have a color in a look.
  const tint = isTint(values.water) ? values.water : undefined
  return { land, water: waterFrom([said, values.water, proposed], land.kind), tint }
}
