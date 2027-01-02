/** All that comes along, from a chair to the plan of a town, in one list to choose from. */
import type { Meta, StockItem } from '../meta.js'
import { STANDARD_PATTERN } from '../patterns/index.js'
import { STANDARD } from '../pieces/index.js'
import { STANDARD_ROOM } from '../rooms/index.js'
import { STANDARD_SUITE } from '../suites/index.js'
import { LAYOUTS } from './layouts/fields.js'
import { SHIPPED } from './styles/index.js'

const FACHWERK: Meta = {
  about: 'Half-timbered houses and barns of a village',
  roles: ['house', 'farm'],
  tags: ['early-modern', 'central-european', 'village', 'timber-frame', 'rustic'],
}

const listed = (level: StockItem['level'], all: Readonly<Record<string, { meta: Meta }>>): StockItem[] =>
  Object.entries(all).map(([name, { meta }]) => ({ level, name, ...meta }))

/** Pieces, rooms, styles and layouts by the names a house or a place has for them. `findInStock` finds what fits. */
export const STOCK: readonly StockItem[] = [
  ...listed('piece', STANDARD),
  ...listed('suite', STANDARD_SUITE),
  ...listed('room', STANDARD_ROOM),
  ...listed('style', { fachwerk: { meta: FACHWERK }, ...SHIPPED }),
  ...listed('layout', LAYOUTS),
  ...listed('pattern', STANDARD_PATTERN),
]
