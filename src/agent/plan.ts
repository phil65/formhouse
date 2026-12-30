/** The house in the prompt: what one needs at first sight. `text.ts` has all of it, thing by thing. */
import { CATALOG, objectSize } from '../house/catalog.js'
import { slug } from '../house/edit.js'
import { roomAt } from '../house/plan.js'
import type { Floor, House, HouseObject, Line, Opening, Wall } from '../house/schema.js'
import {
  aboutLines,
  asTold,
  at,
  extent,
  facing,
  fields,
  floorLine,
  hasFront,
  n,
  noted,
  objectsIn,
  openingSpot,
  quoted,
  roofLines,
  roomLine,
  sceneLine,
  underlayLines,
  wallKind,
  zoneLine,
} from './text.js'

/** Up to so many characters a plan says of every thing where it is; in a longer one things are ids by their type. */
const ROOMY = 12_000
/** Over this what is outside and the cables are mostly counted, too. */
const FAR_OVER = 25_000
/** How a plan tells the things: each with its place, only their ids, or outside only some of the ids. */
type Level = 'places' | 'ids' | 'counts'

/** From so many of one type in one place on they share a line, … */
const FEW = 3
/** … and with more than these the line only says how many there are and where. */
const MANY = 10
/** Ids with numbers in a row count as one: of more than these the rest is only counted. */
const MOST_IDS = 8
const FEWER_IDS = 3
/** A zone with more corners is told by its extent. */
const MOST_CORNERS = 8
const USUAL_THICKNESS = { outer: 0.3, inner: 0.12 }

const HOW_TO_READ =
  'In short: a thing without a size has the usual one of its type, a wall without a thickness is 0.3 m (outer) or 0.12 m (inner). house.text(id) of a thing, a room or a floor has the rest: sizes, panes, shutters, colors of doors, cables. Where a line only counts things, house.objects has each of them.'

const HOW_TO_READ_IDS =
  'A large house, in short: things are only ids by type, room by room, with the name in quotes where the id does not say it. For where they are you need no call of its own: look in the program that makes the change. house.get(id) has x, y, faces, size, room; house.objects.filter((o) => o.room === roomId) all of a room with that, (o) => !o.floor what is outside; house.text(roomId) or house.text("outside") the same as text, to return. A wall without a thickness is 0.3 m (outer) or 0.12 m (inner); house.text(id) of a wall, a door or a window has its size, panes, shutters, color.'

