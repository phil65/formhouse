/* eslint-disable @typescript-eslint/no-explicit-any -- tool results have no fixed type */
import { describe, expect, test } from 'bun:test'
import example from './house.json'
import { runTool } from '../src/agent/script'
import {
  bringPatterns,
  isPattern,
  patternImage,
  patternProblem,
  patternsOf,
  svgColors,
  svgOf,
  svgProblem,
  tileOf,
} from '../src/house/pattern'
import type { House, PhotoMaterial } from '../src/house/schema'
import { HouseStore } from '../src/house/store'
import { checkHouse } from '../src/house/check'
import { packHouse, unpackHouse } from '../src/house/parcel'
import { validateHouse } from '../src/house/validate'
import { testHouse } from './house'

const TILE =
  '<svg viewBox="0 0 40 40"><rect width="40" height="40" fill="#f3ead8"/><circle cx="20" cy="20" r="6" fill="#4a6fa5"/></svg>'

test('an SVG of shapes is a pattern; what could load or run something is not', () => {
  expect(svgProblem(TILE)).toBeUndefined()
  expect(
    svgProblem('<svg viewBox="0 0 4 4"><use href="#a"/><path id="a" d="M0 0h4" fill="url(#g)"/></svg>'),
  ).toBeUndefined()
  const bad = [
    ['<svg><rect/></svg>', 'viewBox'],
    ['<div>no</div>', 'one <svg>'],
    ['<svg viewBox="0 0 4 4"><script>alert(1)</script></svg>', 'no <script>'],
    ['<svg viewBox="0 0 4 4" onload="x()"></svg>', 'event'],
    ['<svg viewBox="0 0 4 4"onload="x()"></svg>', 'event'],
    ['<svg viewBox="0 0 4 4"><image href="https://example.org/a.png"/></svg>', 'nothing from outside'],
    ['<svg viewBox="0 0 4 4"><rect fill="url(https://example.org/a)"/></svg>', 'url()'],
    ['<svg viewBox="0 0 4 4"><style>@import "x.css";</style></svg>', '@import'],
    ['<svg viewBox="0 0 4 4"><foreignObject/></svg>', 'foreignObject'],
    [`<svg viewBox="0 0 4 4">${'x'.repeat(100_001)}</svg>`, 'KB'],
  ] as const
  for (const [svg, word] of bad) expect(svgProblem(svg)).toContain(word)
})

test('the image of a pattern is drawn sharp and gives its SVG back', () => {
  const image = patternImage(TILE.replace('<svg ', '<svg width="10" '))
  expect(isPattern(image)).toBe(true)
  const svg = svgOf(image)
  expect(svg).toContain('width="1024" height="1024"')
  expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
  expect(svg).not.toContain('width="10"')
  expect(svg).toContain('<circle')
  expect(() => patternImage('<svg viewBox="0 0 0 4"></svg>')).toThrow('width and height')
})

function setup() {
  const store = new HouseStore({ original: example as unknown as House })
  const tool = runTool(store, {
    current: () => ({ view: 'outside' }),
    selected: () => null,
    show: () => {},
    capture: () => Promise.resolve('data:image/png;base64,AAAA'),
  })
  const run = async (code: string) => ((await tool.handler({ code })) as any[])[0].text as string
  return { store, run }
}

test('an <svg> in a comment before it is none', () => {
  const [noted, plain] = ['<!-- <svg> -->' + TILE, TILE].map((svg) => svgOf(patternImage(svg)))
  expect(noted).toBe(`<!-- <svg> -->${plain}`)
})

test('a program draws a pattern, uses it as a surface, reads it back and takes it away', async () => {
  const { store, run } = setup()
  const svg = JSON.stringify(TILE)
  const text = await run(
    `pattern("tapete-punkte", {svg: ${svg}, size: [0.5, 0.5]}); set("living", {walls: "tapete-punkte"})`,
  )
  expect(text).toContain('pattern "tapete-punkte" drawn')
  const material = store.house.materials['tapete-punkte']!
  expect(isPattern(material.image)).toBe(true)
  expect(material.size).toEqual([0.5, 0.5])
  expect(store.house.floors[0]!.rooms.find((r) => r.id === 'living')!.walls).toBe('tapete-punkte')
  expect(await run('return pattern("tapete-punkte")')).toContain('<circle')

  // One step to undo
  store.undo()
  expect(store.house.materials['tapete-punkte']).toBeUndefined()
  store.redo()
  expect(await run('pattern("tapete-punkte", null)')).toContain('pattern "tapete-punkte" gone')
  expect(store.house.materials['tapete-punkte']).toBeUndefined()
})

