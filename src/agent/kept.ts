/**
 * Films kept with the house (`house.films`): as they were written for `film()`, not as they were worked out. So one is
 * read anew against the house as it is: a sofa that has moved takes the camera that looks at it along, doors open
 * where they are now, and what is in the way by then is told.
 */
import { checkFilm, inTheWay, type Remark } from '../house/film-check.js'
import { type Film, rehearse } from '../house/film.js'
import type { House, KeptFilm } from '../house/schema.js'
import { RESERVED } from '../house/shapes.js'
import { readFilm } from './films.js'
import { isBag } from './program.js'

/** What of a kept film is the film itself. */
export type Written = Pick<KeptFilm, 'shots' | 'things' | 'in' | 'out'>

/** More than these nobody finds their film among. */
export const MOST_KEPT = 24

const black = (value: unknown): number | undefined =>
  value === true ? 1 : typeof value === 'number' && value > 0 ? Math.min(10, value) : undefined

/**
 * A film as it was written, if it says the same without the program it came from: one that follows a thing on the
 * way `move()` found, or shows things as they were before the program, is only there while that runs.
 */
export function writtenOf(house: House, raw: unknown, options: unknown, film: Film): Written | undefined {
  const all = isBag(raw) && raw.shots !== undefined ? raw : { ...(isBag(options) ? options : {}), shots: raw }
  const things = all.things === undefined ? [] : [all.things].flat()
  const [start, end] = [black(all.in), black(all.out)]
  const written: Written = {
    shots: Array.isArray(all.shots) ? all.shots : [all.shots],
    ...(things.length && { things }),
    ...(start !== undefined && { in: start }),
    ...(end !== undefined && { out: end }),
  }
  try {
    if (JSON.stringify(readFilm(house, written)) !== JSON.stringify(film)) return undefined
  } catch {
    return undefined
  }
  return structuredClone(written)
}

function idOf(name: string): string {
  const id = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '')
  // Some words can't be ids.
  return !id || RESERVED.includes(id) ? `film${id && '-'}${id}` : id
}

/** One of the house's films, by its id or by what people call it. */
export function findKept(house: Pick<House, 'films'>, what: string): KeptFilm | undefined {
  const films = house.films ?? []
  const said = what.trim().toLowerCase()
  return films.find((one) => one.id === what) ?? films.find((one) => one.name.trim().toLowerCase() === said)
}

/**
 * Keeps a film with the house. One with this id, or else with this name, is replaced; a new one gets an id from its
 * name. The house itself is not changed: the new one is returned.
 */
export function keepFilm<H extends Pick<House, 'films'>>(
  house: H,
  written: Written,
  name: string,
  id?: string,
): { house: H; id: string } {
  const films = house.films ?? []
  const called = name.trim().slice(0, 80)
  if (!called) throw new Error('A film that is kept needs a name')
  // By its name, not by an id that reads like it: a film that was renamed keeps its id.
  const said = called.toLowerCase()
  const old =
    (id === undefined ? undefined : films.find((one) => one.id === id)) ??
    films.find((one) => one.name.trim().toLowerCase() === said)
  if (!old && films.length >= MOST_KEPT) throw new Error(`A house keeps at most ${MOST_KEPT} films: forget one first`)
  let fresh = idOf(called)
  for (let n = 2; films.some((one) => one.id === fresh); n++) fresh = `${idOf(called)}-${n}`
  const { shots, things, in: start, out: end } = structuredClone(written)
  const kept: KeptFilm = {
    id: old?.id ?? fresh,
    name: called,
    shots,
    ...(things?.length && { things }),
    ...(start !== undefined && { in: start }),
    ...(end !== undefined && { out: end }),
  }
  return {
    house: { ...house, films: old ? films.map((one) => (one === old ? kept : one)) : [...films, kept] },
    id: kept.id,
  }
}

/** The house without this film. */
export function dropFilm<H extends Pick<House, 'films'>>(house: H, id: string): H {
  const { films: all = [], ...rest } = house
  const films = all.filter((one) => one.id !== id)
  return (films.length ? { ...rest, films } : rest) as H
}

/** The house with another name for this film; its id stays. */
export function renameFilm<H extends Pick<House, 'films'>>(house: H, id: string, name: string): H {
  const called = name.trim().slice(0, 80)
  if (!called || !house.films) return house
  return { ...house, films: house.films.map((one) => (one.id === id ? { ...one, name: called } : one)) }
}

export interface KeptTry {
  kept: KeptFilm
  /** Missing when it can't be read against this house any more; `error` says why. */
  film?: Film
  remarks: Remark[]
  error?: string
}

/** What was found for a house, by the film as it is written: looking a long film over takes its time in a large house. */
const tried = new WeakMap<House, Map<string, KeptTry>>()

/** A kept film against the house as it is now. Asked again for the same house, it answers at once. */
export function tryKept(house: House, kept: KeptFilm): KeptTry {
  const known = tried.get(house) ?? new Map<string, KeptTry>()
  tried.set(house, known)
  const key = JSON.stringify([kept.shots, kept.things, kept.in, kept.out])
  const old = known.get(key)
  if (old) return { ...old, kept }
  let found: KeptTry
  try {
    const film = readFilm(house, kept.shots, { things: kept.things, in: kept.in, out: kept.out })
    found = { kept, film, remarks: checkFilm(rehearse(house, film)) }
  } catch (error) {
    found = { kept, remarks: [], error: error instanceof Error ? error.message : String(error) }
  }
  known.set(key, found)
  return found
}

/** What is in the way of a kept film now and wasn't in `before`: what a change of the house did to it. */
export function newlyInTheWay(before: House, house: House, kept: KeptFilm): KeptTry {
  const now = tryKept(house, kept)
  const was = tryKept(before, kept)
  if (!now.film) return was.film ? now : { ...now, error: undefined }
  const key = ({ kind, id, shot }: Remark) => `${kind} ${id} ${shot}`
  const known = new Set(was.remarks.filter(inTheWay).map(key))
  return { ...now, remarks: was.film ? now.remarks.filter((one) => inTheWay(one) && !known.has(key(one))) : [] }
}
