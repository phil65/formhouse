import type {
  Circuit,
  Floor,
  House,
  HouseObject,
  Line,
  Opening,
  Roof,
  RoofItem,
  Room,
  Scene,
  Underlay,
  Wall,
  Zone,
} from './schema.js'

/** Anything in the house file that has an id, with what it belongs to. */
export type Found =
  | { kind: 'house'; id: 'house'; item: House }
  | { kind: 'scene'; id: 'scene'; item: Scene }
  | { kind: 'zone'; id: string; item: Zone }
  | { kind: 'floor'; id: string; item: Floor }
  | { kind: 'wall'; id: string; item: Wall; floor: Floor }
  | { kind: 'opening'; id: string; item: Opening; wall: Wall; floor: Floor }
  | { kind: 'room'; id: string; item: Room; floor: Floor }
  | { kind: 'roof'; id: string; item: Roof }
  | { kind: 'roofItem'; id: string; item: RoofItem; roof: Roof }
  | { kind: 'object'; id: string; item: HouseObject }
  | { kind: 'line'; id: string; item: Line }
  | { kind: 'circuit'; id: string; item: Circuit }
  | { kind: 'underlay'; id: string; item: Underlay }

export type Kind = Found['kind']

/** Everything addressable, in the order of the file. */
export function entries(house: House): Found[] {
  return [
    { kind: 'house', id: 'house', item: house },
    { kind: 'scene', id: 'scene', item: house.scene },
    ...house.scene.zones.map((item) => ({ kind: 'zone', id: item.id, item }) as const),
    ...house.floors.flatMap((floor): Found[] => [
      { kind: 'floor', id: floor.id, item: floor },
      ...floor.walls.flatMap((wall): Found[] => [
        { kind: 'wall', id: wall.id, item: wall, floor },
        ...wall.openings.map((item) => ({ kind: 'opening', id: item.id, item, wall, floor }) as const),
      ]),
      ...floor.rooms.map((item) => ({ kind: 'room', id: item.id, item, floor }) as const),
    ]),
    ...house.roofs.flatMap((roof): Found[] => [
      { kind: 'roof', id: roof.id, item: roof },
      ...roof.items.map((item) => ({ kind: 'roofItem', id: item.id, item, roof }) as const),
    ]),
    ...house.objects.map((item) => ({ kind: 'object', id: item.id, item }) as const),
    ...(house.lines ?? []).map((item) => ({ kind: 'line', id: item.id, item }) as const),
    ...(house.circuits ?? []).map((item) => ({ kind: 'circuit', id: item.id, item }) as const),
    ...(house.underlays ?? []).map((item) => ({ kind: 'underlay', id: item.id, item }) as const),
  ]
}

const nameOf = (found: Found) => ('name' in found.item ? found.item.name : undefined)

/** Looks up an id; a name works too when only one thing has it. `kinds` narrows the search. */
export function find<K extends Kind = Kind>(
  house: House,
  ref: string,
  ...kinds: K[]
): Extract<Found, { kind: K }> | undefined {
  const all = entries(house).filter((e) => !kinds.length || (kinds as Kind[]).includes(e.kind))
  const wanted = ref.trim().toLowerCase()
  let hit = all.find((e) => e.id === ref) ?? all.find((e) => e.id.toLowerCase() === wanted)
  if (!hit) {
    let named = all.filter((e) => nameOf(e)?.toLowerCase() === wanted)
    // "Kitchen" is the room, also when a fuse is called like it.
    if (named.length > 1) named = named.filter((e) => e.kind !== 'circuit')
    if (named.length === 1) hit = named[0]
  }
  return hit as Extract<Found, { kind: K }> | undefined
}

/** The id of the floor a thing is on or belongs to; undefined: outside, or there is no such thing. */
export function floorOf(house: House, id: string): string | undefined {
  const found = find(house, id)
  if (!found) return undefined
  if ('floor' in found) return found.floor.id
  if (found.kind === 'floor') return found.id
  return 'floor' in found.item ? found.item.floor : undefined
}

/** `No room "livng"; did you mean "living"?`, or the list of ids when nothing is close. */
export function unknownId(house: House, ref: unknown, ...kinds: Kind[]): string {
  const all = entries(house).filter((e) => !kinds.length || kinds.includes(e.kind))
  const what = kinds.length ? kinds.map((k) => (k === 'roofItem' ? 'roof item' : k)).join(' or ') : 'thing'
  const near = closest(
    String(ref),
    all.flatMap((e) => [e.id, nameOf(e) ?? '']),
  ).map((hit) => all.find((e) => e.id === hit || nameOf(e) === hit)!.id)
  const ids = near.length ? [...new Set(near)] : all.map((e) => e.id).slice(0, 12)
  const list = ids.map((id) => `"${id}"`).join(', ')
  return `No ${what} "${String(ref)}"; ${near.length ? `did you mean ${list}?` : `there is ${list || 'none'}`}`
}

/** The most similar of `candidates`: parts of the word first, then few typing errors. */
export function closest(word: string, candidates: Iterable<string>, max = 3): string[] {
  const a = word.toLowerCase()
  if (!a) return []
  return [...new Set(candidates)]
    .filter(Boolean)
    .map((text) => {
      const b = text.toLowerCase()
      const inside = Math.min(a.length, b.length) >= 3 && (a.includes(b) || b.includes(a))
      return { text, score: inside ? 0.2 : distance(a, b) / Math.max(a.length, b.length) }
    })
    .filter(({ score }) => score <= 0.45)
    .sort((x, y) => x.score - y.score)
    .slice(0, max)
    .map(({ text }) => text)
}

/** Levenshtein distance. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)))
    }
    row = next
  }
  return row[b.length]!
}
