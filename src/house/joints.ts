/** What opens on a thing: its doors, drawers and lids, each with a name, on a hinge or a slide. */
import { extentOfParts, objectSize } from './catalog.js'
import { frontsOf } from './fronts.js'
import type { House, HouseObject, Joint, P3, Part } from './schema.js'

/** What is wrong with a joint by itself. */
export function jointFault({ name, at, axis, turn, by }: Joint): string | undefined {
  const own = `joint "${name}"`
  if (by) {
    if (at || turn !== undefined || axis) return `${own} has by, so it slides: leave out at, axis and turn`
    return by.some((n) => n !== 0) ? undefined : `${own} doesn't move: by is how far it slides, such as [0, -0.4, 0]`
  }
  if (!at || turn === undefined)
    return `${own} needs at and turn when it is a hinge, or by when it slides: { "name": "${name}", "at": [-0.5, -0.3, 0], "turn": -100 }`
  return turn === 0 ? `${own} doesn't move: turn is how many degrees it opens, such as -100` : undefined
}

const same = (a: Joint, b: Joint) =>
  [a, b]
    .map(({ at, axis = 'z', turn, by }) => JSON.stringify([at, axis, turn, by]))
    .every((text, _, [first]) => text === first)

/** The first part whose joint is another one than that of the same name before it. */
export function oddJoint(parts: Part[]): Part | undefined {
  const known = new Map<string, Joint>()
  return parts.find(({ joint }) => {
    if (!joint) return false
    const before = known.get(joint.name)
    if (!before) known.set(joint.name, joint)
    return before && !same(before, joint)
  })
}

/** The hinges that go along when some of the parts are moved: those that nothing else hangs on. */
export function goAlong(parts: Part[], isMoved: (part: Part) => boolean): Set<string> {
  const namesOf = (some: Part[]) => some.flatMap(({ joint }) => (joint?.at ? [joint.name] : []))
  const stay = new Set(namesOf(parts.filter((part) => !isMoved(part))))
  return new Set(namesOf(parts.filter(isMoved)).filter((name) => !stay.has(name)))
}

/** How many times as large as its parts a piece is drawn, along its width, depth and height. */
export function stretchOf(object: Pick<HouseObject, 'type' | 'size' | 'parts' | 'from'>): P3 {
  if (!object.parts?.length) return [1, 1, 1]
  const { size } = extentOfParts(object.parts)
  return objectSize(object).map((side, i) => side / size[i]!) as P3
}

const times = (a: P3, b: P3): P3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]]

/** The same joint in a piece that is stretched: it moves with it, and turns as far as before, so nothing gets askew. */
export const stretchedJoint = (joint: Joint, by: P3): Joint => ({
  ...joint,
  ...(joint.at && { at: times(joint.at, by) }),
  ...(joint.by && { by: times(joint.by, by) }),
})

type Thing = Pick<HouseObject, 'type' | 'size' | 'parts' | 'from'>

/** Everything that opens on a thing, in its own frame as large as it is. Of a piece from a file its parts have to be there. */
export function jointsOf(object: Thing): Joint[] {
  if (object.type !== 'custom') {
    const { fronts, open } = frontsOf(object)
    return open ? fronts.map(({ joint }) => joint) : []
  }
  const own = new Map((object.parts ?? []).flatMap(({ joint }) => (joint ? [[joint.name, joint] as const] : [])))
  if (!own.size) return []
  const by = stretchOf(object)
  return [...own.values()].map((joint) => stretchedJoint(joint, by))
}

/** Whether that joint of a thing stands open in the house. */
export const isOpen = ({ open }: Pick<HouseObject, 'open'>, name: string): boolean =>
  open === true || (Array.isArray(open) && open.includes(name))

/** What `open` of a thing says that nothing comes of. */
export function openFault(object: HouseObject): string | undefined {
  const { id, open, from, parts } = object
  // What a file holds is only known once it is read.
  if (!open || (from !== undefined && !parts)) return undefined
  const names = jointsOf(object).map(({ name }) => name)
  if (!names.length) return `${id}: open has no effect, nothing on it opens: a part needs a joint for that`
  const odd = Array.isArray(open) ? open.filter((name) => !names.includes(name)) : []
  const list = (some: string[]) => some.map((name) => JSON.stringify(name)).join(', ')
  return odd.length ? `${id}: open names ${list(odd)}, but what opens on it is ${list(names)}` : undefined
}

/** What "wardrobe/left door" means: the thing with that id and what opens on it by that name, where the house has both. */
export function jointAt(house: House, ref: string): { object: HouseObject; name: string } | undefined {
  // No id has a slash, but a name may.
  const cut = ref.indexOf('/')
  if (cut < 0) return undefined
  const [id, name] = [ref.slice(0, cut), ref.slice(cut + 1)]
  const object = house.objects.find((one) => one.id === id)
  return object && jointsOf(object).some((one) => one.name === name) ? { object, name } : undefined
}
