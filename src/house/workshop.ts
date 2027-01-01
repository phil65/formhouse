import { type Box, CATALOG, objectSize, partBoxes, partsSize } from './catalog.js'
import { isOutdoor, type Piece, thingOf } from './furniture.js'
import { crossingProblems } from './crossing.js'
import { inwardProblems } from './leaf.js'
import { liftOf } from './place.js'
import { isStairs } from './stairs.js'
import { TOPS } from './rests.js'
import type { House, HouseObject, Part } from './schema.js'
import type { HouseStore } from './store.js'

/** The id of the piece on the bench. */
export const PIECE = 'piece'

/**
 * The bench as a house without rooms, with the piece as its only thing. So it has undo, keeps itself and knows the
 * photos the person gave a chat like every house does.
 */
export function bench(piece?: Piece): House {
  return {
    version: 1,
    name: 'workshop',
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [-20, -20, 20, 20], zones: [] },
    // The patterns and photos it is drawn with.
    materials: structuredClone(piece?.patterns ?? {}),
    // Every house has a floor; this one has no rooms.
    floors: [{ id: 'bench', name: 'bench', height: 4, walls: [], rooms: [] }],
    roofs: [],
    objects: piece ? [{ ...structuredClone(thingOf(piece)), id: PIECE, position: [0, 0], rotation: 0 }] : [],
  }
}

export const onBench = (house: House): HouseObject | undefined => house.objects.find((o) => o.id === PIECE)

/** Something the workshop can change: designed pieces as they are, others as one finished part to build on. */
export function forBench(piece: Piece, label = piece.type): Piece {
  if (piece.type === 'custom') {
    // What is changed here is a copy: its file stays as it is.
    const { from: _, options: __, seed: ___, look: ____, changes: _____, ...own } = piece
    return { ...own, parts: named(piece.parts ?? []) }
  }
  const { type, name, size, surface, accent, patterns, note } = piece
  const { stands, lift: usual } = CATALOG[type] ?? {}
  // As one of its own it has no usual height on the wall any more. Of a lamp it counts from the ceiling: that stays there.
  const lift = stands === 'ceiling' ? undefined : (piece.lift ?? (stands === 'hung' ? usual : undefined))
  // What its type said of it: as one of its own it has to say so itself.
  const power = piece.power ?? CATALOG[type]?.power
  const part: Part = {
    name: label,
    shape: 'piece',
    piece: type,
    ...(size && { size }),
    ...(surface && { surface }),
    ...(accent && { accent }),
    ...(TOPS.has(type) && { rest: true }),
  }
  return {
    type: 'custom',
    ...(name && { name }),
    ...(lift !== undefined && { lift }),
    ...(power !== undefined && { power }),
    ...(isOutdoor(piece) && { outdoor: true }),
    ...(note !== undefined && { note }),
    parts: [part],
    ...(patterns && { patterns }),
  }
}

/** What a thing in the house becomes with the looks of a piece: it stays as high as it is, unless the piece says how high. */
export function rebuilt(house: House, object: HouseObject, piece: Piece): Partial<HouseObject> {
  const looks = {
    size: null,
    surface: null,
    accent: null,
    parts: null,
    recipe: null,
    from: null,
    options: null,
    seed: null,
    look: null,
    changes: null,
    power: null,
  } as unknown as Piece
  const floor = CATALOG[object.type]?.stands === 'ceiling' && house.floors.find((f) => f.id === object.floor)
  const usual = CATALOG[piece.type]?.stands === 'ceiling'
  // Its top stays at the ceiling.
  const now = floor ? floor.height - (object.lift ?? 0) - objectSize(piece)[2] : liftOf(house, object)
  const lift = usual || object.stands !== undefined || now < 0.005 ? undefined : Math.round(now * 1000) / 1000
  return { ...looks, ...(lift !== undefined && { lift }), ...piece }
}

/** Puts a piece on an empty bench, with the patterns it is drawn with; undo ends there. */
export function layOnBench(store: HouseStore, piece: Piece, label?: string): void {
  const { objects, materials } = bench(forBench(piece, label))
  store.commit({ ...store.house, objects, materials }, 'start')
  store.forget()
}

/** Not for the workshop: what is part of the house rather than furniture. */
export const forWorkshop = (type: string) => !isStairs(type) && Object.hasOwn(CATALOG, type)

/** Gives every part a name of its own. */
export function named(parts: Part[]): Part[] {
  const taken = new Set<string>()
  /** Up to where the numbers of a name are taken: a stadium has thousands of boxes. */
  const last = new Map<string, number>()
  return parts.map((part) => {
    const base = part.name?.trim() || part.shape
    let name = base
    let i = last.get(base) ?? 1
    while (taken.has(name)) name = `${base}-${++i}`
    last.set(base, i)
    taken.add(name)
    return { ...part, name }
  })
}

// ---------------------------------------------------------------- what looks wrong

