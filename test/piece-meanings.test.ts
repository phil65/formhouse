import { expect, test } from 'bun:test'
import { checkProp, STANDARD_PIECES, standardPiece } from '../src/index'
import { pieceSuggestions } from '../src/sandbox/options'
import { visible } from './visible'

test.each(Object.keys(STANDARD_PIECES))('%s changes what its options say they change', async (name) => {
  const { text, options } = (await standardPiece(name))!
  const usual = await checkProp(text, { seed: 1 })
  for (const [key, option] of Object.entries(options.properties)) {
    if (!option.means) continue
    const make = async (value: string) => {
      const result = await checkProp(text, { seed: 1, options: { [key]: value } })
      expect(result.problems).toEqual([])
      return result.parts!
    }
    if (option.means === 'color') {
      const parts = await make('#ed1529')
      const before = new Map(usual.parts!.map((part) => [part.name, part.surface]))
      const changed = new Set(
        parts.filter((p) => p.surface !== before.get(p.name) && p.surface?.includes('#ed1529')).map((p) => p.name),
      )
      const seen = visible(parts)
      const red = seen.filter((part) => changed.has(part)).length
      expect(
        red / seen.length,
        `${name}.${key} colors ${red} of ${seen.length} visible samples`,
      ).toBeGreaterThanOrEqual(0.2)
    } else {
      const choices = pieceSuggestions(option)
      if (!choices.length) throw new Error(`${name}.${key} needs a list of texts`)
      const results = new Set<string>()
      for (const value of choices) results.add(JSON.stringify(await make(value)))
      expect(results.size, `${name}.${key}`).toBe(choices.length)
    }
  }
})
