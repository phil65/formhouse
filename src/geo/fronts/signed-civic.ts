import { civic } from './civic.js'
import type { Front } from './front.js'
import { fascia } from './shop.js'

/** A hospital or campus can give its name to an otherwise plain entrance. */
export const signedCivic: Front = {
  is: [],
  make(at) {
    const { openings } = civic.make(at)
    const door = openings.find((opening) => opening.type === 'glassdoor')
    if (!door || !at.name) return { openings }
    const height = Math.min(0.5, at.height - door.height - 0.06)
    const parts = fascia(at.name, door.width + 0.3, door.height + 0.03, height, '#345963')
    for (const part of parts) part.at![0] += door.at - at.length / 2
    return { openings, parts }
  },
}
