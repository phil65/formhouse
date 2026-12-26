/** What a person does to a thing with the mouse: move, turn, remove. As ops, so each is one undo step. */
import { CATALOG } from './catalog.js'
import type { Op } from './edit.js'
import { liftOf, restsOn, slide } from './place.js'
import type { House, HouseObject, P2 } from './schema.js'
import type { Spot } from './snap.js'

/** Moves an object, with everything that stands on it (at any level). `lift`: it is put on something, or taken down. */
export function moveOps(house: House, object: HouseObject, to: Spot): Op[] {
  const [x, y] = object.position
  const turn = ((to.rotation - object.rotation) * Math.PI) / 180
  const base = restsOn(house, object)
  const usual = CATALOG[object.type]?.lift ?? 0
  const falls =
    to.lift === null || (to.lift === undefined && base && !restsOn(house, { ...object, position: to.position }))
  const drop = (falls ? usual : (to.lift ?? liftOf(object))) - liftOf(object)
  const carried: Op[] = []
  const seen = new Set([object.id])
  const queue = [object]
  while (queue.length) {
    const current = queue.shift()!
    for (const o of house.objects) {
      if (seen.has(o.id) || restsOn(house, o) !== current) continue
      seen.add(o.id)
      queue.push(o)
      const [dx, dy] = [o.position[0] - x, o.position[1] - y]
      const position: P2 = [
        to.position[0] + dx * Math.cos(turn) - dy * Math.sin(turn),
        to.position[1] + dx * Math.sin(turn) + dy * Math.cos(turn),
      ]
      const moved: Record<string, unknown> = { position, rotation: o.rotation + to.rotation - object.rotation }
      if (drop) {
        const nextLift = Math.round((liftOf(o) + drop) * 100) / 100 + 0
        moved.lift = nextLift > 0 ? nextLift : null
      }
      carried.push({ op: 'set', id: o.id, item: moved })
    }
  }
  const item = { position: to.position, rotation: to.rotation }
  // Pushed off its table it doesn't stay in the air.
  const lift = falls ? { lift: null } : drop ? { lift: to.lift } : {}
  return [{ op: 'set', id: object.id, item: { ...item, ...lift } }, ...carried]
}

export const canTurn = (object: HouseObject) => !['hung', 'ceiling'].includes(CATALOG[object.type]?.stands ?? 'free')

/** Where an object is when it is turned to these degrees; beside a wall it makes room for its corners. */
export function turnedTo(
  house: House,
  object: HouseObject,
  degrees: number,
): Pick<HouseObject, 'position' | 'rotation'> {
  const rotation = ((Math.round(degrees) % 360) + 360) % 360
  const spot = restsOn(house, object) ? undefined : slide(house, { ...object, rotation }, object.position)
  return { position: spot?.position ?? object.position, rotation }
}

/** Free, but the usual angles hold on a little. */
export function settledAngle(degrees: number): number {
  const usual = Math.round(degrees / 45) * 45
  return Math.abs(degrees - usual) < 5 ? usual : degrees
}

/** Turns an object by 45 degrees. */
export function turnOps(house: House, object: HouseObject): Op[] {
  return moveOps(house, object, turnedTo(house, object, object.rotation + 45))
}

/** What stood on it comes down (handled by `applyOps`). */
export function removeOps(_house: House, object: HouseObject): Op[] {
  return [{ op: 'remove', id: object.id }]
}
