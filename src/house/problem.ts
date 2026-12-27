/** What is wrong with a house as data, for a host that shows it where it is in the file. */

export interface Problem {
  /** For a person or a model, with the thing it is about: `wall "south": thickness must be …`. */
  message: string
  /** An error: no house until it is fixed. A warning: it is shown, but looks wrong. */
  severity: 'error' | 'warning'
  /** The thing it is about; a shape of a piece has that of the piece, and the house itself has none. */
  id?: string
  /** The way to it in the JSON, `['floors', 0, 'walls', 2, 'from']`: always to something that is there. */
  path: (string | number)[]
  /** The field it is about; when it is missing, `path` ends at the thing that needs it. */
  field?: string
}

/** Something wrong with an object or a list in a house; where that is only matters when somebody asks. */
export interface Fault {
  message: string
  item: unknown
  /** The field of `item`, or the place in it. */
  key?: string | number
}

/** Nothing in a house is as deep as this. */
const DEEPEST = 12

interface Place {
  path: Problem['path']
  id?: string
}

export function problemsIn(house: unknown, faults: Fault[], severity: Problem['severity']): Problem[] {
  if (!faults.length) return []
  const places = placesIn(house)
  return faults.map(({ message, item, key }) => {
    const { path, id } = places.get(item) ?? { path: [] }
    const there = key !== undefined && Object.hasOwn(item as object, key)
    return {
      message,
      severity,
      ...(id !== undefined && { id }),
      path: there ? [...path, key] : path,
      ...(typeof key === 'string' && { field: key }),
    }
  })
}

/**
 * A copy in which nothing is in two places, as in a file: a program may use an object twice, and then nobody could say
 * which of the two is meant. What contains itself stays as it is.
 */
export function unshared(value: unknown, around: unknown[] = []): unknown {
  if (typeof value !== 'object' || value === null || around.length > DEEPEST || around.includes(value)) return value
  const within = [...around, value]
  if (Array.isArray(value)) return value.map((one) => unshared(one, within))
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, unshared(one, within)]))
}

/** Where every object and list is, also in a house that is none. */
function placesIn(house: unknown): Map<unknown, Place> {
  const places = new Map<unknown, Place>()
  const walk = (item: unknown, path: Place['path'], parent?: string) => {
    if (typeof item !== 'object' || item === null || places.has(item) || path.length > DEEPEST) return
    const id = 'id' in item && typeof item.id === 'string' ? item.id : parent
    places.set(item, { path, id })
    const list = Array.isArray(item) ? item.entries() : Object.entries(item)
    for (const [key, child] of list) walk(child, [...path, key], id)
  }
  walk(house, [])
  return places
}
