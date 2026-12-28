/** A whole village from a small file, as plain data. Needs neither three.js nor a page. */
export { checkScenery } from './check.js'
export { describeScenery } from './describe.js'
export { SCENERY_SCHEMA, STYLES } from './fields.js'
export { freezeScenery } from './freeze.js'
export { growInsides, type InsideOptions } from './insides/grow.js'
export { heightAt } from './ground.js'
export { GROUND_KINDS, type GroundKind, groundSurfaces } from './kinds.js'
export {
  type GrowOptions,
  type Growth,
  growScenery,
  houseOf,
  lookOptions,
  plotAt,
  SceneryMemory,
  styleOptions,
  styleText,
} from './grow.js'
export type { Dice } from '../sandbox/dice.js'
export type { Option as StyleOption, Options as StyleOptions, OptionsOf, OptionsSchema } from '../sandbox/options.js'
export { type StyleProblem, styleLines } from './reasons.js'
export { standAt } from './stand.js'
export type { Ground, Grown, GrownHouse, Plot, PlotChange, Scenery, Tree, Way } from './schema.js'
export type { Edge, StylePlot, StyleRoom } from './style.js'
