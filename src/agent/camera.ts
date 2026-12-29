/** The camera of a still picture at a place of its own: what is said beside the picture, so that nobody guesses why it is black. */
import { find } from '../house/find.js'
import { roomAround } from '../house/film.js'
import { floorElevation, pointInPolygon, roomAt } from '../house/plan.js'
import type { House, P3 } from '../house/schema.js'
import { checkWay } from '../house/way-check.js'
import type { ViewTarget } from './tools.js'

/** Metres to the centimetre. */
const m = (value: number) => String(Math.round(value * 100) / 100 + 0)
const point = (at: P3) => `[${at.map(m).join(', ')}]`

/** Where it is, for the picture's caption: heights count from the ground, which is easily forgotten upstairs. */
export function placeText(house: House, at: P3): string {
  const around = roomAround(house, at)
  if (!around) return `from ${point(at)}`
  const elevation = floorElevation(house, around.floor)
  const room = roomAt(
    house.floors.find(({ id }) => id === around.floor)!,
    [at[0], at[1]],
  )!
  const level = elevation ? ` (elevation ${m(elevation)})` : ''
  return `from ${point(at)}, in ${room.id} on ${around.floor}, ${m(at[2] - elevation)} m above its floor${level}`
}

/** Why such a picture may show nothing. */
export function troubleAt(house: House, { at, view, focus }: ViewTarget): string[] {
  if (!at) return []
  const found = new Set<string>()
  const [x, y, z] = at
  const zone = house.scene.zones.findLast(({ outline }) => pointInPolygon([x, y], outline))
  const ground = zone?.elevation ?? 0
  if (z < ground && !roomAround(house, at))
    found.add(`below the ground${ground ? `, which is at ${m(ground)} there` : ''}: z counts from the ground`)
  for (const { kind, id } of checkWay(house, [{ time: 0, at, yaw: 0, pitch: 0 }])) {
    if (kind === 'thing') found.add(`inside of ${id}`)
    else if (kind === 'wall') found.add(`in the wall ${id} or right at it`)
    else if (kind === 'window' || kind === 'door') found.add(`in the ${kind} ${id}`)
    else if (kind === 'ceiling') found.add(`in the floor of ${id}`)
  }
  const level = house.floors.find(({ id }) => id === view)
  if (level) {
    const elevation = floorElevation(house, level.id)
    if (z < elevation && z >= ground)
      found.add(`below ${level.id}, whose floor is at ${m(elevation)}: z counts from the ground`)
  }
  const lines = found.size ? [`The camera is ${[...found].join(', and ')}.`] : []
  const thing = level && focus !== undefined ? find(house, focus, 'object') : undefined
  if (thing?.kind === 'object' && thing.item.floor && thing.item.floor !== level!.id)
    lines.push(`${focus} is on ${thing.item.floor}, which view: "${level!.id}" doesn't show; leave view out.`)
  return lines
}
