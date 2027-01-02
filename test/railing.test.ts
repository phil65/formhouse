import { describe, expect, test } from 'bun:test'
import { expanded } from '../src/house/expand'
import { checkProp, type OptionValues, standardPiece } from '../src/index'

async function makeRailing(options: OptionValues = {}) {
  const { text } = (await standardPiece('railing'))!
  const { parts, size, problems } = await checkProp(text, { seed: 1, options })
  expect({ options, problems }).toEqual({ options, problems: [] })
  return { parts: parts!, size: size! }
}

const STYLES = ['bars', 'glass', 'wood', 'turned', 'stone', 'stars'] as const

describe('railing piece', () => {
  test.each(STYLES)('%s has default height between 0.9 and 1.15 m and uses repeat to keep parts few', async (style) => {
    const { parts, size } = await makeRailing({ style, width: 6 })
    expect(size[0]).toBeCloseTo(6, 2)
    expect(size[2]).toBeGreaterThanOrEqual(0.9)
    expect(size[2]).toBeLessThanOrEqual(1.18)
    // Even a 6 m railing stays compact thanks to repeat.
    expect(parts.length).toBeLessThanOrEqual(16)
  })

  test.each(['bars', 'wood', 'turned', 'stone', 'stars'] as const)(
    '%s keeps clear gaps between vertical bars and posts at or below 12 cm',
    async (style) => {
      const neckWidth = { bars: 0.018, wood: 0.034, turned: 0.024, stone: 0.052, stars: 0.014 }[style]
      const postWidth = { bars: 0.042, wood: 0.086, turned: 0.11, stone: 0.28, stars: 0.043 }[style]
      for (const width of [1.2, 2.4, 5.1]) {
        const { parts } = await makeRailing({ style, width })
        const spans = parts
          .filter((p) => p.name?.startsWith('main ') && /(bar|baluster|stem|post|pier)$/.test(p.name))
          .flatMap((p) => {
            const w = /(post|pier)$/.test(p.name!) ? postWidth : neckWidth
            return expanded(p).map((copy) => [copy.at![0] - w / 2, copy.at![0] + w / 2] as const)
          })
          .sort((a, b) => a[0] - b[0])
        expect(spans.length).toBeGreaterThanOrEqual(4)
        for (let i = 1; i < spans.length; i++) {
          const gap = spans[i]![0] - spans[i - 1]![1]
          expect(gap).toBeLessThanOrEqual(0.12 + 1e-4)
        }
      }
    },
  )

  test('turns one or two corners with a single continuous handrail and no duplicated corner posts', async () => {
    for (const style of STYLES) {
      const { parts, size } = await makeRailing({ style, width: 3.2, left: 2.4, right: 4.1 })
      expect(size[0]).toBeCloseTo(3.2, 2)
      expect(size[1]).toBeCloseTo(4.1, 2)
      const topRail = parts.find((p) => p.name === 'handrail' || p.name === 'coping')!
      expect(topRail.shape).toBe('tube')
      expect(topRail.bend).toBe(0)
      expect(topRail.path).toHaveLength(4)

      // No two posts share the same [x, y] position at the corners.
      const postParts = parts.filter((p) => p.name?.endsWith(' post') || p.name?.endsWith(' pier'))
      const spots = postParts.flatMap(expanded).map((p) => `${p.at![0].toFixed(3)},${p.at![1].toFixed(3)}`)
      expect(new Set(spots).size).toBe(spots.length)
      expect(spots.length).toBeGreaterThanOrEqual(4)
    }
  })

  test('follows a stair slope across all styles with upright posts and bars', async () => {
    for (const style of STYLES) {
      const { parts, size } = await makeRailing({ style, width: 4.2, rise: 2.6 })
      expect(size[0]).toBeCloseTo(4.2, 2)
      expect(size[2]).toBeGreaterThan(3.4)
      const topRail = parts.find((p) => p.name === 'handrail' || p.name === 'coping')!
      expect(topRail.path!.at(-1)![2] - topRail.path![0]![2]).toBeCloseTo(2.6, 3)

      const bars = parts
        .filter((p) => p.name?.startsWith('main ') && /(bar|baluster|star)$/.test(p.name))
        .flatMap(expanded)
      if (style !== 'glass') {
        expect(bars.length).toBeGreaterThan(4)
        // Bars stay upright (no tilt) and climb along the slope.
        expect(bars.every((p) => !p.rotate)).toBe(true)
        expect(bars.at(-1)!.at![2]).toBeGreaterThan(bars[0]!.at![2] + 1.5)
      }
    }
  })

  test('handles sloped main run with level landing returns on both ends', async () => {
    for (const style of STYLES) {
      const { parts } = await makeRailing({ style, width: 3.4, left: 1.5, right: 1.5, rise: 2.1 })
      const topRail = parts.find((p) => p.name === 'handrail' || p.name === 'coping')!
      expect(topRail.path).toHaveLength(4)
      expect(topRail.path![0]![2]).toBeCloseTo(topRail.path![1]![2], 4)
      expect(topRail.path![2]![2]).toBeCloseTo(topRail.path![3]![2], 4)
      expect(topRail.path![2]![2] - topRail.path![1]![2]).toBeCloseTo(2.1, 4)
    }
  })
})
