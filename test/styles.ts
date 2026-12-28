import { readdirSync, readFileSync } from 'node:fs'
import { generatorOf } from '../src/sandbox/generator'

const HEAD = '/** Written by `bun scripts/styles.ts` from styles/. */\n'

/** What must be in `src/scenery/styles/`; `bun scripts/styles.ts` writes it. */
export async function styleFiles(folder: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {}
  const rows: string[] = []
  for (const file of readdirSync(folder).sort()) {
    const name = file.replace(/\.style\.ts$/, '')
    const text = readFileSync(`${folder}/${file}`, 'utf8')
    files[`${name}.ts`] =
      `${HEAD}const text: string = ${'`'}${text.replace(/[\\`$]/g, '\\$&')}${'`'}\n\nexport default text\n`
    const room = await generatorOf(text, { timeout: 5000, most: 10_000 }).constant('room')
    const { wide, deep } = room as { wide: number[]; deep: number }
    rows.push(
      `  ${name}: { room: { wide: [${wide.join(', ')}], deep: ${deep} }, text: () => import('./${name}.js') },\n`,
    )
  }
  files['index.ts'] = `${HEAD}import type { StyleRoom } from '../style.js'

/** Styles that come along: how large their plots are, and their text, which is only loaded when somebody wants it. */
export const SHIPPED: Record<string, { room: StyleRoom; text: () => Promise<{ default: string }> }> = {
${rows.join('')}}
`
  return files
}
