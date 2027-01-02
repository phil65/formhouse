import type { Front } from './front.js'
import { shop } from './shop.js'

/** The shop beside the pumps, where the map names no other kind that has a front. */
export const fuelShop: Front = { ...shop, is: ['fuel_shop'], shop: true, defaultStoreys: 1 }
