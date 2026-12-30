/** An empty house of a size: one room, a door, a roof. Where a small one begins that `growPlan` has no rooms for. */
import { blankHouse } from './blank.js'
import type { House, P2, Rect, Roof } from './schema.js'
import { isRecord } from './shapes.js'

/** What an agent or the program of a house says about it. */
export interface NewShell {
  /** West to east and south to north, in metres, from the middle of one wall to that of the next. */
  size: P2
  /** Of the walls; default 2.5. */
  height?: number
  /** Default "gable". Its other fields as in the house: pitch, ridge, surface, overhang. */
  roof?: Roof['type'] | Partial<Omit<Roof, 'id' | 'rect' | 'items' | 'eaves'>>
}

const SIZE = [2, 30] as const
const HEIGHT = [2, 6] as const
/** Of the garden around it. */
const AROUND = 8
const ROOFS: readonly Roof['type'][] = ['gable', 'hip', 'shed', 'flat', 'mansard', 'gambrel', 'barrel']
const FIELDS = ['size', 'height', 'roof']

const isIn = (n: unknown, [low, high]: readonly [number, number]): n is number =>
  typeof n === 'number' && n >= low && n <= high

/** Its walls are g-south, g-east, g-north and g-west, its room is room-1, its door front-door in the south, its roof roof. */
export function shellHouse(name: string, given: unknown): House {
  const like = 'shell({size: [6, 4], height: 2.5, roof: "gable"})'
  if (!isRecord(given)) throw new Error(`${like}: the size is missing`)
  const other = Object.keys(given).find((key) => !FIELDS.includes(key))
  if (other) throw new Error(`${like} has no "${other}"; change the rest of it with set() afterwards`)
  const { size, height = 2.5, roof = 'gable' } = given as unknown as NewShell
  if (!Array.isArray(size) || size.length !== 2 || !size.every((one) => isIn(one, SIZE)))
    throw new Error(`size: give [west to east, south to north] in metres, each ${SIZE.join(' to ')}`)
  if (!isIn(height, HEIGHT)) throw new Error(`height: ${HEIGHT.join(' to ')} m`)
  const { type = 'gable', ...more } = typeof roof === 'string' ? { type: roof } : roof
  if (!ROOFS.includes(type))
    throw new Error(`roof: one of ${ROOFS.join(', ')}, or fields such as {type: "shed", pitch: 12}`)

  const house = blankHouse(name, { floor: 'Ground floor', room: 'Room' })
  const [w, d] = size
  /** The corners of the blank one, where they are now. */
  const at = ([x, y]: P2): P2 => [x && w, y && d]
  const [floor] = house.floors
  floor!.height = height
  for (const wall of floor!.walls) {
    Object.assign(wall, { from: at(wall.from), to: at(wall.to) })
    wall.openings = wall.openings.filter(({ type: kind }) => kind === 'door')
    for (const door of wall.openings) Object.assign(door, { at: w / 2, height: Math.min(door.height, height - 0.1) })
  }
  floor!.rooms[0]!.outline = floor!.rooms[0]!.outline.map(at)
  const out = floor!.walls[0]!.thickness / 2
  const rect: Rect = [-out, -out, w + out, d + out]
  const [first] = house.roofs
  const ridge = w >= d ? 'x' : 'y'
  house.roofs = [{ ...first!, ridge, ...more, type, rect, eaves: height + 0.25 }]
  house.scene.plot = [-AROUND, -AROUND, w + AROUND, d + AROUND]
  return house
}
