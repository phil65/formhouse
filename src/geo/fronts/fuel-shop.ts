import type { Front } from './front.js'
import { shop } from './shop.js'

export const fuelShop: Front = { ...shop, is: ['fuel_shop'], defaultStoreys: 1 }
