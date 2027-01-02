/** Everything the library can say about a house file at once. */
import { buildingFaults } from './building-check.js'
import { type Files, fileFaults } from './files.js'
import { entries } from './find.js'
import { disguisedIn } from './pattern.js'
import { placementFaults } from './place.js'
import { type Fault, type Problem, problemsIn, unshared } from './problem.js'
import { filled, type FindProp, propFaults, refuseFilled } from './props.js'
import { idIn } from './rooms.js'
import type { House, HouseObject, Room } from './schema.js'
import { hoursOf, timeOf } from './sun.js'
import { MATERIAL_NAMES } from './surface.js'
import { houseFaults, recipeFaults, sizeFaults, surfaceFaults } from './validate.js'

export interface CheckOptions {
  /** The materials there are besides the house's own; default those of `formhouse/three`. */
  materials?: Iterable<string>
  /** What is in the files the house names (`readFiles`); without it they are not looked at. */
  files?: Files
  /** What its props are (`of` of `fillProps`): it is checked with their parts, and their errors are told, too. */
  props?: FindProp
  /** Also whether things stand well, block doors or are in each other, and the building holds together: what takes longest. Default true. */
  placement?: boolean
}

/**
 * What is wrong with a house and where: its errors, or the warnings of one without any. With `props` an error can also be
 * that of a prop, before the warnings: then the house can be shown, with a box in its place. It is the house as it was
 * written: one that is filled in is refused. The texts are those of
 * `validateHouse`, `placementWarnings`, `surfaceWarnings` and `fileProblems`, those about the building (`plan`), and one about pieces out of shape.
 */
export function checkHouse(
  given: unknown,
  { materials = Object.keys(MATERIAL_NAMES), files, props, placement = true }: CheckOptions = {},
): Problem[] {
  refuseFilled(given)
  const value = unshared(given)
  const errors = houseFaults(value)
  if (errors.length) return problemsIn(value, errors, 'error')
  const house = value as House
  const full = props ? filled(house, props) : house
  const ids = entries(house).map(({ id }) => id)
  const warnings = [
    ...(placement ? placementFaults(full, [...ids, ...full.objects.map(({ id }) => id)]) : []),
    ...(placement ? buildingFaults(full) : []),
    ...surfaceFaults(full, materials),
    ...lightFaults(house),
    ...patternFaults(house),
    ...recipeFaults(house),
    ...sizeFaults(full),
    ...(files ? fileFaults(house, files) : []),
    ...(props ? propFaults(house, props, 'warning') : []),
  ]
  if (!props) return problemsIn(house, warnings, 'warning')
  const broken = propFaults(house, props)
  // One that is missing is told as an error already.
  const others = warnings.filter(({ item, key }) => !broken.some((one) => one.item === item && one.key === key))
  return [...problemsIn(house, broken, 'error'), ...problemsIn(house, others.map(asWritten(house, full)), 'warning')]
}

/** What is about a part of a prop is at the name of its file: the part is nowhere in the house. */
function asWritten(house: House, full: House): (fault: Fault) => Fault {
  const rooms = house.floors.flatMap((floor) => floor.rooms)
  const roomOf = ({ id }: HouseObject) => rooms.find((room) => room.from !== undefined && id.startsWith(idIn(room, '')))
  // Those that come from the file of a room are after all others, and nowhere in the file.
  const at = (object: HouseObject, i: number) => house.objects[i] ?? roomOf(object)
  const written = new Map<unknown, unknown>(full.objects.map((object, i) => [object, at(object, i)]))
  for (const [i, floor] of house.floors.entries()) written.set(full.floors[i], floor)
  // With the walls and the floor that its file gave it.
  const painted = full.floors.flatMap((floor) => floor.rooms)
  for (const [i, room] of rooms.entries()) if (painted[i] !== room) written.set(painted[i], room)
  const parts = new Map<unknown, unknown>(
    full.objects.flatMap((object, i) =>
      object.from === undefined || !object.parts ? [] : [[object.id, at(object, i)] as const],
    ),
  )
  return (fault) => {
    const item = written.get(fault.item)
    // Of a room that has it itself it is where it stands.
    const isOwn =
      painted.includes(fault.item as Room) &&
      (fault.item as Record<string, unknown>)[fault.key!] ===
        (item as Record<string, unknown> | undefined)?.[fault.key!]
    if (item) return { ...fault, item, ...(rooms.includes(item as Room) && !isOwn && { key: 'from' }) }
    const object = fault.id !== undefined && fault.kind === 'material' ? parts.get(fault.id) : undefined
    return object ? { ...fault, item: object, key: 'from' } : fault
  }
}

/** `time` follows from `sun`: by hand one can write an evening at an hour when it is still day. */
function lightFaults({ scene }: House): Fault[] {
  const { sun, time } = scene
  if (!sun || timeOf(sun) === time) return []
  const { month, hour } = sun
  const instead = time === 'day' ? 'an hour by day' : `an hour from ${hoursOf(time, month)}`
  return [
    {
      message: `scene: time is "${time}", but at ${hour} o'clock in month ${month} it is ${timeOf(sun)}, and in a film it looks so: write ${instead}, time "${timeOf(sun)}", or leave sun out`,
      item: scene,
      key: 'sun',
      kind: 'light',
    },
  ]
}

/** Patterns that this library only draws as pictures, but that load or run something in a page that takes in the SVG. */
const patternFaults = ({ materials }: House): Fault[] =>
  Object.entries(materials).flatMap(([name, item]) => {
    const faults: Fault[] = []
    const problem = item.image && disguisedIn(item.image)
    if (problem)
      faults.push({
        message: `material "${name}": ${problem}; it still shows, but draw it without that`,
        item,
        key: 'image',
        kind: 'material',
      })
    const relief = 'relief' in item ? item.relief?.image : undefined
    const flaw = relief && disguisedIn(relief)
    if (flaw)
      faults.push({
        message: `material "${name}" relief: ${flaw}; it still shows, but draw it without that`,
        item,
        key: 'relief',
        kind: 'material',
      })
    return faults
  })
