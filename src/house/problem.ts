/** What is wrong with a house as data, for a host that shows it where it is in the file. */

/**
 * What a warning is about, what matters most first. `door`, `window`: something is in front of one; `opens`: a door that
 * meets something before it is far open; `overlap`: two things in the same spot; `height`: into the ceiling or the roof;
 * `hang`: in the air, or down into something; `room`: in no room, or not where such things are; `opening`: a window or
 * door itself; `plan`: the building, such as a room without a door or walls that don't meet; `way`: one doesn't get to
 * something any more; `window` is mostly a remark, so it comes last.
 */
export const WARNING_KINDS = [
  'plan',
  'door',
  'way',
  'stairs',
  'wall',
  'overlap',
  'opens',
  'opening',
  'roof',
  'height',
  'hang',
  'room',
  'file',
  'material',
  'piece',
  'light',
  'window',
] as const
export type WarningKind = (typeof WARNING_KINDS)[number]

export interface Warning {
  kind: WarningKind
  message: string
  /** The thing it is about. */
  id?: string
  /** The second thing, where it is about two that are in each other. */
  other?: string
}

/**
 * What is the matter with a finished 3D model (`from: "sofa.glb"`), for a host with words of its own. `missing`: there is no such file, or it
 * can't be read; `other`: it is no `.glb`; `broken`; `large`: more than is taken; `apart`: it needs other files; `moving`: a skeleton or
 * shapes that change; `unread`: what else isn't read; `packed`: the host has handed in no decoder for it; `size`: it is hardly in metres.
 */
export const MODEL_PROBLEMS = [
  'missing',
  'other',
  'broken',
  'large',
  'apart',
  'moving',
  'unread',
  'packed',
  'size',
] as const
export type ModelProblemKind = (typeof MODEL_PROBLEMS)[number]
export interface ModelProblem {
  kind: ModelProblemKind
  /** Of `size`: metres along its longest side as it is now. */
  longest?: number
  /** Of `size`: what `options.scale` may be instead, and how long it is then. The likely ones first, maybe none. */
  fits?: { scale: number; longest: number }[]
}

/** Why a model can't be taken or shown, said behind the name of its file. */
export class ModelError extends Error {
  override name = 'ModelError'
  constructor(
    readonly kind: ModelProblemKind,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
  }
}

export interface Problem {
  /** A machine-readable reason for a scenery fault. */
  code?: string
  /** For a person or a model, with the thing it is about: `wall "south": thickness must be …`. */
  message: string
  /** An error: no house until it is fixed. A warning: it is shown, but looks wrong. */
  severity: 'error' | 'warning'
  /** What a warning is about; an error has none. */
  kind?: WarningKind
  /** About a finished 3D model: what it is, as data. */
  model?: ModelProblem
  /** The thing it is about; a shape of a piece has that of the piece, that around a flat is `building`, and the house itself has none. */
  id?: string
  /** The id of the second thing, where it is about two that are in each other. */
  other?: string
  /** The way to it in the JSON, `['floors', 0, 'walls', 2, 'from']`: always to something that is there. */
  path: (string | number)[]
  /** The field it is about; when it is missing, `path` ends at the thing that needs it. */
  field?: string
}

/** Something wrong with an object or a list in a house; where that is only matters when somebody asks. */
export interface Fault {
  code?: string
  severity?: Problem['severity']
  message: string
  item: unknown
  /** The field of `item`, or the place in it. */
  key?: string | number
  /** Warnings have one. */
  kind?: WarningKind
  model?: ModelProblem
  /** The thing it is about, where `item` is only a part of it. */
  id?: string
  /** The second thing, where it is about two that are in each other. */
  other?: string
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
  return faults.map(({ message, item, key, kind, model, other, id: about, code, severity: level }) => {
    const place = places.get(item)
    const path = place?.path ?? []
    const id = about ?? place?.id
    const there = key !== undefined && Object.hasOwn(item as object, key)
    return {
      message,
      severity: level ?? severity,
      ...(code && { code }),
      ...(kind && { kind }),
      ...(model && { model }),
      ...(id !== undefined && { id }),
      ...(other !== undefined && { other }),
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
    // Things are in lists: elsewhere `id` is a name somebody chose, as that of an option.
    const isThing = typeof path.at(-1) === 'number' && 'id' in item && typeof item.id === 'string'
    const id = isThing ? (item.id as string) : parent
    places.set(item, { path, id })
    const list = Array.isArray(item) ? item.entries() : Object.entries(item)
    for (const [key, child] of list) walk(child, [...path, key], id)
  }
  walk(house, [])
  return places
}

/** All of them in lines up to this many. */
export const MOST_WARNINGS = 8
/** Of each kind so many things by their id. */
const NAMED = 5

/**
 * Warnings as lines for an agent. Many of them mostly have few causes, and the first of a long list say nothing of the
 * rest: then it is one line for each kind, with how many, about what, and one of them in full.
 */
export function warningLines(warnings: Warning[], most = MOST_WARNINGS): string[] {
  if (warnings.length <= most) return warnings.map(({ message }) => message)
  return WARNING_KINDS.flatMap((kind) => {
    const some = warnings.filter((one) => one.kind === kind)
    if (!some.length) return []
    const first = some[0]!
    if (some.length === 1) return [`${kind} (1): ${first.message}`]
    const ids = [...new Set(some.flatMap(({ id }) => id ?? []))]
    const named = ids.slice(0, NAMED).join(', ') + (ids.length > NAMED ? ', …' : '')
    return [`${kind} (${some.length})${named && `: ${named}`}; the first: ${first.message}`]
  })
}
