import { readdirSync, readFileSync } from 'node:fs'
import { generatorOf } from '../src/sandbox/generator'

const HEAD = '/** Written by `bun scripts/styles.ts` from styles/. */\n'

/** Data as the formatter leaves it. */
function written(value: unknown, indent: string): string {
  if (typeof value === 'string') return value.includes("'") ? JSON.stringify(value) : `'${value}'`
  if (Array.isArray(value)) return `[${value.map((one) => written(one, indent)).join(', ')}]`
  if (typeof value !== 'object' || value === null) return String(value)
  const fields = Object.entries(value).map(([name, one]) => `${indent}  ${name}: ${written(one, `${indent}  `)},\n`)
  return `{\n${fields.join('')}${indent}}`
}

/** What must be in `src/scenery/styles/`; `bun scripts/styles.ts` writes it. */
export async function styleFiles(folder: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {}
  const rows: string[] = []
  for (const file of readdirSync(folder).sort()) {
    const name = file.replace(/\.style\.ts$/, '')
    const text = readFileSync(`${folder}/${file}`, 'utf8')
    files[`${name}.ts`] =
      `${HEAD}const text: string = ${'`'}${text.replace(/[\\`$]/g, '\\$&')}${'`'}\n\nexport default text\n`
    const generator = generatorOf(text, { timeout: 5000, most: 10_000 })
    const { wide, deep } = (await generator.constant('room')) as { wide: number[]; deep: number }
    rows.push(`  ${name}: {
    room: { wide: [${wide.join(', ')}], deep: ${deep} },
    options: ${written(await generator.constant('options'), '    ')},
    text: () => import('./${name}.js'),
  },\n`)
  }
  files['index.ts'] = `${HEAD}import type { StyleOptions } from '../options.js'
import type { StyleRoom } from '../style.js'

interface Shipped {
  room: StyleRoom
  options: StyleOptions
  text: () => Promise<{ default: string }>
}

/** Styles that come along: how large their plots are, what can be set, and their text, which is only loaded when somebody wants it. */
export const SHIPPED: Record<string, Shipped> = {
${rows.join('')}}
`
  return files
}
