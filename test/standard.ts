import { readdirSync, readFileSync } from 'node:fs'
import { propOptions } from '../src/props/fill'
import { asModule, written } from './styles'

const HEAD = '/** Written by `bun scripts/pieces.ts` from pieces/. */\n'

/** What must be in `src/pieces/`; `bun scripts/pieces.ts` writes it. */
export async function pieceFiles(folder: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {}
  const rows: string[] = []
  for (const file of readdirSync(folder).sort()) {
    const name = file.replace(/\.prop\.ts$/, '')
    const text = readFileSync(`${folder}/${file}`, 'utf8')
    const { schema, problems } = await propOptions(text)
    if (!schema) throw new Error(`${file}: ${problems[0]!.message}`)
    const about = /^\/\/ (.+)$/m.exec(text)?.[1]
    if (!about) throw new Error(`${file} needs a line "// …" that says what it is`)
    files[`${name}.ts`] = `${HEAD}import type { Options } from '../sandbox/options.js'

export const options: Options = ${written(schema.properties, '')}

${asModule(text)}`
    rows.push(`  ${name}: {\n    about: ${written(about, '')},\n    load: () => import('./${name}.js'),\n  },\n`)
  }
  files['index.ts'] = `${HEAD}import type { Options } from '../sandbox/options.js'

interface Standard {
  about: string
  load: () => Promise<{ default: string; options: Options }>
}

/** The pieces that come along, by their kinds. Their texts are only loaded when somebody wants them. */
export const STANDARD: Record<string, Standard> = {
${rows.join('')}}

export const isStandard = (kind: string): boolean => Object.hasOwn(STANDARD, kind)
`
  return files
}