test('a bad SVG or a photo of the house is refused, and nothing changes', async () => {
  const { store, run } = setup()
  const before = store.house
  await expect(run(`pattern("x", {svg: '<svg viewBox="0 0 4 4"><script/></svg>'})`)).rejects.toThrow('no <script>')
  await expect(run('pattern("x", {svg: 3})')).rejects.toThrow('the svg is missing')
  await expect(run('pattern("has space", {svg: "<svg/>"})')).rejects.toThrow('letters, digits')
  expect(store.house).toBe(before)

  store.commit({ ...before, materials: { 'photo-1': { image: 'data:image/png;base64,AAAA', size: [1, 1] } } }, 'photo')
  await expect(run(`pattern("photo-1", {svg: ${JSON.stringify(TILE)}})`)).rejects.toThrow('photo of the real house')
})

test('a piece drawn with a pattern takes it to the workshop, into my furniture and into another house', async () => {
  const { bench, forBench, onBench } = await import('../src/house/workshop')
  const { Furniture, pieceOf } = await import('../src/house/furniture')
  const { applyOps } = await import('../src/house/edit')
  const { Memory } = await import('./memory')
  const { store, run } = setup()
  await run(
    `pattern("sonnenbild", {svg: ${JSON.stringify(TILE)}, size: [1.6, 1]}); add("custom", {name: "Sonnenbild", room: "living", against: "north", parts: [{name: "Bild", shape: "piece", piece: "picture", size: [1.6, 0.04, 1], accent: "sonnenbild"}]})`,
  )
  const object = store.house.objects.find((o) => o.name === 'Sonnenbild')!
  const piece = pieceOf(object, store.house)
  expect(Object.keys(piece.patterns!)).toEqual(['sonnenbild'])

  // On the bench it looks the same, and it comes back with it
  const onIt = bench(forBench(piece))
  expect(isPattern(onIt.materials.sonnenbild!.image)).toBe(true)
  expect('patterns' in onBench(onIt)!).toBe(false)
  const back = pieceOf(onBench(onIt)!, onIt)
  expect(back.patterns!.sonnenbild!.image).toBe(store.house.materials.sonnenbild!.image!)

  // Kept among my furniture
  const furniture = new Furniture(new Memory())
  const kept = furniture.add(back, 'Sonnenbild')
  expect(furniture.find(kept.id)!.patterns!.sonnenbild).toBeDefined()

  // In another house that has a pattern of that name already, it gets a number
  const other = structuredClone(store.house)
  other.objects = other.objects.filter((o) => o.id !== object.id)
  other.materials.sonnenbild = { image: patternImage(TILE.replace('#4a6fa5', '#aa3333')), size: [1, 1] }
  const { house } = applyOps(other, [
    { op: 'add', to: 'objects', item: { ...furniture.find(kept.id)!, id: undefined, position: [2, 2] } },
  ])
  const placed = house.objects.find((o) => o.name === 'Sonnenbild')!
  expect(placed.parts![0]!.accent).toBe('sonnenbild-2')
  expect(house.materials['sonnenbild-2']!.image).toBe(store.house.materials.sonnenbild!.image!)
  expect(house.materials.sonnenbild).toEqual(other.materials.sonnenbild!)
  expect('patterns' in placed).toBe(false)
})

test('a pattern that comes back in another size changes only the thing it comes with', () => {
  const image = patternImage(TILE)
  const house: House = { ...(example as unknown as House), materials: { dots: { image, size: [0.4, 0.4] } } }
  const thing = { surface: 'dots', parts: [{ surface: 'dots:#4a6fa5' }] } as Parameters<typeof bringPatterns>[2]
  expect(bringPatterns(house, { dots: { image, size: [0.4, 0.4] } }, thing).thing).toEqual(thing)
  const brought = bringPatterns(house, { dots: { image, size: [1, 1] } }, thing)
  expect(brought.thing).toEqual({ surface: 'dots-2', parts: [{ surface: 'dots-2:#4a6fa5' }] } as typeof thing)
  expect(brought.house.materials).toEqual({ dots: { image, size: [0.4, 0.4] }, 'dots-2': { image, size: [1, 1] } })
  const shiny = bringPatterns(house, { dots: { image, size: [0.4, 0.4], roughness: 0.1 } }, thing)
  expect(shiny.house.materials.dots).toEqual({ image, size: [0.4, 0.4] })
  expect(shiny.thing.surface).toBe('dots-2')
})

