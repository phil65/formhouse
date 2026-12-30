/** Writes a function for each kind of door and drawer, and calls it where they are: in a loop where they stand in rows. */
import { type Front, type Item, roomOf } from './fronts'
import { isAlike, middleOf } from './rows'
import { type Ends, placed, type Room, type Stretch } from './stretch'
import { type Code, isNear, isSum, minus, plus, type Sum, sum, textOf, times } from './sums'

export interface Call {
  /** What a front has of its own, in the words of the piece. */
  x: Sum
  z: Sum
  wide: Sum
  high: Sum
  side: 1 | -1
}
type Name = Exclude<keyof Call, 'side'>
const OWN: readonly Name[] = ['x', 'z', 'wide', 'high']

export interface Leaf {
  name: string
  fronts: Front[]
  calls: Call[]
  /** What the function is told; the rest is the same for all. */
  told: (Name | 'side')[]
  text: string
  /** The number of one, as the program writes it: those of a second kind begin with 2. */
  idOf(id: string): string
}
export interface Writer {
  stretch: Stretch
  /** How a surface is written. */
  paint(surface: string): string
  part(name: string, fields: Record<string, Code>): string
}

/** Where things of one front are, seen from its middle and its lower edge. */
function within(item: Room, front: Front, isTold: boolean, along: [Sum, Sum], whole: Room = item): Ends {
  // The feet of a handle go where the handle goes.
  if (whole !== item) {
    const outer = within(whole, front, isTold, along)
    const by = (k: 0 | 2, end: 'low' | 'high') => plus(outer[k][0], sum(item[end][k] - whole.low[k]))
    if (!isTold || front.side === 1) {
      const [left, right] = [by(0, 'low'), by(0, 'high')]
      return [[left, right], along, [by(2, 'low'), by(2, 'high')]]
    }
    const mirrored = (end: 'low' | 'high') => plus(outer[0][0], sum(whole.high[0] - item[end][0]))
    return [[mirrored('high'), mirrored('low')], along, [by(2, 'low'), by(2, 'high')]]
  }
  const [wide, high] = [front.high[0] - front.low[0], front.high[2] - front.low[2]]
  const [side, sided] = isTold ? ['side', 'side * wide'] : ['', 'wide']
  const x = (own: number, much: number): Sum => {
    const fixed = isTold ? { [side]: own } : {}
    const moving = much ? { [isTold ? sided : 'wide']: much } : {}
    return sum(isTold ? 0 : own, { x: 1, ...(own && fixed), ...moving })
  }
  const middle = middleOf(front)[0]
  // Seen as if its handle were on the right.
  const [from, to] = [(item.low[0] - middle) * front.side, (item.high[0] - middle) * front.side].toSorted((a, b) => a - b) as [number, number] // prettier-ignore
  let across: [Sum, Sum]
  if (to - from > 0.6 * wide)
    across = [plus(sum(from + wide / 2), sum(0, { x: 1, wide: -0.5 })), plus(sum(to - wide / 2), sum(0, { x: 1, wide: 0.5 }))] // prettier-ignore
  else {
    const off = (from + to) / 2
    const much = Math.abs(off) < 0.006 ? 0 : Math.abs(off) > 0.25 * wide ? 0.5 * Math.sign(off) : off / wide
    const at = Math.abs(off) < 0.006 ? x(0, 0) : x(off - much * wide, much)
    across = [plus(at, sum((from - to) / 2)), plus(at, sum((to - from) / 2))]
  }
  const [low, top] = [item.low[2] - front.low[2], item.high[2] - front.low[2]]
  const z = (own: number, much: number) => sum(own, { z: 1, ...(much && { high: much }) })
  let up: [Sum, Sum]
  if (top - low > 0.6 * high) up = [z(low, 0), z(top - high, 1)]
  else {
    const share = (low + top) / 2 / high
    const much = Math.abs(share - 0.5) < 0.06 ? 0.5 : share > 0.72 ? 1 : share < 0.28 ? 0 : share
    const at = (low + top) / 2 - much * high
    const own = much === 0.5 && Math.abs(at) < 0.004 ? 0 : at
    up = [z(own - (top - low) / 2, much), z(own + (top - low) / 2, much)]
  }
  return [across, along, up]
}

