/** A house on the screen: `HouseView` only shows it, `Stage` is what a viewer that does more builds on. */
export { HouseView } from './house-view.js'
export { type Look, MAX_LIGHTS, type Shot, Stage } from './stage.js'
export { type Host, Projector, type Sheet } from './projector.js'
export { type CameraPose, type Flight, fitting, fly, FOV, hasUnderlays, resolve } from '../build/poses.js'
export { type Eyes, sees } from './sees.js'
export { LINE_COLORS, type Paint } from './lines.js'
export { stateAt, TRAIL } from './trail.js'
export { type Mood, mood, skyTexture } from './sky.js'
