import { readdirSync, readFileSync } from 'node:fs'
import { type Meta, metaIn } from '../src/meta'
import { generatorOf } from '../src/sandbox/generator'

const HEAD = '/** Written by `bun scripts/styles.ts` from styles/. */\n'

/** Data as the formatter leaves it. */
export function written(value: unknown, indent: string): string {
  if (typeof value === 'string' && /[\\\n]/.test(value))
    throw new Error(`no backslash or new line in what a style exports: ${JSON.stringify(value)}`)
  if (typeof value === 'string') return value.includes("'") ? JSON.stringify(value) : `'${value}'`
  if (Array.isArray(value)) {
    if (value.every((one) => typeof one !== 'object')) return `[${value.map((one) => written(one, indent)).join(', ')}]`
    return `[\n${value.map((one) => `${indent}  ${written(one, `${indent}  `)},\n`).join('')}${indent}]`
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (typeof value !== 'object' || value === null) throw new Error(`can't be written: ${value}`)
  if (!Object.keys(value).length) return '{}'
  const fields = Object.entries(value).map(([name, one]) => {
    const key = `${indent}  ${name}:`
    const text = written(one, `${indent}  `)
    const gap = typeof one === 'string' && key.length + text.length + 2 > 120 ? `\n${indent}    ` : ' '
    return `${key}${gap}${text},\n`
  })
  return `{\n${fields.join('')}${indent}}`
}

/** What a file that comes along says about itself: all three fields. */
export function whole(file: string, meta: Meta | undefined): Meta {
  if (!meta?.about || !meta.roles.length) throw new Error(`${file} needs export const meta = { about, roles, tags }`)
  return meta
}

/** A text as a module one can load. */
export const asModule = (text: string): string =>
  `const text: string = ${'`'}${text.replace(/[\\`$]/g, '\\$&')}${'`'}\n\nexport default text\n`

/** What must be in `src/scenery/styles/`; `bun scripts/styles.ts` writes it. */
export async function styleFiles(folder: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {}
  const rows: string[] = []
  for (const file of readdirSync(folder).sort()) {
    const name = file.replace(/\.style\.ts$/, '')
    const text = readFileSync(`${folder}/${file}`, 'utf8')
    files[`${name}.ts`] = `${HEAD}${asModule(text)}`
    const generator = generatorOf(text, { timeout: 5000, most: 10_000 })
    const {
      room,
      options = {},
      meta,
      ...proposed
    } = await generator.constants(['room', 'options', 'ground', 'water', 'outside', 'hears', 'meta'])
    const told = metaIn(meta, 'style')
    if (told.wrong.length) throw new Error(`${file}: ${told.wrong[0]!.message}`)
    const own = Object.entries(proposed).filter(([, value]) => value !== undefined)
    const { wide, deep, row } = room as { wide: number[]; deep: number; row?: number[] }
    rows.push(`  ${name}: {
    meta: ${written(whole(file, told.meta), '    ')},
    room: { wide: [${wide.join(', ')}], deep: ${deep}${row ? `, row: [${row.join(', ')}]` : ''} },
    options: ${written(options, '    ')},${own.map(([name, value]) => `\n    ${name}: ${written(value, '    ')},`).join('')}
    text: () => import('./${name}.js'),
  },\n`)
  }
  files['index.ts'] = `${HEAD}import type { Meta } from '../../meta.js'
import type { Options } from '../../sandbox/options.js'
import type { GroundKind } from '../kinds.js'
import type { Heard, StyleRoom } from '../style.js'
import type { OutsideSaid } from '../outside/words.js'
import type { WaterSaid } from '../water/words.js'

interface Shipped {
  meta: Meta
  room: StyleRoom
  options: Options
  ground?: GroundKind
  water?: WaterSaid
  outside?: OutsideSaid
  hears?: readonly Heard[]
  text: () => Promise<{ default: string }>
}

/** Styles that come along: how large their plots are, what can be set, which ground, water and things around the houses they propose, and their text, which is only loaded when somebody wants it. */
export const SHIPPED: Record<string, Shipped> = {
${rows.join('')}}
`
  return files
}
