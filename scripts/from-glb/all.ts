/** Runs over a folder of models, several at once, and ends with a table and a page. */
import { basename, resolve } from 'node:path'
import { Asker } from './ask'
import { briefOf } from './brief'
import { pageOf, tableOf } from './page'
import { rebuilt, type Result } from './run'

export interface AllOptions {
  /** A JSON file with what the makers say of each model, by the name of its file. */
  about?: string
  /** Whose models these are. */
  credit?: string
  out: string
  /** For all of them: degrees until the front is in front, and what makes metres of it. */
  turn?: number
  scale?: number
  /** Only this one, in this process. */
  only?: string
}
/** At once. */
const JOBS = 4
/** Milliseconds for one, which takes some 30 s: after that somebody has to look at it. */
const LONGEST = 300_000
/** It sees, and tells small losses apart from none: see docs/from-models.md. */
const MODEL = 'google/gemini-decision-2'
/** Dollars one model may cost: about ten times what it does. */
const MOST = 0.05

type Said = Record<string, string | Record<string, string | string[]>>
function wordsOf(said: Said, key: string): string {
  const own = said[key] ?? key.replaceAll('-', ' ')
  if (typeof own === 'string') return own
  return Object.entries(own)
    .map(([name, value]) => `${name}: ${[value].flat().join('; ').slice(0, 500)}`)
    .join('\n')
}

const lost = (key: string, message: string): Result => ({
  key, verdict: 'for an agent', why: [message], said: {}, time: 0, cost: 0, parts: 0, letters: 0, options: [], opens: 0, notes: [], doubts: [],
}) // prettier-ignore

export async function all(
  folder: string,
  { about, credit, out, only, turn = 0, scale = 1 }: AllOptions,
): Promise<void> {
  if (only !== undefined) {
    const said = about ? ((await Bun.file(about).json()) as Said) : {}
    const asker = new Asker(`${out}/answers`, MODEL, MOST)
    await rebuilt(only, `${folder}/${only}.glb`, wordsOf(said, only), credit, out, asker, { turn, scale })
    return
  }
  const keys = [...new Bun.Glob('*.glb').scanSync(folder)].map((file) => basename(file, '.glb')).toSorted()
  const results: Result[] = []
  const rest = [...keys]
  const work = async () => {
    for (let key = rest.shift(); key !== undefined; key = rest.shift()) {
      const more = [
        ...(about ? ['--about', about] : []),
        ...(credit ? ['--credit', credit] : []),
        `--turn=${turn}`,
        `--scale=${scale}`,
      ]
      const child = Bun.spawn(['bun', resolve(import.meta.dir, '../from-glb.ts'), 'all', folder, '-o', out, '--only', key, ...more], { stderr: 'pipe', timeout: LONGEST }) // prettier-ignore
      const [code, wrong] = await Promise.all([child.exited, new Response(child.stderr).text()])
      const why =
        /^(?:\w*[Ee]rror): (.+)$/m.exec(wrong)?.[1] ??
        (child.signalCode ? `it took longer than ${LONGEST / 60_000} minutes` : 'it stopped')
      const result = code ? lost(key, why) : ((await Bun.file(`${out}/${key}/result.json`).json()) as Result)
      if (code) {
        await Bun.write(`${out}/${key}/result.json`, JSON.stringify({ ...result, wrong }, null, 1))
        await Bun.write(`${out}/${key}/agent.md`, briefOf(result, `${folder}/${key}.glb`, `${out}/${key}`))
      }
      results.push(result)
      console.log(
        `${results.length}/${keys.length} ${key}: ${result.verdict}${result.why[0] ? `, ${result.why[0]}` : ''}`,
      )
    }
  }
  await Promise.all(Array.from({ length: JOBS }, work))
  results.sort((a, b) => a.key.localeCompare(b.key))
  const texts = new Map<string, string>()
  for (const { key, parts } of results) if (parts) texts.set(key, await Bun.file(`${out}/${key}/${key}.prop.ts`).text())
  await Bun.write(`${out}/index.html`, pageOf(results, texts, credit ?? ''))
  await Bun.write(`${out}/table.txt`, tableOf(results))
  console.log(`\n${tableOf(results)}\n${out}/index.html`)
}
