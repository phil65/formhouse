import { STYLES } from '../src/scenery/index'

/** Styles of cloth: a house has no walls, and each tent is one room. */
export const CAMPS = ['tents', 'festival']
/** The styles whose houses are divided into rooms: a tent is one room without walls, and a toadstool has a round one a storey. */
export const HOMES = STYLES.filter((style) => ![...CAMPS, 'toadstool'].includes(style))
