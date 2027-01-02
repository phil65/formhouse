/** What a file of a host's own says about itself, by its name and text, for a list of `StockItem`s together with `STOCK`. */
import type { RunOptions } from 'madmanscript'
import { isOurs } from './sandbox/ours.js'
import { readLook } from './house/look.js'
import { isRecord } from './house/shapes.js'
import { type Level, metaIn, type StockItem } from './meta.js'

const LEVELS: Readonly<Record<string, Level>> = {
  '.pattern.ts': 'pattern',
  '.prop.ts': 'piece',
  '.suite.ts': 'suite',
  '.room.ts': 'room',
  '.style.ts': 'style',
  '.look.json': 'look',
}

async function helpersOf(level: Level): Promise<readonly string[]> {
  if (level === 'piece') return (await import('./props/program.js')).HELPERS
  if (level === 'suite') return (await import('./props/suite.js')).HELPERS
  if (level === 'room') return (await import('./props/room.js')).HELPERS
  return []
}

/** Without an `item` it says nothing about itself, or nobody can read it; `problems` says what is wrong. */
export async function stockItem(
  name: string,
  text: string,
  limits: RunOptions = {},
): Promise<{ item?: StockItem; problems: string[] }> {
  const level = Object.entries(LEVELS).find(([ending]) => name.endsWith(ending))?.[1]
  if (!level) return { problems: [`the name must end in ${Object.keys(LEVELS).join(', ')}`] }
  let said: unknown
  try {
    if (level === 'look') {
      const value: unknown = JSON.parse(text)
      if (!isRecord(value)) return { problems: readLook(value).wrong.map(({ message }) => message) }
      said = value.meta
    } else {
      const { generatorOf } = await import('madmanscript')
      const helpers = await helpersOf(level)
      const generator = generatorOf(text, { trusted: isOurs(text), timeout: 3000, most: 10_000, helpers })
      said = (await generator.constants(['meta'], limits)).meta
    }
  } catch (error) {
    limits.signal?.throwIfAborted()
    if (error instanceof SyntaxError) return { problems: ['it is no JSON'] }
    // Only who has such a file loads the sandbox.
    const { CodeError } = await import('madmanscript')
    if (error instanceof CodeError) return { problems: [error.message.split('\n')[0]!] }
    throw error
  }
  const { meta, wrong } = metaIn(said, level)
  return { ...(meta && { item: { level, name, ...meta } }), problems: wrong.map(({ message }) => message) }
}