/** In the order of the first of each. */
function grouped<T>(list: T[], key: (one: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>()
  for (const one of list) {
    const name = key(one)
    const group = groups.get(name)
    if (group) group.push(one)
    else groups.set(name, [one])
  }
  return [...groups]
}

// ---------------------------------------------------------------- things

const sizeText = (o: HouseObject) => {
  const size = objectSize(o).map(n).join('x')
  // A piece of one's own has no usual size.
  return o.type !== 'custom' && size === CATALOG[o.type]?.size.map(n).join('x') ? '' : size
}

const facingText = (o: HouseObject) => (hasFront(o) ? `faces ${facing(o.rotation)}` : '')

/** What is to be said of a thing after its place. */
const restOf = (house: House, o: HouseObject) => fields(asTold(house, o), 'from', 'lift', 'stands', 'surface', 'accent')

const joined = (head: string, facts: string[]) => [head, ...facts.filter(Boolean)].join(', ')

function objectLine(house: House, o: HouseObject): string {
  const type = o.type === o.id ? '' : ` ${o.type}`
  const front = facingText(o)
  const head = `${quoted(o)}${type} ${at(o.position)}${front && ` ${front}`}`
  return `${joined(head, [sizeText(o), ...restOf(house, o)])}${noted(o)}`
}

/** "bush, bush-2 to bush-46": ids with numbers in a row as one. */
export function idsText(ids: string[], most = MOST_IDS): string {
  const runs: { first: string; last: string; stem: string; next: number; count: number }[] = []
  for (const id of ids) {
    const [, stem = id, digits] = /^(.*-)([1-9]\d*)$/.exec(id) ?? []
    const run = runs.at(-1)
    if (digits && run?.stem === stem && run.next === Number(digits)) {
      Object.assign(run, { last: id, next: run.next + 1, count: run.count + 1 })
    } else runs.push({ first: id, last: id, stem, next: Number(digits ?? Number.NaN) + 1, count: 1 })
  }
  const told = runs.slice(0, most)
  const more = runs.slice(most).reduce((sum, { count }) => sum + count, 0)
  const texts = told.map(({ first, last }) => (first === last ? first : `${first} to ${last}`))
  return `${texts.join(', ')}${more ? ` and ${more} more` : ''}`
}

/** What all of them have in common, or nothing. */
const shared = (list: HouseObject[], text: (o: HouseObject) => string) => {
  const first = text(list[0]!)
  return list.every((o) => text(o) === first) ? first : ''
}

function groupLine(house: House, list: HouseObject[]): string {
  const [size, front] = [shared(list, sizeText), shared(list, facingText)]
  const head = joined(`${list.length} x ${list[0]!.type}`, [front && `each ${front}`, size])
  if (list.length > MANY) {
    const [xs, ys] = [0, 1].map((axis) => list.map((o) => o.position[axis]!)) as [number[], number[]]
    const where = extent([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)])
    return `${head}, within ${where}: ${idsText(list.map(({ id }) => id))} (each one: house.objects)`
  }
  const one = (o: HouseObject) =>
    [o.id, at(o.position), ...(front ? [] : [facingText(o)]), ...(size ? [] : [sizeText(o)]), ...restOf(house, o)]
      .filter(Boolean)
      .join(' ')
  return `${head}: ${list.map(one).join(', ')}`
}

/** Whether one can tell the name from the id: "bird-house" is the "Bird house", "bird-house-2" another one. */
const saysName = ({ id, name }: HouseObject) => !name || id.replace(/-\d+$/, '') === slug(name) || id === slug(name)

/** What is in one place in a large house: "sofa; chair: chair-1 to chair-4, grandmas "The old one"". */
function idsLine(objects: HouseObject[]): string {
  const types = grouped(objects, (o) => o.type).map(([type, list]) => {
    const [plain, special] = [true, false].map((is) => list.filter((o) => (saysName(o) && !o.note) === is))
    const ids = [
      ...(plain!.length
        ? [
            idsText(
              plain!.map(({ id }) => id),
              Number.POSITIVE_INFINITY,
            ),
          ]
        : []),
      ...special!.map((o) => `${saysName(o) ? o.id : quoted(o)}${o.note ? ' (has a note)' : ''}`),
    ].join(', ')
    return ids === type ? type : `${type}: ${ids}`
  })
  return types.join('; ')
}

/** Of what is outside only how many there are of each type, and some ids. */
const countLines = (objects: HouseObject[]) =>
  grouped(objects, (o) => o.type).map(
    ([type, list]) => `${list.length} x ${type}: ${idsText(list.map(({ id }) => id))}`,
  )

/** One line for each thing, or for all of a type that have no name, no note and no parts of their own. */
function objectLines(house: House, objects: HouseObject[]): string[] {
  const alike = grouped(objects, (o) => (o.name || o.note || o.from || o.type === 'custom' ? o.id : `type ${o.type}`))
  return alike.flatMap(([, list]) =>
    list.length < FEW ? list.map((o) => objectLine(house, o)) : [groupLine(house, list)],
  )
}

// ---------------------------------------------------------------- the house

function openingLine(floor: Floor, wall: Wall, o: Opening): string {
  const { range, sides } = openingSpot(floor, wall, o)
  return `${o.id} ${o.type} at ${n(o.at)} (${range})${o.type === 'window' ? `, sill ${n(o.sill)}` : ''}, joins ${sides.join(' and ')}`
}

