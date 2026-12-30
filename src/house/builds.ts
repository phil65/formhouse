/**
 * Several things that one program makes together: the stands and masts of a stadium, the stalls of a market. They stand in the
 * house as any others, so whoever shows, moves or keeps a house has nothing to know of it, and nothing runs when one is opened.
 * Beside them the house has the program and what is set (`builds`, `sources`). When that changes, the program runs as it was and as it is
 * now: what the house has other than it made is by hand, and is laid over what it makes now. What runs it is `src/props/build.ts`.
 */
import { type ChangeFault, changedHouse, laidOver } from './changes.js'
import { entries } from './find.js'
import { changeOf } from './rooms.js'
import type { Build, Change, Changes, House, HouseObject, P2, Part } from './schema.js'
import { validateHouse } from './validate.js'

/** A build can't be made; nothing has changed. The message has the line of its program. */
export class BuildError extends Error {}

export const buildIn = (house: Pick<House, 'builds'>, id: unknown): Build | undefined =>
  house.builds?.find((one) => one.id === id)
const idOf = (build: Pick<Build, 'id'>, name: string) => `${build.id}.${name}`
const nameOf = (build: Pick<Build, 'id'>, id: string) => id.slice(build.id.length + 1)

/** The things of the house that came out of it and are still there. Only an id says so: a copy of one has its own. */
export const thingsOfBuild = (house: Pick<House, 'objects'>, build: Pick<Build, 'id'>): HouseObject[] =>
  house.objects.filter(({ id }) => id.startsWith(idOf(build, '')))

/** To a tenth of a millimetre, as all that comes out of a program. */
const exact = (value: number) => Math.round(value * 1e4) / 1e4 + 0
const degrees = (value: number) => exact(((value % 360) + 360) % 360)
function turned([x, y]: P2, by: number): P2 {
  // A quarter turn has no digits behind it.
  const [sin, cos] = [Math.sin((by * Math.PI) / 180), Math.cos((by * Math.PI) / 180)].map((v) => Math.round(v * 1e12) / 1e12) as P2 // prettier-ignore
  return [x * cos - y * sin, x * sin + y * cos]
}

/** What the program made, in its own frame and by its own names, as things of the house. */
export function placedBuild(build: Build, things: readonly HouseObject[]): HouseObject[] {
  const { position: [x, y] = [0, 0], rotation = 0, floor } = build
  const names = new Set(things.map(({ id }) => id))
  return things.map(({ stands, ...thing }) => {
    const [dx, dy] = turned(thing.position, rotation)
    const [base = '', ...part] = stands?.split('/') ?? []
    return {
      ...thing,
      id: idOf(build, thing.id),
      ...(floor !== undefined && { floor }),
      position: [exact(x + dx), exact(y + dy)],
      rotation: degrees(thing.rotation + rotation),
      ...(stands !== undefined && { stands: names.has(base) ? [idOf(build, base), ...part].join('/') : stands }),
      // They may touch each other.
      group: thing.group ?? build.id,
    }
  })
}

/** Changes by part, or none when these are other parts altogether. */
function partChanges(was: readonly Part[], now: readonly Part[]): Changes | undefined {
  const [old, own] = [was, now].map((parts) => new Map(parts.map((part) => [part.name ?? '', part])))
  if (own!.size !== now.length || now.some(({ name }) => name === undefined || !old!.has(name))) return undefined
  return Object.fromEntries(
    was.flatMap((part): [string, 'none' | Change][] => {
      const next = own!.get(part.name!)
      if (!next) return [[part.name!, 'none']]
      const keys = new Set([...Object.keys(part), ...Object.keys(next)])
      const fields = [...keys].flatMap((key) => {
        const [before, after] = [part, next].map((one) => (one as unknown as Record<string, unknown>)[key])
        return JSON.stringify(before) === JSON.stringify(after) ? [] : [[key, after ?? null] as const]
      })
      return fields.length ? [[part.name!, Object.fromEntries(fields)]] : []
    }),
  )
}

/**
 * What the house has other than the program made it. How far something was moved and turned counts from where it was made (`move`, `turn`), so
 * it goes along with a stand that gets deeper.
 */
export function byHand(house: Pick<House, 'objects'>, build: Build, made: readonly HouseObject[]): Changes {
  const there = new Map(house.objects.map((one) => [one.id, one]))
  return Object.fromEntries(
    made.flatMap((was): [string, 'none' | Change][] => {
      const now = there.get(was.id)
      const change = changeOf(was, now)
      if (!change) return []
      if (change === 'none') return [[nameOf(build, was.id), 'none']]
      const { position: _, rotation: __, parts, ...fields } = change
      const [dx, dy] = turned([now!.position[0] - was.position[0], now!.position[1] - was.position[1]], -(build.rotation ?? 0)) // prettier-ignore
      const move: P2 = [exact(dx), exact(dy)]
      const turn = degrees(now!.rotation - was.rotation)
      const within = Array.isArray(parts) && was.parts ? partChanges(was.parts, now!.parts!) : undefined
      const all: Change = {
        ...fields,
        ...(move.some(Boolean) && { move }),
        ...(turn && { turn }),
        ...(within ? Object.keys(within).length && { changes: within } : parts !== undefined && { parts }),
      }
      return Object.keys(all).length ? [[nameOf(build, was.id), all]] : []
    }),
  )
}