test('a photo of the house goes along with a piece, too', async () => {
  const { bench, forBench, onBench } = await import('../src/house/workshop')
  const { Furniture, pieceOf } = await import('../src/house/furniture')
  const { applyOps } = await import('../src/house/edit')
  const { Memory } = await import('./memory')
  const photo = (data: string): PhotoMaterial => ({ image: `data:image/png;base64,${btoa(data)}`, size: [1, 1] })
  const plain = example as unknown as House
  // Somebody else's house, from a file; one of its own photos has the name of a material.
  const materials = { 'photo-ab12': photo('portrait'), brick: { ...photo('x'), image: 'photos/1f/brick.jpg' } }
  const { house: received } = applyOps({ ...plain, materials }, [
    { op: 'add', to: 'objects', item: { id: 'p', type: 'picture', room: 'living', accent: 'photo-ab12' } },
    { op: 'add', to: 'objects', item: { id: 'q', type: 'armchair', position: [2, 2], surface: 'brick' } },
  ])
  const object = (house: House, id: string) => house.objects.find((o) => o.id === id)!
  const furniture = new Furniture(new Memory())
  const portrait = furniture.add(pieceOf(object(received, 'p'), received), 'Portrait')
  const cushion = furniture.add(pieceOf(object(received, 'q'), received), 'Cushion')
  expect(furniture.find(portrait.id)!.patterns).toEqual({ 'photo-ab12': materials['photo-ab12'] })

  // On the bench and back in its house
  const onIt = bench(forBench(portrait))
  expect(onIt.materials).toEqual({ 'photo-ab12': materials['photo-ab12'] })
  const back = applyOps(received, [{ op: 'set', id: 'p', item: { ...pieceOf(onBench(onIt)!, onIt) } }]).house
  expect(object(back, 'p').parts![0]!.accent).toBe('photo-ab12')
  expect(back.materials).toEqual(received.materials)
  // To draw anew there are only patterns
  expect(patternsOf(received, object(received, 'p'))).toEqual({})

  // In another house, also in one that has something else of the name
  const place = (house: House, type: string) => {
    const add = { op: 'add', to: 'objects', item: { id: 'new', type, position: [2, 3] } }
    const { house: next } = applyOps(house, [add], (ref) => furniture.find(ref))
    return [next, object(next, 'new')] as const
  }
  const [first, hung] = place(plain, portrait.id)
  expect(first.materials[hung.accent!]).toEqual(materials['photo-ab12'])
  const [second, numbered] = place({ ...plain, materials: { 'photo-ab12': photo('else') } }, portrait.id)
  expect(numbered.accent).toBe('photo-ab12-2')
  expect(second.materials['photo-ab12']).toEqual(photo('else'))
  // Its walls of brick stay as they are
  const [third, soft] = place(plain, cushion.id)
  expect(soft.surface).toBe('photo-brick')
  expect(third.materials).toEqual({ 'photo-brick': materials.brick })

  // Nothing that would be loaded from elsewhere
  for (const image of ['https://example.org/a.png', '//example.org/photos/a.png', 'data:text/html;base64,AAAA'])
    expect(bringPatterns(plain, { x: { image, size: [1, 1] } }, { surface: 'x' }).house.materials).toEqual({})
})

