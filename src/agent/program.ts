/** Runs what an agent writes: JavaScript that reaches nothing but the functions it is given. */
import { type Code, CodeError, codeOf, type CodeOptions, type Functions, type Run } from 'madmanscript'

export { fail } from 'madmanscript'

/** Milliseconds for a program of a piece: it runs again with every slider somebody moves. */
export const TIMEOUT = 4000
/** For one on a house, once: hundreds of places tried and checked take ten seconds. Longer is a loop that doesn't end. */
export const HOUSE_TIMEOUT = 30_000
const MAX_RESULT = 24_000

export type Bag = Record<string, unknown>
export type Content = { type: 'text'; text: string } | { type: 'image'; mimeType: string; data: string }

/** A function the agent may call, as MCP describes it. The handler throws when the call fails: the agent reads why. */
export interface Tool {
  name: string
  description: string
  /** JSON Schema of the arguments. */
  inputSchema: Record<string, unknown>
  handler(args: Record<string, unknown>): string | Content[] | Promise<string | Content[]>
}

/** For the schema of a tool. Comes first: so it is there while the rest is still being written. */
export const LABEL = {
  type: 'string',
  description:
    "what this call does, in a few plain words in the person's language; they see it while it runs, and a change has this name in the undo list",
}
/** For the schema of a tool: agents without suggestions of their own give them along with a change. */
export const NEXT = {
  type: 'array',
  items: { type: 'string' },
  description:
    'with the last program for a wish: 2 or 3 short things the person might wish for next, in their words and language; they become buttons',
}
export const ideasIn = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((text): text is string => typeof text === 'string' && text.length < 120) : []

export const isBag = (value: unknown): value is Bag =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
/** Why a program came to no end. */
export class ProgramError extends Error {
  constructor(
    message: string,
    /** It didn't stop by itself: run again it would take as long. */
    readonly endless: boolean,
  ) {
    super(message)
  }
}

export interface ProgramOptions {
  /** Plain data the program can read by name. */
  data?: Readonly<Record<string, unknown>>
  /** Milliseconds, `TIMEOUT` without it. */
  timeout?: number
  /** It may come from anywhere: no regular expression that could take forever. */
  foreign?: boolean
  /** Types may be in it, as in a piece that was in a file of its own. */
  typescript?: boolean
}

/** Throws, with the line, when the program fails: whoever calls has changed nothing yet. */
export async function runProgram(
  code: string,
  functions: () => Functions,
  { timeout = TIMEOUT, foreign = false, typescript = false, data }: ProgramOptions = {},
): Promise<Run> {
  const logged = (logs: string[]) => (logs.length ? ['Log:', ...logs] : [])
  try {
    const options = { timeout, most: MAX_RESULT, foreign }
    const run = typescript ? withTypes(code, options) : codeOf(code, options)
    const { value, logs } = await run({ functions: functions(), data })
    return { value, logs: logged(logs) }
  } catch (error) {
    if (!(error instanceof CodeError)) throw error
    const { message, line, kind, logs } = error
    const what = `The program ${kind === 'read' ? "can't run" : 'stopped'}${line ? ` (line ${line})` : ''}: ${message}`
    throw new ProgramError([`Nothing was changed. ${what}`, ...logged(logs)].join('\n'), kind === 'endless')
  }
}

/** As JavaScript when it is that: it goes on meaning what it always did. What is neither is told as TypeScript. */
function withTypes(code: string, options: CodeOptions): Code {
  try {
    return codeOf(code, options)
  } catch {
    return codeOf(code, { ...options, typescript: true })
  }
}

/** A data URL as MCP content. */
export function imageOf(url: string): Content | undefined {
  const parts = /^data:(image\/[\w.+-]+);base64,(.+)$/s.exec(url)
  return parts ? { type: 'image', mimeType: parts[1]!, data: parts[2]! } : undefined
}
