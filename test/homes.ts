import { STYLES } from '../src/scenery/index'

/** The styles whose houses have walls, and so rooms to divide and furnish: a tent is one room. */
export const HOMES = STYLES.filter((style) => style !== 'tents')