test('what loads or runs something is found however it is written, but a house that has it opens', () => {
  const box = (inside: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9">${inside}</svg>`
  const bad = [
    ['<rect style="fill:\\75rl(http://example.org/x.svg#a)"/>', 'url()'],
    ['<rect style="fill:\\000075 r\\l(http://example.org/x.svg#a)"/>', 'url()'],
    ['<rect fill="u&#114;l(http://example.org/x.svg#a)"/>', 'url()'],
    ['<rect fill="&#x0075;rl&lpar;http://example.org/x.svg#a)"/>', 'url()'],
    ['<rect style="/*url(#*/fill:url(http://example.org/x.svg#a)"/>', 'url()'],
    ['<rect style="fill:url(http://example.org/x.svg#a"/>', 'url()'],
    ['<style>@\\69mport "http://example.org/a.css";</style>', '@import'],
    ['<style>&#64;import "http://example.org/a.css";</style>', '@import'],
    [`<rect style="mask-image:image-set('http://example.org/a.png' 1x)"/>`, 'image-set()'],
    ['<s:script xmlns:s="http://www.w3.org/2000/svg">alert(1)</s:script>', 'no <s:script>'],
    ['<h:iframe xmlns:h="http://www.w3.org/1999/xhtml" />', 'no <h:iframe>'],
  ] as const
  for (const [inside, word] of bad) {
    expect(svgProblem(box(inside)), inside).toContain(word)
    const image = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(box(inside))}`
    const house = { ...testHouse('en'), materials: { odd: { image, size: [1, 1] as [number, number] } } }
    expect(validateHouse(house), inside).toEqual([])
    expect(unpackHouse(packHouse({ name: 'x', house, original: house })).house).toEqual(house)
    const about = checkHouse(house).filter(({ path }) => path[0] === 'materials')
    expect(about, inside).toMatchObject([{ severity: 'warning', path: ['materials', 'odd', 'image'] }])
    expect(about[0]!.message).toContain(word)
  }
  // Drawing programs write all of this.
  for (const fine of [
    '<style>.\\31 0,.a\\.b{fill:url(#g);marker:url(\'#m\')} text{font-family:"\\201C Arial"}</style>',
    '<rect style="fill:url(&quot;#g&quot;);stroke:url( &quot;#s&quot; )" sodipodi:docname="C:\\art\\75.svg"/>',
    '<text>&lt;script&gt; &#38; &amp;#117; C:\\Users\\rl</text><metadata><rdf:object xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/></metadata>',
    '<style><![CDATA[@media screen{.a{fill:red}} @font-face{src:local("Arial")}]]></style>',
  ])
    expect(patternProblem(patternImage(box(fine))), fine).toBeUndefined()
})

test('no pattern a file may have takes long to check', () => {
  const box = (inside: string, attributes = 'viewBox="0 0 9 9"') => `<svg ${attributes}>${inside}</svg>`
  const long = (text: string, length = 99_000) => text.repeat(length / text.length)
  const start = performance.now()
  for (const svg of [box(`url(${long(' ')}`), box(long('url('))]) {
    expect(svgProblem(svg)).toContain('url()')
    // Houses could always have it.
    expect(patternProblem(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)).toBeUndefined()
  }
  for (const text of ['&#0', '&#', '\\75 ', '\\', 'xmlns:', '<a:', 'image-set'])
    expect(svgProblem(box(long(text)))).toBeUndefined()
  expect(svgProblem(box(`url(${long(' ')}#a) url(${long(' ', 900)}x)`))).toContain('url()')
  expect(svgProblem(long('<!DOCTYPE ', 1_900_000), 2_000_000)).toContain('one <svg>')
  for (const width of [long('1'), `1${long(' ')}`, long('1', 45_000) + long(' ', 45_000)])
    expect(svgProblem(box('', `width="${width}!" height="1"`))).toContain('needs a viewBox')
  expect(svgColors(`${box(long('<a'))}<!--`)).toEqual([])
  expect(performance.now() - start).toBeLessThan(1000)
})

describe('as drawing programs write them', () => {
  test('an SVG from Inkscape, Illustrator or Figma is taken as it is', async () => {
    const sizes: Record<string, [number, number]> = {
      inkscape: [340.157, 113.386],
      illustrator: [300, 100],
      figma: [300, 100],
    }
    for (const [name, size] of Object.entries(sizes)) {
      const svg = await Bun.file(`${import.meta.dir}/svg/${name}.svg`).text()
      expect(svgProblem(svg), name).toBeUndefined()
      expect(tileOf(svg), name).toEqual(size)
      const drawn = svgOf(patternImage(svg))
      expect(patternProblem(patternImage(svg)), name).toBeUndefined()
      expect(drawn).not.toContain('DOCTYPE')
      expect(drawn.match(/viewBox=/g), name).toHaveLength(1)
      expect(drawn).toContain(` width="1024" height="341"`)
    }
  })

  test('without a viewBox width and height say what it shows', () => {
    const box = (attributes: string) => tileOf(`<svg ${attributes}><g/></svg>`)
    expect(box('width="20" height="10px"')).toEqual([20, 10])
    expect(box("height='1in' width='2.54cm'")).toEqual([96, 96])
    expect(box('width="25.4mm" height="72pt"')).toEqual([96, 96])
    expect(box('width="6pc" height=".5in" stroke-width="3"')).toEqual([96, 48])
    expect(box('width="9" height="9" viewBox="0 0 3 1"')).toEqual([3, 1])
    for (const none of [
      'width="100%" height="100%"',
      'width="20"',
      'width="2em" height="2em"',
      'width="0" height="5"',
      '',
    ])
      expect(svgProblem(`<svg ${none}><g/></svg>`), none).toContain('needs a viewBox, or a width and a height')
  })

  test('what loads or runs something stays refused', () => {
    const body = '<svg viewBox="0 0 1 1"><g/></svg>'
    const old = `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd" [\n<!ENTITY ns_svg "http://www.w3.org/2000/svg">\n]>${body}`
    expect(svgProblem(old)).toContain('no DOCTYPE with entities')
    expect(svgProblem(`<!DOCTYPE svg>${body}`)).toBeUndefined()
    const spoken = patternImage(`<!-- <!DOCTYPE svg> --><!DOCTYPE svg SYSTEM "svg11.dtd">${body}`)
    expect(svgOf(spoken)).toStartWith('<!-- <!DOCTYPE svg> --><svg')
    expect(svgProblem(`<!DOCTYPE html>${body}`)).toBe('it must be one <svg> element')
    expect(svgProblem(body.replace('<g/>', '<!DOCTYPE svg><g/>'))).toBe('it must be one <svg> element')
    expect(svgProblem(body.replace('<g/>', '<image href="logo.png"/>'))).toContain('nothing from outside')
    expect(svgProblem(body.replace('<g/>', '<style>@import "a.css";</style>'))).toContain('no @import')
    expect(svgProblem(body.replace('<g/>', '<foreignObject/>'))).toBe('no <foreignObject>')
    const long = performance.now()
    expect(svgProblem(`${' '.repeat(50_000)}<!DOCTYPE svg PUBLIC ${'"a" '.repeat(8000)}`)).toBeString()
    expect(performance.now() - long).toBeLessThan(500)
  })
})

test('bringPatterns distinguishes grain and relief, and checkHouse inspects relief.image', () => {
  const base = patternImage('<svg viewBox="0 0 4 4"><rect width="4" height="4" fill="#888"/></svg>')
  const bumpA = patternImage('<svg viewBox="0 0 4 4"><rect width="4" height="4" fill="#fff"/></svg>')
  const bumpB = patternImage('<svg viewBox="0 0 4 4"><circle cx="2" cy="2" r="1" fill="#fff"/></svg>')
  const house = {
    ...testHouse('en'),
    materials: {
      tile: { image: base, size: [1, 1] as [number, number], grain: false, relief: { image: bumpA, depth: 0.01 } },
    },
  }
  // Same look reuses name
  expect(
    bringPatterns(
      house,
      { tile: { image: base, size: [1, 1], relief: { image: bumpA, depth: 0.01 } } },
      { surface: 'tile' },
    ).thing.surface,
  ).toBe('tile')
  // Different grain gets a new name
  expect(
    bringPatterns(
      house,
      { tile: { image: base, size: [1, 1], grain: true, relief: { image: bumpA, depth: 0.01 } } },
      { surface: 'tile' },
    ).thing.surface,
  ).toBe('tile-2')
  // Different relief depth gets a new name
  expect(
    bringPatterns(
      house,
      { tile: { image: base, size: [1, 1], relief: { image: bumpA, depth: 0.02 } } },
      { surface: 'tile' },
    ).thing.surface,
  ).toBe('tile-2')
  // Different relief image gets a new name
  expect(
    bringPatterns(
      house,
      { tile: { image: base, size: [1, 1], relief: { image: bumpB, depth: 0.01 } } },
      { surface: 'tile' },
    ).thing.surface,
  ).toBe('tile-2')

  // Disguised external reference in relief.image is reported by checkHouse()
  const badRelief = `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect style="fill:\\75rl(http://example.org/x.svg#a)"/></svg>')}`
  const sneaky = {
    ...testHouse('en'),
    materials: { odd: { image: base, size: [1, 1] as [number, number], relief: { image: badRelief, depth: 0.01 } } },
  }
  const warnings = checkHouse(sneaky).filter(({ path }) => path[0] === 'materials')
  expect(warnings).toMatchObject([{ severity: 'warning', path: ['materials', 'odd', 'relief'] }])
  expect(warnings[0]!.message).toContain('url()')
})
