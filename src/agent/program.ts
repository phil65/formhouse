/** Runs what an agent writes: JavaScript that reaches nothing but the functions it is given. */
import { Host, Runtime } from 'psychoscript'
import { guard, slowLiteral, tooSlow } from './regexes.js'

/** A program that takes longer has a loop that doesn't end. */
export const TIMEOUT = 4000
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
/** An error the program can catch, and else the agent reads. */
export const fail = (message: string) => Host.fail('Refused', message)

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

/** Not `randomUUID`: a page that comes neither by https nor from localhost hasn't got that. */
const randomName = () =>
  [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('')

const NO_REGEXP = 'there is no RegExp here: write the expression between slashes'

export interface ProgramOptions {
  /** Milliseconds; at most, and by default, `TIMEOUT`. */
  timeout?: number
  /** It may come from anywhere: no regular expression that could take forever. */
  foreign?: boolean
}

/** Throws, with the line, when the program fails: whoever calls has changed nothing yet. */
export async function runProgram(
  code: string,
  globals: () => Runtime.Globals,
  { timeout = TIMEOUT, foreign = false }: ProgramOptions = {},
): Promise<{ value: unknown; logs: string[] }> {
  // A name that no program can know beforehand: it could put something else in its place.
  const check = `check_${randomName()}`
  const checks = {
    // In the place of the one that makes expressions, also for require and import.
    RegExp: Host.fn(() => {
      throw fail(NO_REGEXP)
    }),
    [check]: Host.fn(([source, flags, length]) => {
      const problem = tooSlow(source, flags, length)
      if (problem) throw fail(problem)
    }),
  }
  const runtime = Runtime.make({
    limits: { timeoutMs: Math.max(1, Math.ceil(Math.min(timeout, TIMEOUT))), maxOutputBytes: MAX_RESULT },
    translate: { functions: 'drop', promises: 'await' },
    globals: foreign ? () => ({ ...globals(), ...checks }) : globals,
  })
  // What can't be read is told without what stands before it.
  const read = runtime.compile(code)
  if (foreign && read.ok) {
    const slow = slowLiteral(read.value.ast)
    if (slow)
      throw new ProgramError(`Nothing was changed. The program can't run (line ${slow.line}): ${slow.problem}`, false)
    if (read.value.globals.includes('RegExp'))
      throw new ProgramError(`Nothing was changed. The program can't run: ${NO_REGEXP}`, false)
  }
  const before = foreign ? guard(check) : ''
  const result = read.ok ? await runtime.execute(before + code, { runId: randomName() }) : { ...read, logs: undefined }
  const logs = result.logs?.length ? ['Log:', ...result.logs] : []
  if (result.ok) return { value: result.value, logs }
  const { kind, message, location } = result.error
  const text =
    read.ok && kind === 'ParseError'
      ? 'RegExp is there already: take another name.'
      : message.replace(/\n\s+at .*$/gm, '').replace(/^Error: /, '')
  // Where it is in the program itself, not in what stands before it.
  const own = [...message.matchAll(/\n\s+at .*<program>:(\d+):(\d+)\)?$/gm)].find(
    ([, line, column]) => Number(line) > 1 || Number(column) > before.length,
  )
  const line = own?.[1] ?? location?.line
  const where = line ? ` (line ${line})` : ''
  throw new ProgramError(
    [`Nothing was changed. The program stopped${where}: ${text}`, ...logs].join('\n'),
    kind === 'TimeoutExceeded',
  )
}

/** A data URL as MCP content. */
export function imageOf(url: string): Content | undefined {
  const parts = /^data:(image\/[\w.+-]+);base64,(.+)$/s.exec(url)
  return parts ? { type: 'image', mimeType: parts[1]!, data: parts[2]! } : undefined
}
