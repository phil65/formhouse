import { describe, expect, test } from 'bun:test'
import { Runtime } from 'psychoscript'
import { standardPieces, standardRooms, standardSuites } from '../src'
import { STOCK } from '../src/scenery/stock'
import { styleText } from '../src/scenery'
import { generatorOf } from '../src/sandbox/generator'
import { isOurs, ours } from '../src/sandbox/ours'
import { mostSteps } from '../src/sandbox/regexes'

const LIMITS = { timeout: 5000, most: 200_000 }
const files = async () => {
  const styles = STOCK.filter(({ level, name }) => level === 'style' && name !== 'fachwerk')
  const made = [...(await standardPieces()), ...(await standardRooms()), ...(await standardSuites())].map(
    ({ name, text }) => ({ name, text }),
  )
  return [...made, ...(await Promise.all(styles.map(async ({ name }) => ({ name, text: (await styleText(name))! }))))]
}
const runs = (text: string) =>
  generatorOf(text, LIMITS)
    .make({}, () => 0.37)
    .catch((error: Error) => error.message)

/** Regular expressions between slashes, anywhere in a program. */
function expressionsIn(node: unknown): { pattern: string; flags: string }[] {
  if (typeof node !== 'object' || node === null) return []
  const { regex } = node as { regex?: { pattern: string; flags: string } }
  return [...(regex ? [regex] : []), ...Object.values(node).flatMap(expressionsIn)]
}

/** What can make an expression of a text, or hides which method is meant: `text.search(…)`, `text['match']`, `text['ma' + 'tch']`. */
const MAKES =
  /\bRegExp\b|\.(match|matchAll|search|constructor)\b|["'`](match|matchAll|search|constructor)["'`]|\w\[\s*(["'`])[^\]]*\3\s*\+|\bimport\s*\(/

describe('files that come along', () => {
  test('that made an expression in a roundabout way would be noticed', () => {
    for (const text of ['a.search(b)', 'a["match"](b)', "a['ma' + 'tch'](b)", '/a/.constructor(b)', 'import("RegExp")'])
      expect(text).toMatch(MAKES)
  })

  test('need no guard: no expression of theirs can take long, and none comes from a text', async () => {
    const all = await files()
    expect(all.length).toBeGreaterThan(150)
    for (const { name, text } of all) {
      const read = Runtime.make({ typescript: true }).compile(text.replaceAll(/^export (default )?/gm, ''))
      if (!read.ok) throw new Error(`${name}: ${read.error.message}`)
      for (const { pattern, flags } of expressionsIn(read.value.ast))
        expect(mostSteps(pattern, flags, 1e5), `${name}: /${pattern}/`).toBeLessThan(1e8)
      const makes = MAKES.exec(text)?.[0]
      expect(makes, `${name} makes an expression by itself: give it back its guard`).toBeUndefined()
      expect(text, name).not.toContain('localeCompare')
    }
  })

  test('are known by every letter, not by name', async () => {
    for (const { name, text } of await files()) {
      expect(isOurs(text), name).toBe(true)
      expect(isOurs(`${text} `), name).toBe(false)
    }
  })

  test('a changed copy is guarded like any other', async () => {
    const { text } = (await files())[0]!
    const slow = (call: string) => text.replace(/(export default function[^{]*\(.*\) \{)/, `$1 ${call};`)
    for (const call of ['"aaaa"["ma" + "tch"]("(a+)+$")', '"aaaa".split(new (/a/.constructor)("(a+)+$"))']) {
      expect(slow(call)).not.toBe(text)
      expect(await runs(slow(call))).toMatch(/could take too long|not a function|is not a constructor/)
    }
  })
})

/** Each text runs as one of a stranger and, a blank longer, as one of ours: what comes of it must be the same. */
describe('Math is the same for files of ours', () => {
  const both = async (body: string) => {
    const text = `export default function f(where, dice) {\n${body}\n}`
    const known = ours(`${text} `)
    const [theirs, own] = [await runs(text), await runs(known)]
    expect(own, body).toEqual(theirs)
    return own
  }
  const names = Object.getOwnPropertyNames(Math).filter((name) => typeof Math[name as 'sin'] === 'function')
  const given =
    '|0|-0|NaN|-Infinity|0.3|-0.7|2.5|1000|1234567.891|1e-13|"3"|"x"|null|undefined|true|[]|[3]|{}|{ valueOf() { return 0.4 } }|1n|Symbol.iterator|1, 2|3, -4, 12|0.5, "2"|-0, 0|...[1, 5, 3]|...Array.from({ length: 5000 }, (_, i) => i)'

  test('for anything it can be given', async () => {
    const calls = given.split('|').map((one) => `() => name(${one})`)
    const body = (name: string) => `const name = Math.${name}; return [${calls.join(', ')}].map((call) => {
      try { const n = call(); return Object.is(n, -0) ? "-0" : typeof n + String(n) } catch (e) { return e.name + e.message } })`
    for (const name of names) {
      const found = (await both(body(name))) as string[]
      expect(found).toHaveLength(calls.length)
    }
  })

  test('when it is looked at, changed and refused', async () => {
    for (const body of [
      'return [Object.keys(Math), Object.getOwnPropertyNames(Math), JSON.stringify(Math), typeof Math]',
      'return Object.getOwnPropertyNames(Math).map((n) => { const d = Object.getOwnPropertyDescriptor(Math, n); return [n, String(d.value), d.value.name, d.value.length, d.writable, d.enumerable, d.configurable] })',
      'Math.floor = () => 0; return [Math.floor(3.7), dice.pick("a", [1, 2, 3]), dice.whole("b", 1, 6)]',
      'Math.PI = 3',
      'Math = 3',
      'const Math = { sin: () => 4 }; return Math.sin(1)',
      'return [1, 2, 3].map(Math.sin)',
      'const { sin, PI } = Math; return [sin(1), PI]',
      '\n\nreturn Math.random()',
      '\nreturn Math.foo(1)',
      'return Date.now()',
    ])
      await both(body)
  })

  test('one of ours leaves nothing behind for the next', async () => {
    await both('Math.sin = () => 7; Math.own = 1; return Math.sin(1)')
    expect(await both('return [Math.sin(1), Math.own]')).toEqual([0.841470984808, null])
  })
})
