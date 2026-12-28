import { readdirSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { propOptions, roomOptions } from '../src/props/fill'
import { asModule, written } from './styles'

/** What must be in `src/pieces/` or `src/rooms/`; `bun scripts/pieces.ts` writes both. */
export async function standardFiles(folder: string): Promise<Record<string, string>> {
  const isRoom = basename(folder) === 'rooms'
  const head = `/** Written by \`bun scripts/pieces.ts\` from ${basename(folder)}/. */\n`
  const files: Record<string, string> = {}
  const rows: string[] = []
  for (const file of readdirSync(folder).sort()) {
    const name = file.replace(/\.(prop|room)\.ts$/, '')
    const text = readFileSync(`${folder}/${file}`, 'utf8')
    const { schema, problems } = await (isRoom ? roomOptions : propOptions)(text)
    if (!schema) throw new Error(`${file}: ${problems[0]!.message}`)
    const about = /^\/\/ (.+)$/m.exec(text)?.[1]
    if (!about) throw new Error(`${file} needs a line "// …" that says what it is`)
    files[`${name}.ts`] = `${head}import type { Options } from '../sandbox/options.js'

export const options: Options = ${written(schema.properties, '')}

${asModule(text)}`
    rows.push(`  ${name}: {\n    about: ${written(about, '')},\n    load: () => import('./${name}.js'),\n  },\n`)
  }
  const [list, is] = isRoom ? ['STANDARD_ROOM', 'isStandardRoom'] : ['STANDARD', 'isStandard']
  files['index.ts'] = `${head}import type { Options } from '../sandbox/options.js'

interface Standard {
  about: string
  load: () => Promise<{ default: string; options: Options }>
}

/** The ${basename(folder)} that come along, by their kinds. Their texts are only loaded when somebody wants them. */
export const ${list}: Record<string, Standard> = {
${rows.join('')}}

export const ${is} = (kind: string): boolean => Object.hasOwn(${list}, kind)
`
  return files
}
