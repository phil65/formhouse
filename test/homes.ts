import { STYLES } from '../src/scenery/index'

/** The styles whose houses are divided into rooms: a tent is one room without walls, and a toadstool has a round one a storey. */
export const HOMES = STYLES.filter((style) => !['tents', 'toadstool'].includes(style))
