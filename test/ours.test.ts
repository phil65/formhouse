import { describe, expect, test } from 'bun:test'
import { generatorOf } from 'madmanscript'
import { checkProp, standardPiece, standardPieces, standardRooms, standardSuites } from '../src'
import { STOCK } from '../src/scenery/stock'
import { styleText } from '../src/scenery'
import { isOurs } from '../src/sandbox/ours'

const LIMITS = { timeout: 5000, most: 200_000 }
const files = async () => {
  const styles = STOCK.filter(({ level, name }) => level === 'style' && name !== 'fachwerk')
  const made = [...(await standardPieces()), ...(await standardRooms()), ...(await standardSuites())].map(
    ({ name, text }) => ({ name, text }),
  )
  return [...made, ...(await Promise.all(styles.map(async ({ name }) => ({ name, text: (await styleText(name))! }))))]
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
      expect(() => generatorOf(text, LIMITS), name).not.toThrow()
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

  test('a piece gives the same with and without trust', async () => {
    const { text } = (await standardPiece('armchair'))!
    const piece = await checkProp(text)
    expect(piece.parts?.length).toBeGreaterThan(0)
    expect(await checkProp(`${text} `)).toEqual(piece)
  })

  test('a changed copy is guarded like any other', async () => {
    const { text } = (await files())[0]!
    const slow = (call: string) => text.replace(/(export default function[^{]*\(.*\) \{)/, `$1 ${call};`)
    for (const call of ['"aaaa"["ma" + "tch"]("(a+)+$")', '"aaaa".split(new (/a/.constructor)("(a+)+$"))']) {
      expect(slow(call)).not.toBe(text)
      expect((await checkProp(slow(call))).problems[0]?.message).toMatch(
        /could take too long|not a function|is not a constructor/,
      )
    }
  })
})
