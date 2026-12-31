/** Houses as three.js objects. Works without a page: textures are computed; only lettering needs a canvas. */
export { buildSeeThrough, buildStructure } from './structure.js'
export { buildObject } from './objects.js'
export { type DoorLeaf, type HouseLeaf, leafOf, leavesIn } from './moving.js'
export { boundsOf, placeObject, roomBox } from './placing.js'
export { buildInParts, showBuilt } from './built.js'
export { type CameraPose, fitting, FOV, hasUnderlays, poseOf, resolve } from './poses.js'
export type { ViewTarget } from '../agent/tools.js'
export { buildUnderlays, showUnderlays } from './underlays.js'
export {
  GLOSS,
  MaterialLibrary,
  type MaterialOptions,
  PAINT,
  parseColor,
  plainColor,
  surfaceColor,
} from './materials.js'
export { disposeModel, loadModel, modelAs, type ModelDecoders } from './models.js'
export { disposeBuilt } from './shared.js'
export { finishPainting } from './textures.js'
export { buildScenery, type BuiltScenery, SceneryBuilder, type SceneryBuildOptions } from './scenery/index.js'
export type { Field, Land, Materials } from './types.js'
export { weightOf } from './weight.js'