/** A handle with all of its parts, for one of them. */
function gripOf(item: Item, { items, high, low }: Front): Room {
  const near = (a: Room, b: Room) =>
    [0, 1, 2].every((k) => a.low[k]! < b.high[k]! + 0.004 && a.high[k]! > b.low[k]! - 0.004)
  if (item.what !== 'handle') return item
  const grips = items.filter(({ what }) => what === 'handle')
  const own = new Set([item])
  for (const one of own) for (const other of grips) if (near(one, other)) own.add(other)
  if (own.size === 1) return item
  const whole = roomOf([...own])
  // One as long as the door is no handle to be moved.
  return whole.high[0] - whole.low[0] > 0.6 * (high[0] - low[0]) ||
    whole.high[2] - whole.low[2] > 0.6 * (high[2] - low[2])
    ? item
    : whole
}

function isSame(a: Code, b: Code): boolean {
  if (typeof a === 'string' || typeof b === 'string' || typeof a === 'number' || typeof b === 'number') return a === b
  if (isSum(a) || isSum(b)) return isSum(a) && isSum(b) && isNear(a, b, 0.004)
  return a.length === b.length && a.every((one, i) => isSame(one, b[i]!))
}

const order = (a: Item, b: Item) =>
  a.what.localeCompare(b.what) || a.surface.localeCompare(b.surface) || a.low[2] - b.low[2]

export function leavesOf(fronts: readonly Front[], { stretch, paint, part }: Writer): Leaf[] {
  const whole = fronts.map((front) => ({ front, call: callOf(front, stretch) }))
  const groups: { front: Front; call: Call }[][] = []
  for (const one of whole) {
    const same = groups.find(([first]) => isLike(first!.front, one.front, stretch))
    if (same) same.push(one)
    else groups.push([one])
  }
  const taken = new Map<string, number>()
  return groups.map((group) => {
    const [first] = group
    const { moves } = first!.front
    const count = (taken.get(moves) ?? 0) + 1
    taken.set(moves, count)
    const name = count > 1 ? `${moves}${count}` : moves
    const isSided = group.some(({ front }) => front.side !== first!.front.side)
    const told: (Name | 'side')[] = OWN.filter((key) =>
      group.some(({ call }) => !isNear(call[key], first!.call[key], 0.002)),
    )
    // Those above each other may become more, and lower then.
    if (told.includes('z') && !told.includes('high')) told.push('high')
    if (isSided) told.push('side')
    const model = group.find(({ front }) => front.side === 1) ?? first!
    // Where they all have it on the left, that is what is written.
    const seen = isSided ? model.front : { ...model.front, side: 1 as const }
    const own = OWN.filter((key) => !told.includes(key)).map(
      (key) => `    const ${key} = ${textOf(first!.call[key])}\n`,
    )
    const body = bodyOf(seen, first!.front.side, isSided, moves, fronts, { stretch, paint, part })
    const used = own.filter((line) => new RegExp(`\\b${/const (\w+)/.exec(line)![1]}\\b`).test(body))
    const idOf = (id: string) => {
      const all = count > 1 ? `${count}.${id}` : id
      const alone = /^\$\{([^{}]+)\}$/.exec(all)?.[1]
      return alone ?? (/^\d+$/.test(all) ? all : all.includes('$') ? `\`${all}\`` : `'${all}'`)
    }
    const heard = ['id: number | string', ...told.map((key) => `${key}: number`)].join(', ')
    return {
      name,
      fronts: group.map(({ front }) => front),
      calls: group.map(({ call }) => call),
      told,
      idOf,
      text: `  const ${name} = (${heard}) => {\n${used.join('')}${body}  }\n`,
    }
  })
}

function callOf(front: Front, stretch: Stretch): Call {
  const thing = { ...front, what: front.moves, part: { shape: 'box' as const } }
  const [[left, right], , [low, top]] = stretch.ends(thing)
  return { x: times(plus(left, right), 0.5), wide: minus(right, left), z: low, high: minus(top, low), side: front.side }
}

function isLike(one: Front, other: Front, stretch: Stretch): boolean {
  if (one.moves !== other.moves || one.items.length !== other.items.length || !one.tray !== !other.tray) return false
  const [mine, yours] = [one, other].map((front) => front.items.toSorted(order))
  if (Math.abs(one.low[1] - other.low[1]) > 0.004) return false
  return mine!.every((item, i) => {
    const twin = yours![i]!
    if (item.surface !== twin.surface || item.part.shape !== twin.part.shape) return false
    if ((item.part.cut?.length ?? 0) !== (twin.part.cut?.length ?? 0)) return false
    const along = stretch.ends(item)[1]
    const [a, b] = [
      within(item, one, true, along, gripOf(item, one)),
      within(twin, other, true, stretch.ends(twin)[1], gripOf(twin, other)),
    ]
    if (item.part.cut?.length && placed(item, a)?.cut !== placed(twin, b)?.cut) return false
    return isAlike(item, twin, 1) && isSame(a as Code, b as Code)
  })
}

