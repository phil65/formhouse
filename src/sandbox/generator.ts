/**
 * A file that makes data: `export default function name(input, dice)`, and perhaps constants it exports beside that. What
 * it makes is only up to the input and the seed, in every engine: no clock, no chance but the dice, and each call begins
 * anew. It knows nothing of what the data are.
 */
import { Host } from 'psychoscript'
import { type Code, CodeError, codeOf, fail, type RunOptions } from './code.js'

export interface Generator {
  /** What it exports by this name; undefined when it doesn't. */
  constant(name: string, options?: RunOptions): Promise<unknown>
  /** What its function gives back for an input: plain data in, plain data out. `roll` is a number from 0 to 1 for a name. */
  make(input: unknown, roll: (name: string) => number, options?: RunOptions): Promise<unknown>
}

/**
 * Every number has a name, so one more decision changes none of the others. `Math.sin` and its like differ between
 * engines in the last digits: they are cut off.
 */
const BEFORE = `const __refuse = (what) => function () { throw new Error(what) };
  const __clock = "there is no clock here: the same input always gives the same";
  class Date { constructor() { throw new Error(__clock) } static now() { throw new Error(__clock) } }
  const __dice = {
    between: (name, from, to) => from + (to - from) * __roll(name),
    whole: (name, from, to) => from + Math.floor(__roll(name) * (to - from + 1)),
    pick: (name, list) => list[Math.floor(__roll(name) * list.length)],
    chance: (name, share) => __roll(name) < share,
  };
  (() => {
    const { round, abs } = Math;
    const cut = (n) => (abs(n) < 1000 ? round(n * 1e12) / 1e12 : Number(n.toPrecision(14)));
    for (const name of ["sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sinh", "cosh", "tanh", "asinh", "acosh", "atanh", "exp", "expm1", "log", "log2", "log10", "log1p", "pow", "cbrt", "hypot"]) {
      const own = Math[name];
      Math[name] = (...given) => cut(own(...given));
    }
    Math.random = __refuse("Math.random is another number each time: take dice.between(name, from, to)");
  })();
  const crypto = { randomUUID: __refuse(__clock), getRandomValues: __refuse(__clock) };`.replace(/\n\s*/g, ' ')

const MAIN = '__main'

interface Exports {
  text: string
  constants: string[]
  /** The name by which its function can be called. */
  main?: string
}

/**
 * The text without its first export, each letter where it was: the sandbox runs no modules, and its parser says where
 * they are. Nothing when it isn't an export that can't be read.
 */
function withoutExport({ text, constants, main }: Exports, { at, line }: CodeError): Exports | undefined {
  const start = at ? offsetOf(text, at) : text.length
  const [found, isMain] = /^export(\s+default\b)?/.exec(text.slice(start)) ?? []
  if (!found) return undefined
  const [before, rest] = [text.slice(0, start), text.slice(start + found.length)]
  const blank = found.replace(/\S/g, ' ')
  if (isMain) {
    const [, name] = /^\s*(?:async\s+)?function\s+([\w$]+)/.exec(rest) ?? []
    // A function with a name is there for all of the file; anything else gets one where there is room now.
    const instead = name ? blank : `var ${MAIN}=${blank.slice(MAIN.length + 5)}`
    return { text: before + instead + rest, constants, main: name ?? MAIN }
  }
  const [, name] = /^\s+(?:const|let|var|(?:async\s+)?function\s*\*?|class)\s+([\w$]+)/.exec(rest) ?? []
  if (!name) throw new CodeError('write "export" before what it is about: export const …', line, 'read')
  return { text: before + blank + rest, constants: [...constants, name], ...(main && { main }) }
}

function offsetOf(text: string, { line, column }: { line: number; column: number }): number {
  let start = 0
  for (let i = 1; i < line; i++) start = text.indexOf('\n', start) + 1
  return start + column - 1
}

/** Reads such a file; throws a `CodeError` when that can't be done. `timeout` and `most` are for one call. */
export function generatorOf(source: string, options: { timeout: number; most: number }): Generator {
  const read = (file: Exports): Code => {
    const after = `if (typeof ${file.main} !== 'function') throw new Error('what "export default" stands before is no function'); return __asked ? ${file.main}(__input, __dice) : { ${file.constants.join(', ')} }`
    try {
      const code = codeOf(file.text, { ...options, foreign: true, typescript: true, before: BEFORE, after })
      if (file.main) return code
    } catch (error) {
      const next = error instanceof CodeError && withoutExport(file, error)
      if (next) return read(next)
      throw error
    }
    throw new CodeError('there is no "export default function": that is what is called', undefined, 'read')
  }
  const code = read({ text: source, constants: [] })
  const none = Host.fn(() => 0)
  return {
    constant: async (name, more) => {
      const { value } = await code({ __asked: false, __input: null, __roll: none }, more)
      return (value as Record<string, unknown>)[name]
    },
    make: async (input, roll, more) => {
      const rolls = Host.fn(([name]) => {
        if (typeof name === 'string' || typeof name === 'number') return roll(String(name))
        throw fail('the first thing dice take is a name of its own for each decision: dice.between("width", 6, 9)')
      })
      const { value, cut } = await code({ __asked: true, __input: input, __roll: rolls }, more)
      if (cut) throw new CodeError(`it gives back more than ${options.most / 1000} kB`, undefined, 'run')
      return value
    },
  }
}
