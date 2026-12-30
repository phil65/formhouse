/**
 * A file that makes data: `export default function name(input, dice, settings)`, and perhaps constants it exports beside that. What
 * it makes is only up to the input, the settings and the seed, in every engine: no clock, no chance but the dice, and each call begins
 * anew. It knows nothing of what the data are.
 */
import { Host, type Runtime } from 'psychoscript'
import { CodeError, codeOf, fail, randomName, reader, type RunOptions } from './code.js'
import { isOurs } from './ours.js'

export interface Generator {
  /** What it exports by these names, those it has, from one run. */
  constants(names: readonly string[], options?: RunOptions): Promise<Record<string, unknown>>
  /** The line of such a constant, or of a field in it. */
  lineOf(name: string, field?: string): number | undefined
  /**
   * What its function gives back for an input: plain data in, plain data out. `roll` is a number from 0 to 1 for a name;
   * `settings`, if there are any, are the third thing the function gets, `more` the fourth. `help` is called for the `helpers` of the file,
   * `globals` are what the names mean that it was read with.
   */
  make(
    input: unknown,
    roll: (name: string) => number,
    options?: RunOptions & {
      settings?: Readonly<Record<string, unknown>>
      more?: unknown
      help?: Help
      globals?: Runtime.Globals
    },
  ): Promise<unknown>
}

/**
 * What a helper gives the file for a name and fields: `part("seat", { … })`. What it throws with `fail` has the line of
 * that call, and `line` is for what only shows later.
 */
export type Help = (helper: string, name: unknown, fields: unknown, line: number | undefined) => unknown

/** Why a file can't be used that has no function to call. */
export const NO_FUNCTION = 'there is no "export default function": that is what is called'

const CLOCK = 'there is no clock here: the same input always gives the same'

/** In the place of what gives something else each time, or is there in some engines only; also for import and require. */
const REFUSED = {
  Date: CLOCK,
  // One that ends by itself after some time tells how long something took
  AbortSignal: CLOCK,
  AbortController: CLOCK,
  crypto: CLOCK,
  Buffer: 'there is no Buffer here',
  require: 'nothing can be loaded here: all it needs is in this file',
}
const refusing = (names: Readonly<Record<string, string>>) =>
  Object.fromEntries(
    Object.entries(names).map(([name, why]) => [
      name,
      Host.fn(() => {
        throw fail(why)
      }),
    ]),
  )

const oneLine = (code: string) => code.replace(/\n\s*/g, ' ')

const LETTERS = `String.prototype.localeCompare = function (other) {
      const [a, b] = [String(this), String(other)];
      return a < b ? -1 : a > b ? 1 : 0;
    };`
/**
 * Put before all, so that it gives the same each time, with `REFUSED` among its globals. `Math.sin` and its like differ
 * between engines in the last digits: they are cut off. With `LETTERS` texts are compared letter by letter, whatever language
 * the host speaks.
 */
const steady = (letters: string) =>
  oneLine(`const __refuse = (what) => function () { throw new Error(what) };
  const __clock = "${CLOCK}";
  class Date { constructor() { throw new Error(__clock) } static now() { throw new Error(__clock) } }
  (() => {
    const { round, abs } = Math;
    const cut = (n) => (abs(n) < 1000 ? round(n * 1e12) / 1e12 : Number(n.toPrecision(14)));
    for (const name of ["sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sinh", "cosh", "tanh", "asinh", "acosh", "atanh", "exp", "expm1", "log", "log2", "log10", "log1p", "pow", "cbrt", "hypot"]) {
      const own = Math[name];
      Math[name] = (...given) => cut(own(...given));
    }
    Math.random = __refuse("Math.random is another number each time: take dice.between(name, from, to)");
    ${letters}
  })();
  const crypto = { randomUUID: __refuse(__clock), getRandomValues: __refuse(__clock) };`)

/** Every number has a name, so one more decision changes none of the others. */
const DICE = oneLine(`const __dice = {
    between: (name, from, to) => from + (to - from) * __roll(name),
    whole: (name, from, to) => from + Math.floor(__roll(name) * (to - from + 1)),
    pick: (name, list) => list[Math.floor(__roll(name) * list.length)],
    chance: (name, share) => __roll(name) < share,
  };`)