function bodyOf(
  front: Front,
  side: number,
  isSided: boolean,
  name: string,
  allFronts: readonly Front[],
  writer: Writer,
): string {
  const { stretch, paint, part } = writer
  const [face, back] = stretch.ends({ ...front, what: front.moves, part: { shape: 'box' } })[1]
  // Where two fronts touch in one plane there is no line between them, unless they have a small bevel. A gap is a line.
  const flushSeam = allFronts.some(
    (other) =>
      other !== front &&
      Math.abs(other.low[1] - front.low[1]) < 0.004 &&
      ((Math.min(Math.abs(other.low[2] - front.high[2]), Math.abs(front.low[2] - other.high[2])) < 0.001 &&
        other.low[0] < front.high[0] - 0.01 &&
        other.high[0] > front.low[0] + 0.01) ||
        (Math.min(Math.abs(other.low[0] - front.high[0]), Math.abs(front.low[0] - other.high[0])) < 0.001 &&
          other.low[2] < front.high[2] - 0.01 &&
          other.high[2] > front.low[2] + 0.01)),
  )
  const used = new Map<string, number>()
  const lines = front.items
    .toSorted((a, b) => Number(b.what === front.moves) - Number(a.what === front.moves) || order(a, b))
    .flatMap((item) => {
      const ends = within(item, front, isSided, stretch.ends(item)[1], gripOf(item, front))
      const fields = placed(item, ends)
      if (!fields) return []
      if (flushSeam && item.what === front.moves && item.part.shape === 'box' && !fields.round && !fields.bevel) {
        const minSide = Math.min(...(item.part.size ?? [0.016]))
        fields.bevel = Math.round(Math.min(0.004, 0.25 * minSide) * 1000) / 1000
      }
      const word = item.what === front.moves ? name : `${name} ${item.what}`
      const count = (used.get(word) ?? 0) + 1
      used.set(word, count)
      const called = `\`${word}${count > 1 ? ` ${count}` : ''} \${id}\``
      return [`      ${part(called, { ...fields, surface: paint(item.surface), joint: 'joint' })},\n`]
    })
  if (front.tray) {
    const { low, high } = front.tray
    const along = stretch.ends({ low, high, what: 'tray', part: { shape: 'box' } })[1]
    const inner = within(front.tray, front, isSided, [back, along[1]])
    const [[left, right], [from, to], [base, rim]] = inner
    const size = [minus(right, left), minus(to, from), minus(rim, base)]
    const wood = paint(front.items.toSorted((a, b) => area(b) - area(a))[0]!.surface)
    lines.push(
      `      ...tray(\`${name} \${id}\`, ${textOf([times(plus(left, right), 0.5), times(plus(from, to), 0.5), base])}, ${textOf(size)}, ${wood}, joint),\n`,
    )
  }
  return `    const joint: Joint = ${jointOf(front, side, isSided, name, face)}\n    return [\n${lines.join('')}    ]\n`
}
const area = ({ low, high }: Item) => (high[0] - low[0]) * (high[2] - low[2])

function jointOf(front: Front, side: number, isSided: boolean, name: string, face: Sum): string {
  const called = `name: \`${name} \${id}\``
  if (front.moves === 'drawer') {
    const far = front.tray ? 0.7 * (front.tray.high[1] - front.tray.low[1]) : 0.2
    return `{ ${called}, by: [0, ${textOf(-Math.round(far * 100) / 100)}, 0] }`
  }
  const y = textOf(plus(face, sum(-0.002)))
  if (front.moves === 'door') {
    // One beside another front has less room.
    const wide = front.isTight ? 88 : 100
    const hinge = isSided ? 'x - side * wide / 2' : side > 0 ? 'x - wide / 2' : 'x + wide / 2'
    return `{ ${called}, at: [${hinge}, ${y}, 0], turn: ${isSided ? `${-wide} * side` : side > 0 ? -wide : wide} }`
  }
  const grip = front.items.find(({ what }) => what === 'handle')
  const isLow = grip && middleOf(grip)[2] < middleOf(front)[2]
  const deep = front.high[1] - front.low[1] > 0.06
  return `{ ${called}, at: [0, ${y}, ${isLow ? 'z + high' : 'z'}], axis: 'x', turn: ${isLow ? -80 : deep ? 12 : 80} }`
}
