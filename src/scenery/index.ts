/** A whole village from a small file, as plain data. Needs neither three.js nor a page. */
export { checkScenery } from './check.js'
export { describeScenery } from './describe.js'
export { SCENERY_SCHEMA, STYLES } from './fields.js'
export { heightAt } from './ground.js'
export {
  type GrowOptions,
  type Growth,
  growScenery,
  houseOf,
  plotAt,
  SceneryMemory,
  styleOptions,
  styleText,
} from './grow.js'
export type { OptionsOf, OptionsSchema, StyleOption, StyleOptions } from './options.js'
export { type StyleProblem, styleLines } from './reasons.js'
export type { Ground, Grown, GrownHouse, Plot, Scenery, Tree, Way } from './schema.js'
export type { Dice, Edge, StylePlot, StyleRoom } from './style.js'