const BEFORE = steady(LETTERS)
/**
 * Changes a copy of `Math` and nothing that is built in: only then the sandbox hands that on to the next run, and making it
 * anew takes milliseconds. Not for others: `import("Math")` still gives the one that isn't steady.
 */
const BEFORE_OURS = `import __math from "Math"; const Math = Object.defineProperties({}, Object.getOwnPropertyDescriptors(__math)); ${steady('')}`

/** What the host gives a run, as the code around the file calls it. */
const GIVEN = ['asked', 'input', 'settings', 'more', 'roll', 'help'] as const
type Given = Readonly<Record<(typeof GIVEN)[number], unknown>>
/**
 * A file can read what a function of the host is called: without a name that is the one of its global, another one each time.
 * Said as data, since a page that is made small loses the names in the code.
 */
const called = <F extends object>(name: string, run: F): F => Object.defineProperty(run, 'name', { value: name })

/** Each notes where it was called: an error has its line by itself, but what is told later doesn't. */
const helping = (names: readonly string[]) =>
  names
    .map((name) => ` const ${name} = (...given) => __help("${name}", given[0], given[1], new Error("").stack);`)
    .join('')

/** Letters of a text; the largest style anybody has written had 80,000. */
const LONGEST = 150_000
/** Each of them means reading the text once more. */
const EXPORTS = 20
/** As long as the word "default", in whose place it is written: nothing moves. */
const NAMELESS = 'var $_='
const NAME = String.raw`[\p{ID_Start}$_][\p{ID_Continue}$\u200c\u200d]*`
const FUNCTION = new RegExp(String.raw`^\s*(?:async\s+)?function\s+(${NAME})`, 'u')
const DECLARED = new RegExp(String.raw`^\s+(?:const|let|var|(?:async\s+)?function\s*\*?|class)\s+(${NAME})`, 'u')

interface Exports {
  /** Each letter where it was, so that every line keeps its number. */
  text: string
  constants: string[]
  /** The name by which its function can be called. */
  main?: string
}

/**
 * The text without the word "export": the sandbox runs no modules, and its parser says where one stands. Each time only
 * what comes after the last one is read again. What else is wrong with it is left to whoever reads all of it.
 */
function withoutExports(source: string, timeout: number): Exports {
  const end = performance.now() + timeout
  const read = reader(true)
  const constants: string[] = []
  let main: string | undefined
  let [done, rest] = ['', source]
  while (true) {
    const { at } = read(rest) ?? {}
    const start = at ? offsetOf(rest, at) : rest.length
    const found = /^export(\s+default\b)?/.exec(rest.slice(start, start + 200))
    if (!found) return { text: done + rest, constants, ...(main && { main }) }
    if (constants.length > EXPORTS) throw new CodeError(`it exports more than ${EXPORTS} things`, undefined, 'read')
    if (performance.now() > end) throw new CodeError('it takes too long to read', undefined, 'endless')
    const after = rest.slice(start + found[0].length)
    const blank = found[0].replace('export', '      ')
    done += rest.slice(0, start)
    if (found[1]) {
      const name = FUNCTION.exec(after)?.[1]
      // A function with a name is there for all of the file; anything else gets one.
      main = name ?? '$_'
      rest = blank.replace('default', name ? '       ' : NAMELESS) + after
      continue
    }
    const name = DECLARED.exec(after)?.[1]
    if (!name) {
      const line = done.split('\n').length
      throw new CodeError('write "export" before what it is about: export const …', line, 'read')
    }
    constants.push(name)
    rest = blank + after
  }
}

function offsetOf(text: string, { line, column }: { line: number; column: number }): number {
  let start = 0
  for (let i = 1; i < line; i++) start = text.indexOf('\n', start) + 1
  return start + column - 1
}

/**
 * Reads such a file; throws a `CodeError` when that can't be done. `timeout` and `most` are for one call, and the same
 * time again is there for reading it, which nothing can stop in between. `helpers`: functions that are there in the file,
 * by their names; `make` gets what they do. `yielding`: those of them that a file may have a name of its own for, which is then
 * what counts there: they came after files had been written. `globals`: names that mean what `make` is given for them, only while that runs.
 * `refuse`: names that mean something elsewhere, and why not here.
 */
