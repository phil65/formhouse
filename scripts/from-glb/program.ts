/** Writes the program of a piece (`*.prop.ts`) from what its parts are: loops where they repeat, options where they work. */
import { type Front, type Item, itemsOf, movesIn } from './fronts'
import { type Furniture, furnitureOf } from './furniture'
import { type Leaf, leavesOf } from './leaves'
import { boundsOf, type Shape, type V3 } from './mesh'
import type { Names } from './names'
import { mirrorsOf, middleOf, rowOf } from './rows'
import { inRows, isBetween, isBoard } from './stacks'
import { isRound, NAMES, placed, type Room, type Stretch, stretchOf } from './stretch'
import { type Code, minus, mm, plus, type Sum, sum, textOf, times, worth } from './sums'
import { aboutOf, namer, type Paint, paintsOf, partText, restOf, tagsOf, TRAY } from './words'

export interface Written {
  text: string
  /** The options that are no colors, with both their ends. */
  options: Record<string, [least: number, most: number]>
  /** What was left out, and why: for whoever goes on with it. */
  notes: string[]
}
export interface WriteOptions {
  /** Whose shape it is, for a line at its top. */
  credit?: string
  /** Options that turned out not to work. */
  without?: ReadonlySet<string>
}

export function programOf(names: Names, shapes: readonly Shape[], options: WriteOptions = {}): Written {
  const program = new Program(names, shapes, options)
  program.sizes()
  program.leaves()
  program.boards()
  program.others()
  return program.written()
}

const TABLES = ['table', 'desk', 'coffeetable', 'sidetable', 'console', 'floorlamp', 'tablelamp']

/** Its lines, as they come: options at the top, what is reckoned once, and the parts. */
class Program {
  readonly #names: Names
  readonly #whole: Room
  readonly #write: WriteOptions
  readonly #fronts: Front[]
  readonly #rest: Item[]
  /** What stands still and has no line yet. */
  readonly #still: Set<Item>
  readonly #grows: Furniture['grows']
  readonly #stretch: Stretch
  readonly #paints: Map<string, Paint>
  readonly #leaves: Leaf[]
  readonly #named: ReturnType<typeof namer>
  readonly #options: Written['options'] = {}
  readonly #notes = new Set<string>()
  readonly #heads: string[] = []
  readonly #consts: string[] = []
  readonly #parts: string[] = []

