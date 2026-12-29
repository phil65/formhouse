import example from './example.json' with { type: 'json' }
import type { House } from './house/schema.js'

export { renamed } from './house/renamed.js'

/** A small house to begin with. */
export const exampleHouse = (): House => structuredClone(example as unknown as House)
