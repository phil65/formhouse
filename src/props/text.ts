/** The way back: a piece that is in a house, as the text of a file. */
import type { HouseObject, Part } from '../house/schema.js'
import { named } from '../house/workshop.js'
import { runProps } from './fill.js'

export type PropText =
  /** `values`: how it is set in the house, where that differs from the file's own. */
  { text: string; values: NonNullable<HouseObject['values']>; problem?: never } | { problem: string; text?: never }

/** What only the workshop has: when a piece is built again they do nothing there, either. */
const WORKSHOP = ['setParam', 'look', 'show']

/**
 * The file of a piece, with its sliders when it has programs; `{ op: 'set', id, item: { from, values } }` then names it in
 * the house. `problem`: why it can't be one.
 */
export async function propText(object: Pick<HouseObject, 'type' | 'name' | 'parts' | 'recipe'>): Promise<PropText> {
  const { type, name, parts, recipe } = object
  if (type !== 'custom' || !parts?.length) return { problem: 'only a piece made of parts can be a file' }
  if (recipe?.base?.length) return { problem: 'its programs only change a piece that was there before them' }
  const text = recipe ? await programsOf(recipe.steps) : partCalls(name, parts)
  const run = async (values: HouseObject['values']) => {
    const thing = { from: 'prop', values }
    return (await runProps([thing], { prop: text }))(thing)!
  }
  // As in the workshop: what doesn't fit any more counts as what fits best, and what is gone not at all.
  const set = await run(recipe?.values)
  const { controls } = await run({})
  const values = Object.fromEntries(
    set.controls
      .filter(({ name, value }) => {
        const own = controls.find((one) => one.name === name)
        return Object.hasOwn(recipe?.values ?? {}, name) && own?.value !== value
      })
      .map(({ name, value }) => [name, value]),
  )
  const made = await run(values)
  if (!made.parts) return { problem: `as a file it ${made.faults[0]!.message}` }
  if (!isSame(made.parts, named(parts))) return { problem: 'its programs make something else than its parts by now' }
  return { text, values }
}

const TYPES = /^[ \t]*import\s+(?:type\s|\{\s*type\s)[^'";]*(['"])[^'"\n]*\1[ \t]*;?[ \t]*\n?/gm

/**
 * One program after the other, each with names of its own. Nothing is cut out of them: what only the workshop does is a
 * function that does nothing, so that they mean the same with every value.
 */
async function programsOf(steps: string[]): Promise<string> {
  const { globalsOf } = await import('../sandbox/code.js')
  const own = steps.map((step) => step.trim()).filter(Boolean)
  const used = new Set(own.flatMap(globalsOf))
  const idle = WORKSHOP.filter((name) => used.has(name)).map(
    (name) => `const ${name} = (..._: unknown[]) => undefined\n`,
  )
  const before = idle.length ? `// Only the workshop does something here.\n${idle.join('')}\n` : ''
  if (own.length < 2) return `${before}${own[0] ?? ''}\n`
  // In a function there can be no import.
  const types = new Set(own.flatMap((step) => step.match(TYPES) ?? []).map((line) => `${line.trim()}\n`))
  const programs = own
    .map((step) => step.replace(TYPES, ''))
    .map((step) => (/\bawait\b/.test(step) ? `await (async () => {\n${step}\n})()\n` : `;(() => {\n${step}\n})()\n`))
  return [...types, ...(types.size ? ['\n'] : []), before, programs.join('\n')].join('')
}

function partCalls(name: string | undefined, parts: Part[]): string {
  const calls = named(parts).map(({ name, ...fields }) => {
    const written = Object.entries(fields).map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    return `part(${JSON.stringify(name)}, { ${written.join(', ')} })`
  })
  return `${[...(name ? [`piece({ name: ${JSON.stringify(name)} })`] : []), ...calls].join('\n')}\n`
}

/** Up to a thousandth of a millimetre: in a file sines are cut off after some digits. */
function isSame(a: Part[], b: Part[]): boolean {
  const plain = (parts: Part[]) =>
    JSON.stringify(
      parts.map((part) => Object.entries(part).sort(([x], [y]) => (x < y ? -1 : 1))),
      (_, value: unknown) => (typeof value === 'number' ? Math.round(value * 1e6) / 1e6 + 0 : value),
    )
  return plain(a) === plain(b)
}