  constructor(names: Names, shapes: readonly Shape[], write: WriteOptions) {
    const [low, high] = boundsOf(shapes)
    this.#names = names
    this.#whole = { low, high }
    this.#write = write
    const { fronts, rest } = movesIn(itemsOf(names.kinds), this.#whole)
    this.#fronts = fronts
    this.#rest = rest
    this.#still = new Set(rest)
    this.#grows = this.#growing()
    this.#stretch = stretchOf(rest, this.#whole, this.#grows, TABLES.includes(names.furniture))
    this.#paints = paintsOf([...rest, ...fronts.flatMap(({ items }) => items)])
    this.#leaves = leavesOf(fronts, { stretch: this.#stretch, paint: this.#paint, part: partText })
    this.#named = namer(rest)
  }

  readonly #paint = (surface: string) => this.#paints.get(surface)!.word

  /** The sizes that all of its parts can follow. */
  #growing(): Furniture['grows'] {
    const grows = { ...furnitureOf(this.#names.furniture).grows }
    for (const name of NAMES) {
      if (!grows[name]) continue
      const alone = stretchOf(this.#rest, this.#whole, { [name]: grows[name] }, TABLES.includes(this.#names.furniture))
      const stiff = this.#rest.find((item) => !placed(item, alone.ends(item)))
      if (stiff)
        this.#notes.add(`no option for its ${name}: "${stiff.what}" is a ${stiff.part.shape} that can't follow`)
      if (stiff || this.#write.without?.has(name)) delete grows[name]
    }
    if (isRound(this.#rest, this.#whole)) delete grows.depth
    return grows
  }

  sizes(): void {
    for (const [k, name] of NAMES.entries()) {
      const range = this.#grows[name]
      if (!range) continue
      const size = this.#sizeOf(k)
      const [least, most] = range.map((share) => Math.round(size * share * 20) / 20) as [number, number]
      this.#option(name, 'number', Math.min(least, size), Math.max(most, size), size)
    }
  }
  #sizeOf = (k: number) => this.#whole.high[k]! - this.#whole.low[k]!

  #option(name: string, type: 'number' | 'integer', least: number, most: number, now: number, about = ''): void {
    this.#options[name] = [least, most]
    const more = about && `, description: '${about}'`
    this.#heads.push(`  ${name}: { type: '${type}', minimum: ${mm(least)}, maximum: ${mm(most)}, default: ${mm(now)}${more} },`) // prettier-ignore
  }
  #isWanted = (name: string) => !this.#options[name] && !this.#write.without?.has(name)

  /** The fields of something that stands still. */
  #fields(item: Item, more: Record<string, Code> = {}): Record<string, Code> {
    const { at, ...own } = placed(item, this.#stretch.ends(item), this.#stretch.names[1] !== 'width')!
    const rest = { ...restOf(item, this.#whole), ...(item.cuts && { cut: this.#cuts(item.cuts) }) }
    return { ...own, ...(at && { at }), ...more, surface: this.#paint(item.surface), ...rest }
  }
  #cuts(cuts: readonly Room[]): string {
    const all = cuts.map((room) => {
      const ends = this.#stretch.ends({ ...room, what: 'room', part: { shape: 'box', at: [0, 0, 0] as V3 } })
      const at = [times(plus(...ends[0]), 0.5), times(plus(...ends[1]), 0.5), ends[2][0]]
      return `{ shape: 'box', size: ${textOf(ends.map(([a, b]) => minus(b, a)))}, at: ${textOf(at)} }`
    })
    return `[${all.join(', ')}]`
  }

  /** `each` for as many as `count` says, one above the other. */
  #loop(count: string, each: string): void {
    this.#parts.push(`      Array.from({ length: ${count} }, (_, i) =>\n        ${each.replaceAll('\n', '\n  ')}),`)
  }

  /** Drawers and doors: a call for each, or a loop. */
  leaves(): void {
    for (const leaf of this.#leaves) {
      const rows = inRows(leaf, [...this.#still])
      if (rows) this.#stack(leaf, rows)
      else
        for (const [i, call] of leaf.calls.entries()) {
          const said = leaf.told.map((key) => textOf(call[key]))
          this.#parts.push(`      ${leaf.name}(${[leaf.idOf(String(i + 1)), ...said].join(', ')}),`)
        }
    }
  }

  #stack(
    leaf: Leaf,
    { columns, count, gap, total, from, others, startOf, inTheWay }: NonNullable<ReturnType<typeof inRows>>,
  ): void {
    const plural = `${leaf.name.replace(/\d+$/, '')}s`
    // More of them below one that is another kind would look odd.
    const isMixed = this.#leaves.some((other) => other !== leaf && other.fronts.some((one) => leaf.fronts.some((front) => isAbove(one, front)))) // prettier-ignore
    const isOpen = !inTheWay && !isMixed && this.#isWanted(plural)
    if (inTheWay) this.#notes.add(`no option for the number of ${plural}: "${inTheWay}" is between them`)
    if (isOpen) {
      const high = worth(total, Object.fromEntries(NAMES.map((name, k) => [name, this.#sizeOf(k)])))
      const [least, most] = [Math.max(1, Math.ceil(high / 0.42)), Math.min(count + 3, Math.floor(high / 0.11))]
      this.#option(plural, 'integer', Math.min(least, count), Math.max(most, count), count, columns.length > 1 ? 'Above each other' : '') // prettier-ignore
    }
    const many = isOpen ? plural : String(count)
    const step = `${leaf.name}Step`
    this.#consts.push(`  const ${step} = ${shared(total)} / ${many}\n`)
    const rise = (start = 0) => sum(0, { [`i * ${step}`]: 1, ...(start && { [step]: start }) })
    for (const [column, [first]] of columns.entries()) {
      const own = { ...first!, z: plus(from, rise()), high: sum(-gap, { [step]: 1 }) }
      const id = leaf.idOf(columns.length > 1 ? `${column + 1}.\${i + 1}` : '${i + 1}')
      this.#loop(many, `${leaf.name}(${[id, ...leaf.told.map((key) => textOf(own[key]))].join(', ')})`)
    }
    for (const { item, more, line } of others) {
      for (const one of line) this.#still.delete(one)
      const start = startOf(item)
      const up = item.low[2] - leaf.fronts.reduce((least, { low }) => Math.min(least, low[2]), Infinity) - start * (worth(total, Object.fromEntries(NAMES.map((name, k) => [name, this.#sizeOf(k)]))) / count) // prettier-ignore
      const fields = this.#fields(item)
      const at = [...(fields.at as Code[]).slice(0, 2), plus(plus(from, rise(start)), sum(up))]
      const length = !isOpen ? String(count + more) : more ? `${many} ${more < 0 ? '-' : '+'} ${Math.abs(more)}` : many
      this.#loop(length, partText(`\`${this.#named(item, true)} \${i + 1}\``, { ...fields, at }))
    }
  }

  /** Shelves: as many as somebody wants. */
  boards(): void {
    for (const item of this.#rest) {
      if (!this.#still.has(item) || !isBoard(item, this.#whole)) continue
      const row = rowOf(item, [...this.#still], 2, 3, 0.012)
      if (!row) continue
      const { items, step } = row
      const [first, last] = [items[0]!, items.at(-1)!]
      const between = [...this.#still].find((one) => !items.includes(one) && isBetween(one, first, last))
      if (between && item.what === 'shelf')
        this.#notes.add(`no option for the number of boards: "${between.what}" is between them`)
      if (between || !this.#isWanted('boards')) continue
      for (const one of items) this.#still.delete(one)
      const [from, to] = [this.#stretch.ends(first)[2][0], this.#stretch.ends(last)[2][0]]
      const now = items.length
      const most = Math.min(now + 3, Math.floor((step * (now - 1)) / 0.16) + 1)
      this.#option('boards', 'integer', 2, Math.max(now, most), now)
      this.#consts.push(`  const rise = ${shared(minus(to, from))} / (boards - 1)\n`)
      const fields = this.#fields(first)
      const at = [...(fields.at as Code[]).slice(0, 2), plus(from, sum(0, { 'i * rise': 1 }))]
      this.#loop('boards', partText('`board ${i + 1}`', { ...fields, at, rest: 'true' }))
    }
  }

  /** What repeats, what has another side, and what is there once; from the floor up. */
  others(): void {
    const order = (a: Item, b: Item) => {
      const [one, other] = [middleOf(a), middleOf(b)]
      return a.low[2] - b.low[2] || other[0] - one[0] || other[1] - one[1]
    }
    for (const item of this.#rest.toSorted(order)) {
      if (!this.#still.has(item)) continue
      const row = ([2, 0, 1] as const).map((axis) => rowOf(item, [...this.#still], axis, 3)).find((one) => one)
      const own = row?.items[0] ?? item
      const more: Record<string, Code> = {}
      if (row) {
        const [from, to] = [this.#stretch.ends(own), this.#stretch.ends(row.items.at(-1)!)]
        const ownSpan = own.high[row.axis] - own.low[row.axis]
        // Touching side-by-side ribs (e.g. channelled sofa cushions) must stretch their own width together with `step`.
        const isTouchingRibs =
          own.part.shape === 'outline' &&
          !own.part.flat &&
          ((row.axis === 0 && own.part.rotate === 90) || (row.axis === 1 && !own.part.rotate)) &&
          Math.abs(row.step - ownSpan) < 0.004
        if (isTouchingRibs) {
          const total = minus(to[row.axis][1], from[row.axis][0])
          const step1 = times(total, 1 / row.items.length)
          const step: Code[] = [0, 1, 2].map((k) => (k === row.axis ? step1 : sum(0)))
          more.repeat = `{ count: ${row.items.length}, step: ${textOf(step)} }`
          const fields = this.#fields(own, more)
          fields.thick = plus(step1, sum(-0.002))
          const at = [...(fields.at as Code[])]
          at[row.axis] = plus(from[row.axis][0], times(step1, 0.5))
          fields.at = at
          for (const one of row.items) this.#still.delete(one)
          this.#parts.push(`      ${partText(`'${this.#named(own)}'`, fields)},`)
          continue
        }
        const step = [0, 1, 2].map((k) => times(minus(to[k]![0], from[k]![0]), 1 / (row.items.length - 1)))
        more.repeat = `{ count: ${row.items.length}, step: ${textOf(step)} }`
        for (const one of row.items) this.#still.delete(one)
      } else {
        const mirror = mirrorsOf(item, this.#still)
        if (mirror) more.mirror = `'${mirror}'`
        this.#still.delete(item)
      }
      this.#parts.push(`      ${partText(`'${this.#named(own)}'`, this.#fields(own, more))},`)
    }
  }

  written(): Written {
    const { furniture } = this.#names
    const { title, roles } = furnitureOf(furniture)
    const paints = [...this.#paints.values()].filter(({ option }) => option)
    const isPlain = ({ option, text }: Paint) => text === `set.${option}`
    const taken = [...Object.keys(this.#options), ...paints.filter(isPlain).map(({ word }) => word)]
    const { credit } = this.#write
    const quoted = (words: readonly string[]) => words.map((word) => `'${word}'`).join(', ')
    const lift = { pendant: 1.6, wallshelf: 1.2 }[furniture as string]
    const lines = [
      credit && `// Its shape is after a 3D model of ${credit}: rebuilt from simple parts, other surfaces.\n`,
      `import type { Dice, ${this.#fronts.length ? 'Joint, ' : ''}OptionsOf, Where } from 'formhouse/piece'\n\n`,
      `export const meta = {\n  about: '${aboutOf(this.#names, this.#fronts, this.#options)}',\n`,
      `  roles: [${quoted(roles)}],\n  tags: [${quoted(tagsOf(this.#names))}],\n} as const\n\n`,
      `export const options = {\n${this.#heads.map((line) => `${line}\n`).join('')}`,
      ...paints.map(({ option, color }) => `  ${option}: { type: 'string', format: 'color', default: '${color}' },\n`),
      '} as const\n',
      this.#fronts.some(({ tray }) => tray) && TRAY,
      `\nexport default function ${furniture === 'other' ? 'piece' : furniture}(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {\n`,
      taken.length > 0 && `  const { ${taken.join(', ')} } = set\n`,
      ...paints.filter((paint) => !isPlain(paint)).map(({ word, text }) => `  const ${word} = ${text}\n`),
      ...this.#consts,
      ...this.#leaves.map(({ text }) => `\n${text}`),
      `\n  return {\n    name: '${title}',\n${lift ? `    lift: ${lift},\n` : ''}    parts: [\n`,
      ...this.#parts.map((line) => `${line}\n`),
      '    ],\n  }\n}\n',
    ]
    return { text: lines.filter((line) => line).join(''), options: this.#options, notes: [...this.#notes] }
  }
}

/** One of the same sort above or below another. */
const isAbove = (one: Front, other: Front) =>
  one.moves === other.moves && one.low[0] < other.high[0] - 0.02 && one.high[0] > other.low[0] + 0.02

/** To be divided. */
const shared = (total: Sum) => (/ /.test(textOf(total)) ? `(${textOf(total)})` : textOf(total))