export function generatorOf(
  source: string,
  {
    helpers = [],
    yielding = [],
    globals: given = [],
    refuse = {},
    ...options
  }: {
    timeout: number
    most: number
    helpers?: readonly string[]
    yielding?: readonly string[]
    globals?: readonly string[]
    refuse?: Readonly<Record<string, string>>
  },
): Generator {
  if (source.length > LONGEST) throw new CodeError(`it is longer than ${LONGEST / 1000},000 letters`, undefined, 'read')
  const { text, constants, main } = withoutExports(source, options.timeout)
  const after = `if (__asked !== null) return ((all) => Object.fromEntries(__asked.map((name) => [name, all[name]])))({ ${constants.join(', ')} }); if (typeof ${main} !== 'function') throw new Error('what "export default" stands before is no function'); return ${main}(__input, __dice, __settings, __more)`
  // Those of ours have no slow expressions and no localeCompare (`test/ours.test.ts`). With names of a host among them that
  // could hide what the copy of `Math` is made with, they run like all others.
  const foreign = !isOurs(source) || given.length > 0
  // The names of the globals nobody can know beforehand. The file sees constants with their values, which it can neither
  // declare once more nor change.
  const secret = randomName()
  const own = GIVEN.map((name) => `__${name} = given_${name}_${secret}`).join(', ')
  const givenAs = (all: Given) =>
    Object.fromEntries(GIVEN.map((name) => [`given_${name}_${secret}`, all[name]])) as Runtime.Globals
  const codeWith = (names: readonly string[]): ReturnType<typeof codeOf> => {
    const before = `${foreign ? BEFORE : BEFORE_OURS} const ${own}; ${DICE}${helping(names)}`
    try {
      return codeOf(text, { ...options, foreign, typescript: true, before, after })
    } catch (error) {
      const twice = error instanceof CodeError ? error.twice : undefined
      if (!twice || !yielding.includes(twice) || !names.includes(twice)) throw error
      return codeWith(names.filter((name) => name !== twice))
    }
  }
  const code = codeWith(helpers)
  if (!main) throw new CodeError(NO_FUNCTION, undefined, 'read')
  const tooMuch = (what: string) => new CodeError(`${what} more than ${options.most / 1000} kB`, undefined, 'run')
  const refused = refusing({ ...REFUSED, ...refuse })
  const none = Host.fn(called('rolls', () => 0))
  const tooEarly = (name: string) =>
    fail(`${name}() is called outside of "export default function": only what that gives back counts`)
  const early = Host.fn(
    called('helped', ([helper]: readonly unknown[]) => {
      throw tooEarly(String(helper))
    }),
  )
  const notYet = Object.fromEntries(
    given.map((name) => [
      name,
      Host.fn(() => {
        throw fail(`${name} is there only while "export default function" runs`)
      }),
    ]),
  )
  return {
    constants: async (names, more) => {
      // The file runs also when it has none of them: it may fail before anything is asked.
      const known = names.filter((name) => constants.includes(name))
      const { value, cut } = await code(
        {
          ...refused,
          ...notYet,
          ...givenAs({
            asked: known,
            input: null,
            settings: undefined,
            more: undefined,
            roll: none,
            help: early,
          }),
        },
        more,
      )
      if (cut) throw tooMuch(`${known.join(' and ')} is`)
      return value as Record<string, unknown>
    },
    lineOf: (name, field) => code.lineOf(name, field),
    make: async (input, roll, { settings, more, help, globals = {}, ...limits } = {}) => {
      const rolls = Host.fn(
        called('rolls', ([name]: readonly unknown[]) => {
          if (typeof name === 'string' || typeof name === 'number') return roll(String(name))
          throw fail('the first thing dice take is a name of its own for each decision: dice.between("width", 6, 9)')
        }),
      )
      const helped = Host.fn(
        called('helped', ([helper, name, fields, stack]: readonly unknown[]) =>
          help?.(String(helper), name, fields, code.lineIn(String(stack))),
        ),
      )
      const { value, cut } = await code(
        {
          ...refused,
          ...globals,
          ...givenAs({ asked: null, input, settings, more, roll: rolls, help: helped }),
        },
        limits,
      )
      if (cut) throw tooMuch('it gives back')
      return value
    },
  }
}