const touch = (a: Box, b: Box, slack: number) =>
  [0, 1, 2].every((i) => a.min[i]! <= b.max[i]! + slack && b.min[i]! <= a.max[i]! + slack)
/** Metres: a bridge over a canal is that long, and centimetres taken for metres mostly give more. */
const LARGEST = 100
const cm = (metres: number) => `${Math.round(metres * 1000) / 10} cm`

/** What is likely wrong with a piece: parts in the air, below the floor, a size nothing has. */
export function designProblems(parts: Part[], hangs = false): string[] {
  const out: string[] = []
  const boxes = parts.flatMap((part, i) => {
    // A painted text is often put a little before what it is painted on.
    const slack = part.shape === 'text' && part.size?.[1] === 0 ? 0.015 : 0.003
    return partBoxes(part).map((box, copy) => ({ box, name: part.name ?? `part ${i + 1}`, copy, slack }))
  })
  if (!boxes.length) return out
  const lowest = Math.min(...boxes.map(({ box }) => box.min[2]))
  if (lowest < -0.005) {
    const low = boxes.filter(({ box }) => box.min[2] < -0.005).map(({ name }) => name)
    out.push(`below the floor by ${cm(-lowest)}: ${unique(low)}`)
  }
  if (!hangs && lowest > 0.01) out.push(`the whole piece floats ${cm(lowest)} above the floor`)

  // From what stands on the floor, along everything that touches.
  const reached = new Set(boxes.filter(({ box }) => box.min[2] <= lowest + 0.02))
  for (const from of reached)
    for (const to of boxes)
      if (!reached.has(to) && touch(from.box, to.box, Math.max(from.slack, to.slack))) reached.add(to)
  const loose = boxes.filter((entry) => !reached.has(entry))
  if (loose.length) out.push(`in the air, touching nothing that stands: ${looseText(loose, [...reached])}`)

  const size = partsSize(parts)
  if (Math.max(...size) > LARGEST)
    out.push(`${cm(Math.max(...size))} is very large for a piece of furniture: are these metres?`)
  if (Math.max(...size) < 0.04) out.push(`only ${cm(Math.max(...size))} large: are these metres?`)
  const middle = [0, 1].map((i) => {
    const [low, high] = [
      Math.min(...boxes.map(({ box }) => box.min[i]!)),
      Math.max(...boxes.map(({ box }) => box.max[i]!)),
    ]
    return { off: (low + high) / 2, wide: high - low }
  })
  for (const [i, { off, wide }] of middle.entries()) {
    if (Math.abs(off) > Math.max(0.05, wide * 0.12)) {
      out.push(
        `not centred: its middle is ${cm(Math.abs(off))} too far to the ${
          [
            ['left', 'right'],
            ['front', 'back'],
          ][i]![off > 0 ? 1 : 0]
        }, so its ${cm(wide)} count as ${cm(size[i]!)}: put ${'xy'[i]} = 0 in the middle of the parts`,
      )
    }
  }
  out.push(...inwardProblems(parts))
  if (parts.some(({ joint }) => joint)) {
    const house = bench({ type: 'custom', parts })
    out.push(...crossingProblems(house, onBench(house)!))
  }
  return out
}

interface Named {
  box: Box
  name: string
}
const SIDES = [['left of', 'right of'], ['in front of', 'behind'], ['below', 'above']] as const // prettier-ignore

/** Each part in the air with the nearest one that stands, how far off that is and in which direction. */
function looseText(loose: Named[], standing: Named[]): string {
  const nearest = new Map<string, { far: number; text: string }>()
  for (const { box, name } of loose)
    for (const other of standing) {
      const gaps = [0, 1, 2].map((i) => Math.max(0, box.min[i]! - other.box.max[i]!, other.box.min[i]! - box.max[i]!))
      const far = Math.hypot(...gaps)
      if (far >= (nearest.get(name)?.far ?? Infinity)) continue
      const words = gaps.flatMap((gap, i) => {
        const side = SIDES[i]![box.min[i]! > other.box.max[i]! ? 1 : 0]
        return gap > 0.0005 ? `${gap < 0.01 ? `${Math.round(gap * 10000) / 10} mm` : cm(gap)} ${side}` : []
      })
      nearest.set(name, { far, text: `${words.join(' and ')} ${other.name}` })
    }
  const all = [...nearest].map(([name, { text }]) => `${name} (${text})`)
  return all.length > MOST_LOOSE
    ? `${all.slice(0, MOST_LOOSE).join(', ')} and ${all.length - MOST_LOOSE} more`
    : all.join(', ')
}
/** With what is next to each it is a long line. */
const MOST_LOOSE = 5

function unique(names: string[]): string {
  const list = [...new Set(names)]
  return list.length > 8 ? `${list.slice(0, 7).join(', ')} and ${list.length - 7} more` : list.join(', ')
}
