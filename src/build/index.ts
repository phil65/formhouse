/** Houses as three.js objects. Works without a page: textures are computed; only lettering needs a canvas. */
export { buildSeeThrough, buildStructure } from './structure.js'
export { buildObject } from './objects.js'
export { buildUnderlays, showUnderlays } from './underlays.js'
export { GLOSS, MaterialLibrary, PAINT, parseColor, plainColor, surfaceColor } from './materials.js'
export { finishPainting } from './textures.js'
export type { Materials } from './types.js'