/** Those that have something to hold on to, and the others: they wait until it is there again. */
function split(made: readonly HouseObject[], build: Build, changes: Changes): { now: Changes; later: Changes } {
  const [now, later]: [Changes, Changes] = [{}, {}]
  const there = new Map(made.map((one) => [nameOf(build, one.id), one]))
  for (const [name, change] of Object.entries(changes)) {
    const thing = there.get(name)
    if (!thing) later[name] = change
    else if (change === 'none' || !change.changes || !thing.parts) now[name] = change
    else {
      const { changes: within, ...fields } = change
      const parts = new Set(thing.parts.map((part) => part.name))
      const [here, gone] = [true, false].map((is) =>
        Object.fromEntries(Object.entries(within).filter(([part]) => parts.has(part) === is)),
      ) as [Changes, Changes]
      if (Object.keys(gone).length) later[name] = { changes: gone }
      if (Object.keys(here).length || Object.keys(fields).length)
        now[name] = { ...fields, ...(Object.keys(here).length && { changes: here }) }
    }
  }
  return { now, later }
}

export interface Rebuilt {
  house: House
  /** What the program makes now, by the ids in the house. */
  things: string[]
  /** What was there before and isn't any more. */
  gone: string[]
  /** Changes by hand whose thing or part isn't there now: "kiosk", "north.row-40". */
  waiting: string[]
  /** Changes by hand that can't be done any more, with the reason. */
  faults: ChangeFault[]
}

/**
 * The house with what the program makes now in the place of what it made before. `before`: that as it came out then, to know
 * what was changed by hand since; without it nothing was. Throws nothing: `validateHouse` says what is wrong with it.
 */
export function withBuild(
  house: House,
  build: Build,
  made: readonly HouseObject[],
  before?: readonly HouseObject[],
): Rebuilt {
  const old = buildIn(house, build.id)
  const hand = old && before ? byHand(house, old, before) : {}
  const { now, later } = split(made, build, laidOver(old?.changes ?? {}, hand))
  const ours = new Set([...(before ?? []), ...made].map(({ id }) => id))
  const alone: House = {
    ...house,
    scene: { ...house.scene, zones: [] },
    floors: house.floors.map((floor) => ({ ...floor, walls: [], rooms: [] })),
    roofs: [],
    lines: [],
    underlays: [],
    films: [],
    builds: [],
    // What it stands on or is plugged into may be no thing of the build.
    objects: [...house.objects.filter((one) => !ours.has(one.id)), ...made.map((one) => ({ ...one }))],
  }
  const inHouse = Object.fromEntries(
    Object.entries(now).map(([name, change]): [string, 'none' | Change] => {
      const id = idOf(build, name)
      if (change === 'none') return [id, change]
      const { move, turn, ...fields } = change as Change & { move?: P2; turn?: number }
      const thing = made.find((one) => one.id === id)!
      const [dx, dy] = turned(move ?? [0, 0], build.rotation ?? 0)
      const [x, y] = thing.position
      return [
        id,
        {
          ...fields,
          ...(move && { position: [exact(x + dx), exact(y + dy)] }),
          ...(turn !== undefined && { rotation: degrees(thing.rotation + turn) }),
        },
      ]
    }),
  )
  const known = new Set(validateHouse(alone))
  const { house: changed, faults } = changedHouse(alone, inHouse, (one) =>
    validateHouse(one).find((message) => !known.has(message)),
  )
  const things = changed.objects.filter(({ id }) => ours.has(id))
  const next = new Map(things.map((one) => [one.id, one]))
  const was = new Set((before ?? []).map(({ id }) => id))
  // In the place of what they were: a house reads the same from top to bottom.
  const objects = house.objects.flatMap((one) => {
    if (!was.has(one.id)) return [one]
    const now = next.get(one.id)
    next.delete(one.id)
    return now ? [now] : []
  })
  const { changes: _, ...rest } = build
  const kept: Build = { ...rest, ...(Object.keys(later).length && { changes: later }) }
  const builds = house.builds ?? []
  const all = [...objects, ...next.values()]
  const there = new Set(all.map(({ id }) => id))
  return {
    house: {
      ...house,
      objects: all,
      builds: old ? builds.map((one) => (one === old ? kept : one)) : [...builds, kept],
    },
    things: things.map(({ id }) => id),
    gone: [...was].filter((id) => !there.has(id)),
    waiting: Object.entries(later).flatMap(([name, change]) =>
      change !== 'none' && change.changes ? Object.keys(change.changes).map((part) => `${name}.${part}`) : [name],
    ),
    faults,
  }
}

/** Without the builds of which nothing is left, and the programs that no build names: undo brings them back. */
export function withoutEmptyBuilds<H extends Pick<House, 'builds' | 'sources' | 'objects'>>(house: H): H {
  if (!house.builds) return house
  const { builds: all, sources = {}, ...rest } = house
  const builds = all.filter((one) => thingsOfBuild(house, one).length)
  const texts = Object.fromEntries(Object.entries(sources).filter(([name]) => builds.some(({ from }) => from === name)))
  if (builds.length === all.length && Object.keys(texts).length === Object.keys(sources).length) return house
  return (builds.length ? { ...house, builds, sources: texts } : rest) as H
}

/** Why no new build can be called that. */
export function wrongName(house: House, id: string): string | undefined {
  if (!/^[a-z0-9][\w-]*$/i.test(id)) return `the id of a build is letters, digits and "-", such as stadium, got "${id}"`
  const other = entries(house).find((one) => one.id === id || one.id.startsWith(`${id}.`))
  return other && `the house has a ${other.kind} "${other.id}" already: give the build another id`
}