function wallLines(floor: Floor, wall: Wall, usual: string | undefined): string[] {
  const thick =
    wall.thickness === USUAL_THICKNESS[wall.exterior ? 'outer' : 'inner'] ? '' : `${n(wall.thickness)} thick`
  const surface = wall.exterior && wall.surface === usual ? '' : (wall.surface ?? (wall.exterior ? 'no surface' : ''))
  const line = joined(`${wall.id}: ${wallKind(floor, wall)}, ${at(wall.from)} to ${at(wall.to)}`, [thick, surface])
  return [`- ${line}`, ...wall.openings.map((o) => `  - ${openingLine(floor, wall, o)}`)]
}

/** What most outer walls look like. */
function usualSurface(walls: Wall[]): string | undefined {
  const outer = walls.filter((wall) => wall.exterior)
  const [most] = grouped(outer, (wall) => wall.surface ?? '').sort(([, a], [, b]) => b.length - a.length)
  return most?.[0] || undefined
}

function cableLines(cables: Line[], level: Level): string[] {
  if (!cables.length) return []
  const types = grouped(cables, (line) => line.type)
  const list = types.map(
    ([type, lines]) =>
      `${lines.length} x ${type} ${idsText(
        lines.map(({ id }) => id),
        level === 'counts' ? FEWER_IDS : MOST_IDS,
      )}`,
  )
  return [`Cables and pipes (their ways: house.text(id) or house.lines): ${list.join('; ')}`]
}

/** The things of a room, or of what is outside every room. */
function inside(house: House, objects: HouseObject[], level: Level): string[] {
  if (level === 'places') return objectLines(house, objects).map((line) => `  - ${line}`)
  return objects.length ? [`  ${idsLine(objects)}`] : []
}

function outside(house: House, level: Level): string[] {
  const objects = house.objects.filter((o) => !o.floor)
  if (level === 'places') return ['Outside:', ...objectLines(house, objects).map((line) => `- ${line}`)]
  if (level === 'ids') return ['Outside:', idsLine(objects)]
  return ['Outside (all of it: house.text("outside")):', ...countLines(objects).map((line) => `- ${line}`)]
}

function floorLines(house: House, floor: Floor, level: Level): string[] {
  const usual = usualSurface(floor.walls)
  const lost = house.objects.filter((o) => o.floor === floor.id && !roomAt(floor, o.position))
  return [
    `Floor ${floorLine(house, floor)}`,
    'Rooms and what is in them:',
    ...floor.rooms.flatMap((room) => [
      `- ${roomLine(house, floor, room)}`,
      ...inside(house, objectsIn(house, floor, room), level),
    ]),
    ...(lost.length ? ['Outside every room:', ...inside(house, lost, level)] : []),
    `Walls and their openings (at = metres from the wall's first point)${usual ? `, the outer ones ${usual} unless it says otherwise` : ''}:`,
    ...floor.walls.flatMap((wall) => wallLines(floor, wall, usual)),
    ...cableLines(
      (house.lines ?? []).filter((line) => line.floor === floor.id),
      level,
    ),
    ...underlayLines(house, floor.id),
  ]
}

const planAt = (house: House, level: Level): string =>
  [
    level === 'places' ? HOW_TO_READ : HOW_TO_READ_IDS,
    ...aboutLines(house),
    ...house.floors.flatMap((floor) => floorLines(house, floor, level)),
    'Roofs:',
    ...house.roofs.flatMap(roofLines),
    sceneLine(house),
    ...house.scene.zones.map((zone) => `- ${zoneLine(zone, MOST_CORNERS)}`),
    ...underlayLines(house),
    ...outside(house, level),
  ].join('\n')

/**
 * The plan as the prompt has it, with a first line that says how to read it and where the rest is. A small house has
 * every thing with its place, so that most wishes need no look into it; a large one says less, thing by thing.
 */
export function planText(house: House): string {
  const places = planAt(house, 'places')
  if (places.length <= ROOMY) return places
  const ids = planAt(house, 'ids')
  return ids.length <= FAR_OVER ? ids : planAt(house, 'counts')
}
