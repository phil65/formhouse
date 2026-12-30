/** The words and the surfaces of a program: what its parts and colors are called, and how a part is written. */
import type { Front, Item } from './fronts'
import { furnitureOf } from './furniture'
import type { Names } from './names'
import { isAlike, middleOf } from './rows'
import type { Room } from './stretch'
import { type Code, isNear, type Sum, sum, textOf } from './sums'

/** Says which one it is where there are several: the upper, the front, the left. */
export function namer(items: readonly Item[]): (item: Item, isRow?: boolean) => string {
  const taken = new Set<string>()
  return (item, isRow = false) => {
    const like = items.filter((one) => one.what === item.what && !isAlike(one, item))
    const [x, y, z] = middleOf(item)
    const side = (at: number, k: number, words: [string, string]) =>
      like.length && like.every((one) => middleOf(one)[k]! > at + 0.03)
        ? words[0]
        : like.length && like.every((one) => middleOf(one)[k]! < at - 0.03)
          ? words[1]
          : undefined
    const tries = [
      like.length ? undefined : '',
      side(z, 2, ['lower', 'upper']),
      side(y, 1, ['front', 'back']),
      side(x, 0, ['left', 'right']),
    ].filter((word) => word !== undefined)
    let name = tries
      .map((word) => (word ? `${word} ${item.what}` : item.what))
      .find((one) => !taken.has(one) && one !== 'back back')
    for (let i = 1; !name; i++) if (!taken.has(`${item.what} ${i}`)) name = `${item.what} ${i}`
    taken.add(name)
    if (isRow) for (let i = 1; i < 20; i++) taken.add(`${name} ${i}`)
    return name
  }
}

export interface Paint {
  option?: string
  color: string
  word: string
  text: string
}
const OPTION: Record<string, string> = {
  wood: 'wood',
  painted: 'paint',
  metal: 'metal',
  fabric: 'fabric',
  leather: 'fabric',
  marble: 'stone',
  wicker: 'wicker',
}

/** What it is painted with, the largest first; each color is an option, those of small things are not. */
export function paintsOf(items: readonly Item[]): Map<string, Paint> {
  const sizes = new Map<string, number>()
  for (const { surface, low, high } of items) {
    const [w, d, h] = high.map((v, k) => v - low[k]!) as [number, number, number]
    sizes.set(surface, (sizes.get(surface) ?? 0) + w * d + d * h + h * w)
  }
  const paints = new Map<string, Paint>()
  const taken = new Set<string>()
  for (const [surface] of [...sizes].toSorted(([, a], [, b]) => b - a)) {
    const [stuff, color] = surface.split(':') as [string, string]
    const plain = stuff === 'painted'
    if (stuff === 'glass' || stuff === 'mirror') {
      paints.set(surface, { color, word: `'${stuff}'`, text: '' })
      continue
    }
    const option = [OPTION[stuff]!, 'accent', 'trim'].find((name) => !taken.has(name))
    if (!option) {
      paints.set(surface, { color, word: plain ? `'${color}'` : `'${stuff}:${color}'`, text: '' })
      continue
    }
    taken.add(option)
    paints.set(surface, {
      option,
      color,
      word: option,
      text: plain ? `set.${option}` : `\`${stuff}:\${set.${option}}\``,
    })
  }
  return paints
}

export function tagsOf({ look, kinds }: Names): string[] {
  const stuffs = new Set(kinds.map(({ stuff }) => stuff))
  const mood = {
    modern: ['contemporary'],
    classic: ['elegant'],
    rustic: ['rustic'],
    midcentury: ['midcentury'],
    industrial: ['industrial'],
  }[look]
  return [
    ...mood,
    ...(['wood', 'metal', 'glass'] as const).filter((one) => stuffs.has(one)),
    ...(stuffs.has('fabric') ? ['cloth'] : []),
  ]
}

const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
export function aboutOf(
  { furniture, look }: Names,
  fronts: readonly Front[],
  options: object & Record<string, unknown>,
): string {
  const counts = (['door', 'drawer', 'flap'] as const).flatMap((moves) => {
    const count = fronts.filter((front) => front.moves === moves).length
    return count ? [`${options[`${moves}s`] ? '' : `${COUNTS[count] ?? count} `}${moves}${count > 1 ? 's' : ''}`] : []
  })
  const style = {
    modern: 'plain',
    classic: 'classic',
    rustic: 'rustic',
    midcentury: 'midcentury',
    industrial: 'industrial',
  }[look]
  const noun = furnitureOf(furniture).title.toLowerCase()
  const article = /^[aeiou]/.test(style) ? 'An' : 'A'
  return `${article} ${style} ${noun}${counts.length ? ` with ${counts.join(' and ')}` : options.boards ? ', with as many boards as one likes' : ''}`
}

export const restOf = ({ what, part, low, high }: Item, whole: Room): Record<string, Code> =>
  ['top', 'shelf', 'seat', 'mattress'].includes(what) &&
  !part.rotate &&
  (high[0] - low[0]) * (high[1] - low[1]) > 0.2 * (whole.high[0] - whole.low[0]) * (whole.high[1] - whole.low[1])
    ? { rest: 'true' }
    : {}

const FIRST = ['shape', 'size', 'path', 'lines', 'outline', 'holes', 'sections', 'profile', 'thick', 'at', 'rotate']
export function partText(name: string, fields: Record<string, Code>): string {
  const place = (key: string) => (FIRST.includes(key) ? FIRST.indexOf(key) : FIRST.length)
  const inside = Object.entries(fields)
    .filter(
      ([key, value]) =>
        key !== 'at' ||
        !(
          Array.isArray(value) &&
          value.every((one) => isNear(typeof one === 'number' ? sum(one) : (one as Sum), sum(0)))
        ),
    )
    .toSorted(([a], [b]) => place(a) - place(b))
    .map(([key, value]) => (key === textOf(value) ? key : `${key}: ${textOf(value)}`))
    .join(', ')
  const line = `part(${name}, { ${inside} })`
  return line.length < 140 ? line : `part(${name}, {\n        ${inside},\n      })`
}

export const TRAY = `
type P3 = [number, number, number]

/** The box behind the front of a drawer, open at the top. */
const tray = (of: string, [x, y, z]: P3, [w, d, h]: P3, surface: string, joint: Joint) => {
  const board = (name: string, size: P3, at: P3) => part(\`\${of} \${name}\`, { shape: 'box', size, at, surface, joint })
  return [
    board('bottom', [w, d, 0.01], [x, y, z]),
    board('back', [w, 0.012, h], [x, y + d / 2 - 0.006, z]),
    board('left', [0.012, d, h], [x - w / 2 + 0.006, y, z]),
    board('right', [0.012, d, h], [x + w / 2 - 0.006, y, z]),
  ]
}
`
