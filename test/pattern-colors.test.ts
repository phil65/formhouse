import { expect, test } from 'bun:test'
import { colorKey, elementColor, recolor, recolorElement, svgColors } from '../src/house/pattern'

const SVG = `<svg viewBox="0 0 40 40"><rect data-name="Hintergrund" width="40" height="40" fill="#F3EAD8"/><g data-name="Blüten" fill="#d9773a"><circle cx="10" cy="10" r="4"/><circle cx="30" cy="30" r="4" fill="#d9773a"/></g><path data-name="Ranke" d="M0 20h40" stroke="#6f8f4e" fill="none"/><rect x="2" y="2" width="3" height="3" style="fill:#f3ead8;opacity:.5"/></svg>`

test('the colors of a pattern, with the names of what has them', () => {
  expect(colorKey('#ABC')).toBe('#aabbcc')
  expect(colorKey('none')).toBeUndefined()
  expect(colorKey('url(#g)')).toBeUndefined()
  const groups = svgColors(SVG)
  expect(groups.map((g) => g.color)).toEqual(['#f3ead8', '#d9773a', '#6f8f4e'])
  expect(groups[0]).toEqual({ color: '#f3ead8', names: ['Hintergrund'], elements: [0, 5] })
  expect(groups[1]!.names).toEqual(['Blüten'])
  expect(groups[2]!.names).toEqual(['Ranke'])
})

test('a color changes everywhere, written in any way', () => {
  const svg = recolor(SVG, '#f3ead8', '#204060')
  expect(svg).not.toContain('F3EAD8')
  expect(svg).toContain('fill="#204060"')
  expect(svg).toContain('fill:#204060')
  expect(svgColors(svg)[0]!.color).toBe('#204060')
})

test('no color is not one that could change', () => {
  const svg = '<svg viewBox="0 0 10 10"><rect fill="none" stroke="url(#g)"/></svg>'
  for (const from of ['none', 'transparent', '', 'url(#g)']) expect(recolor(svg, from, '#f00')).toBe(svg)
})

test('one element gets a color of its own', () => {
  // The first circle has its fill from the group: it gets its own
  expect(elementColor(SVG, 2)).toBe('#d9773a')
  const one = recolorElement(SVG, 2, '#123456')
  expect(one).toContain('<circle cx="10" cy="10" r="4" fill="#123456"/>')
  expect(elementColor(one, 3)).toBe('#d9773a')
  // A line has only a stroke
  expect(recolorElement(SVG, 4, '#ff0000')).toContain('stroke="#ff0000" fill="none"')
  // A fill in the style gives way
  expect(recolorElement(SVG, 5, '#000000')).toContain('style="opacity:.5" fill="#000000"/>')
})

test('what is commented out is no element', () => {
  const svg = SVG.replace('<g', '<!-- <rect data-name="Alt" fill="#111"/> --><g')
  expect(svgColors(svg)).toEqual(svgColors(SVG))
  expect(recolorElement(svg, 2, '#123456')).toContain(
    '--><g data-name="Blüten" fill="#d9773a"><circle cx="10" cy="10" r="4" fill="#123456"/>',
  )
})
