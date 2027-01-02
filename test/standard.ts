import { readdirSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { patternOptions, declaredOptions, roomOptions, suiteOptions } from '../src/props/fill'
import { type OptionSchema, type OptionsSchema, usualEra } from '../src/sandbox/options'
import { asModule, whole, written } from './styles'

/** Options of pieces that are a matter of taste; the others say what a thing does, and the rooms know that. */
const TASTE = ['era', 'cloth', 'cover', 'back', 'top', 'handles', 'foot', 'shadeShape', 'pot', 'pattern', 'motif']

interface Choices {
  names: string[]
  about: string
}

/** Each of them once, with all that the first piece that has it says about it. */
function addTaste(
  found: Record<string, Choices>,
  properties: OptionsSchema<OptionSchema>['properties'],
  about: string | undefined,
) {
  for (const [name, one] of Object.entries(properties)) {
    if (!TASTE.includes(name) || Object.hasOwn(found, name) || !('enum' in one)) continue
    const names = one.enum.filter((word) => word !== 'auto')
    if (names.length) found[name] = { about: `${about}. ${one.description ?? name}`, names }
  }
}

/** What must be in `src/pieces/`, `src/rooms/`, `src/suites/` or `src/patterns/`. */
export async function standardFiles(folder: string): Promise<Record<string, string>> {
  const kind = basename(folder)
  const kinds = {
    pieces: [declaredOptions, 'STANDARD', 'isStandard'],
    rooms: [roomOptions, 'STANDARD_ROOM', 'isStandardRoom'],
    suites: [suiteOptions, 'STANDARD_SUITE', 'isStandardSuite'],
    patterns: [patternOptions, 'STANDARD_PATTERN', 'isStandardPattern'],
  } as const
  const [reader, list, is] = kinds[kind as keyof typeof kinds]
  const head = `/** Written by \`bun scripts/pieces.ts\` from ${kind}/. */\n`
  const files: Record<string, string> = {}
  const rows: string[] = []
  const taste: Record<string, Choices> = {}
  for (const file of readdirSync(folder).sort()) {
    const name = file.replace(/\.(prop|room|suite|pattern)\.ts$/, '')
    const text = readFileSync(`${folder}/${file}`, 'utf8')
    const { schema, meta, problems } = await reader(text)
    if (!schema || problems.length) throw new Error(`${file}: ${problems[0]!.message}`)
    // standardPiece infers these again from the name. Keep the generated declarations as short as the originals.
    if (kind === 'pieces')
      for (const [key, option] of Object.entries(schema.properties))
        if ('axis' in option && option.axis === key) delete option.axis
        else if (option.means === 'era' && 'enum' in option && usualEra(key, option.enum)) delete option.means
    addTaste(taste, schema.properties, meta?.about)
    files[`${name}.ts`] = `${head}import type { Options } from '../sandbox/options.js'

export const options: Options = ${written(schema.properties, '')}

${asModule(text)}`
    rows.push(
      `  ${name}: {\n    meta: ${written(whole(file, meta), '    ')},\n    load: () => import('./${name}.js'),\n  },\n`,
    )
  }
  files['index.ts'] = `${head}import type { Meta } from '../meta.js'
import type { Options } from '../sandbox/options.js'

interface Standard {
  meta: Meta
  load: () => Promise<{ default: string; options: Options }>
}

/** The ${kind} that come along, by their kinds. Their texts are only loaded when somebody wants them. */
export const ${list}: Record<string, Standard> = {
${rows.join('')}}

export const ${is} = (kind: string): boolean => Object.hasOwn(${list}, kind)
`
  if (kind === 'pieces')
    files['taste.ts'] = `${head}
/** What of the pieces is a matter of taste, with what the first one that has it says about it: to ask which fits a place. */
export const TASTE: Record<string, { about: string; names: string[] }> = ${written(taste, '')}
`
  return files
}
