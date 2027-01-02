/**
 * Patterns the agent draws itself (wallpaper, tiles, a rug, a sign): an SVG in the house's `materials`, as a data URL
 * like a photo, so the house file carries it. Pictures are only drawn as images, which run no scripts and load
 * nothing; the checks here keep the files clean all the same.
 */

import type { House, PhotoMaterial } from './schema.js'
import { isRecord, type Shape, SHAPES, surface } from './shapes.js'

const PREFIX = 'data:image/svg+xml;charset=utf-8,'
/** Of the SVG text. */
export const LONGEST_SVG = 100_000
/** The same of an SVG that lies in a file of its own: the house doesn't carry it. */
export const LARGEST_SVG_FILE = 2_000_000
/** Pixels of the longer side when it is drawn into a texture. */
const PIXELS = 1024

export const isPattern = (image: string | undefined): boolean => image?.startsWith(PREFIX) ?? false

/** What is in the image itself, or in the memory of the page; everything else is a name. */
export const isAddress = (image: string): boolean => /^(data|blob):/i.test(image)

/** The name of a file, wherever it is relative to; nothing that leads to another place on the web. */
export const isFileName = (image: string): boolean =>
  // Browsers leave out tabs and line breaks in an address, and read "\" as "/".
  // oxlint-disable-next-line no-control-regex
  image !== '' && !/^\s|[\\\x00-\x1f]|^\/\/|^[a-z][a-z\d+.-]*:/i.test(image)

/** The SVG of a pattern's image. */
export const svgOf = (image: string): string => decodeURIComponent(image.slice(PREFIX.length))

/** What is wrong with the image of a pattern, or undefined: what houses were never allowed to have. */
export function patternProblem(image: string): string | undefined {
  try {
    return plainProblem(svgOf(image), LONGEST_SVG)
  } catch {
    return 'its image is broken: not a valid data URL'
  }
}

/** What `svgProblem` finds in a pattern beyond that. As a picture it is harmless, and the house opens. */
export function disguisedIn(image: string): string | undefined {
  return isPattern(image) && !patternProblem(image) ? disguisedProblem(svgOf(image)) : undefined
}

/**
 * Up to the attributes of the <svg>, past what drawing programs write before it: an XML declaration, a DOCTYPE that only
 * says where SVG is defined, comments. A comment ends at the first "-->": with several ways to split them, a row of
 * comments takes forever.
 */
const ROOT =
  /^((?:\s|<\?xml[^>]*\?>|<!--(?:(?!-->)[\s\S])*-->|<!DOCTYPE\s+svg(?:\s+(?:PUBLIC|SYSTEM)(?:\s+(?:"[^"<>[]*"|'[^'<>[]*'))+)?\s*>)*)<svg\b([^>]*)>/i
/** Pixels in a unit of length. */
const UNITS: Record<string, number> = {
  '': 1,
  px: 1,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  pt: 96 / 72,
  pc: 16,
}

const attribute = (attributes: string, name: string): string | undefined =>
  new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')
    .exec(attributes)
    ?.slice(1)
    .find((one) => one !== undefined)

/** The viewBox of an <svg>, or the one that follows from its width and height. */
function boxOf(attributes: string): string | undefined {
  const box = attribute(attributes, 'viewBox')
  if (box?.trim()) return box.trim()
  const [width, height] = ['width', 'height'].map((side) => {
    const [, number, unit = ''] =
      /^((?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)\s*([a-z]*)$/i.exec(attribute(attributes, side)?.trim() ?? '') ?? []
    const pixels = Number(number) * (Object.hasOwn(UNITS, unit.toLowerCase()) ? UNITS[unit.toLowerCase()]! : NaN)
    return Math.round(pixels * 1000) / 1000
  })
  return width! > 0 && height! > 0 ? `0 0 ${width} ${height}` : undefined
}

/** What is wrong with an SVG for a pattern, or undefined. */
export const svgProblem = (svg: string, longest = LONGEST_SVG): string | undefined =>
  plainProblem(svg, longest) ?? disguisedProblem(svg)

/**
 * What is wrong with an SVG as it is written. The files of others pass through here at every change of a house, so no
 * expression may have several ways to take the same text: else a small file takes minutes.
 */
function plainProblem(svg: string, longest: number): string | undefined {
  if (svg.length > longest) return `at most ${longest / 1000} KB of SVG`
  if (/<!ENTITY|<!DOCTYPE[^<>[]*\[/i.test(svg)) return 'no DOCTYPE with entities: save it as plain SVG'
  const root = ROOT.exec(svg)
  if (!root || !/<\/svg>\s*$/i.test(svg) || /<!DOCTYPE/i.test(svg.slice(root[0].length)))
    return 'it must be one <svg> element'
  if (!boxOf(root[2]!)) return 'the <svg> needs a viewBox, or a width and a height (px, mm, cm, in, pt)'
  const banned = /<\s*(script|foreignObject|iframe|object|embed|audio|video)\b/i.exec(svg)
  if (banned) return `no <${banned[1]}>`
  if (/[\s"'/]on[a-z]+\s*=/i.test(svg)) return 'no event attributes (onload, onclick …)'
  for (const [, link] of svg.matchAll(/(?:href|src)\s*=\s*["']([^"']*)["']/gi)) {
    if (!link!.startsWith('#') && !/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(link!)) {
      return 'links only to ids in the same SVG ("#name"): nothing from outside'
    }
  }
  for (const [, inside, end] of svg.matchAll(/url\(([^)]*)(\)?)/gi)) {
    if (
      end &&
      !inside!
        .replace(/["']|&quot;|&apos;/g, '')
        .trim()
        .startsWith('#')
    )
      return 'url() only to ids in the same SVG ("#name")'
  }
  if (/@import|javascript:/i.test(svg)) return 'no @import or javascript:'
  return undefined
}

const MARKS: Record<string, string> = { quot: '"', apos: "'", lpar: '(', num: '#', commat: '@', colon: ':', bsol: '\\' }
const character = (code: number) => (code <= 0x10ffff ? String.fromCodePoint(code) : '\uFFFD')

/** The text a browser reads: `&#117;` and `&lpar;` are characters, and so is `\75` in a style. */
const withoutReferences = (svg: string) =>
  svg.replace(
    /&(?:#x0*([\da-f]{1,6})|#0*(\d{1,7})|(quot|apos|lpar|num|commat|colon|bsol));?/gi,
    (whole, hex, dec, name) => (name ? (MARKS[name] ?? whole) : character(hex ? parseInt(hex, 16) : Number(dec))),
  )
const withoutEscapes = (style: string) =>
  style.replace(/\\(?:([\da-f]{1,6})(?:\r\n|\s)?|([^]))/gi, (_, hex, plain) =>
    hex ? character(parseInt(hex, 16)) : plain,
  )

/** The same as a browser reads it: what loads or runs something in a page although it is written differently. */
function disguisedProblem(svg: string): string | undefined {
  const text = withoutReferences(svg)
  // `<s:script>` is a script when s stands for SVG or HTML; other programs have elements of their own called "object".
  const spaces = text.matchAll(/xmlns:([^\s=:]+)\s*=\s*["']\s*http:\/\/www\.w3\.org\/(?:2000\/svg|1999\/xhtml)/g)
  const drawing = new Set([...spaces].map(([, prefix]) => prefix))
  for (const [, prefix, name] of svg.matchAll(
    /<([^\s<>:/]+):(script|foreignObject|iframe|object|embed|audio|video)\b/gi,
  )) {
    if (drawing.has(prefix)) return `no <${prefix}:${name}>`
  }
  const styles = withoutEscapes(text)
  if (/url\(\s*(?!\s|["']?\s*#)/i.test(styles)) return 'url() only to ids in the same SVG ("#name")'
  if (/image-set\(/i.test(styles)) return 'no image-set()'
  if (/@import|javascript:/i.test(styles)) return 'no @import or javascript:'
  return undefined
}

/** Width and height of what an SVG shows, in its own units. */
export function tileOf(svg: string): [number, number] {
  const box = (boxOf(ROOT.exec(svg)?.[2] ?? '') ?? '').split(/[\s,]+/).map(Number)
  return [box[2] ?? 0, box[3] ?? 0]
}

/** The image of a pattern: the SVG with a size in pixels, so that it is drawn sharp, as a data URL. */
export function patternImage(svg: string, longest = LONGEST_SVG): string {
  const problem = svgProblem(svg, longest)
  if (problem) throw new Error(problem)
  const [head, before = '', attributes = ''] = ROOT.exec(svg)!
  const [width, height] = tileOf(svg)
  if (!(width > 0 && height > 0)) throw new Error('the viewBox must be "x y width height" with a width and height')
  const scale = PIXELS / Math.max(width, height)
  const box = attribute(attributes, 'viewBox')?.trim() ? '' : ` viewBox="${boxOf(attributes)}"`
  const sized = attributes
    .replace(/\s(width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
    .concat(`${box} width="${Math.round(width * scale)}" height="${Math.round(height * scale)}"`)
  const namespaced = /\bxmlns\s*=/.test(sized) ? sized : `${sized} xmlns="http://www.w3.org/2000/svg"`
  // One in a comment is no DOCTYPE.
  const start = before.replace(/(<!--[\s\S]*?-->)|<!DOCTYPE[^>]*>/gi, (_, comment?: string) => comment ?? '')
  return PREFIX + encodeURIComponent(`${start}<svg${namespaced}>${svg.slice(head.length)}`.trim())
}

/** The names of the materials a thing's looks use: its surface, its accent and those of its parts. */
export function materialNames(thing: {
  surface?: string
  accent?: string
  parts?: { surface?: string; accent?: string }[]
}): string[] {
  const surfaces = [thing.surface, thing.accent, ...(thing.parts ?? []).flatMap((p) => [p.surface, p.accent])]
  return [...new Set(surfaces.flatMap((s) => (typeof s === 'string' ? [s.split(':')[0]!.trim()] : [])))]
}

/** A photo as data, or a file by its name: nothing that loads something from elsewhere. */
const isPhoto = (image: string): boolean =>
  /^data:image\/(jpeg|png|webp|gif|avif);base64,[a-z0-9+/=]+$/i.test(image) || isFileName(image)

/** Whether a house may have it as a material of that name: a pattern or a photo, with all its fields right. */
export function isMaterial(name: string, material: unknown): material is PhotoMaterial {
  if (surface(name) || name.includes(':') || !isRecord(material)) return false
  const shape: Shape = SHAPES.material
  if (Object.keys(material).some((key) => !Object.hasOwn(shape, key))) return false
  for (const [key, rule] of Object.entries(shape)) {
    const value = material[key]
    if (typeof rule === 'function' ? rule(value) : value !== undefined && rule.optional(value)) return false
  }
  const { image, relief } = material as unknown as PhotoMaterial
  const isDrawn = (one: string) => isPattern(one) && !patternProblem(one)
  return (isDrawn(image) || isPhoto(image)) && (!relief || isDrawn(relief.image))
}

/** The patterns and photos of a house that a thing uses, also named ones: they go with it wherever it goes. */
export function picturesOf(house: House, thing: Parameters<typeof materialNames>[0]): Record<string, PhotoMaterial> {
  return Object.fromEntries(
    materialNames(thing).flatMap((name) => {
      const material = Object.hasOwn(house.materials, name) ? house.materials[name] : undefined
      return material?.image !== undefined && (isPattern(material.image) || isPhoto(material.image))
        ? [[name, material]]
        : []
    }),
  )
}

/** Only the patterns, which can be drawn anew. */
export const patternsOf = (...of: Parameters<typeof picturesOf>): Record<string, PhotoMaterial> =>
  Object.fromEntries(Object.entries(picturesOf(...of)).filter(([, { image }]) => isPattern(image)))

const sameRelief = (a: PhotoMaterial['relief'], b: PhotoMaterial['relief']) =>
  a === b || (!!a && !!b && a.image === b.image && a.depth === b.depth)

/** Whether two materials look the same: the picture, the size of a tile, the shine, the grain and the relief. */
const sameLook = (a: House['materials'][string], b: House['materials'][string]) =>
  a.image !== undefined &&
  b.image !== undefined &&
  a.image === b.image &&
  String(a.size) === String(b.size) &&
  a.roughness === b.roughness &&
  Boolean(a.grain) === Boolean(b.grain) &&
  sameRelief(a.relief, b.relief)

/**
 * A house with the patterns and photos a thing brings along. A name that the house has for something else (another
 * pattern, the same in another size) gets a number, and the thing is changed to match; what is wrong is left out.
 */
export function bringPatterns<T extends Parameters<typeof materialNames>[0]>(
  house: House,
  patterns: unknown,
  thing: T,
): { house: House; thing: T } {
  if (!patterns || typeof patterns !== 'object') return { house, thing }
  const materials = { ...house.materials }
  const renamed = new Map<string, string>()
  for (const [name, material] of Object.entries(patterns)) {
    if (!isMaterial(name, material)) continue
    const known = materials[name]
    // A house may call a photo "brick"; in another one that is the brick of all its walls.
    const photo = isPhoto(material.image) && !name.startsWith('photo-') && !(known && sameLook(known, material))
    const wanted = photo ? `photo-${name}` : name
    let free = wanted
    // Other things in the house keep the look theirs has.
    for (let n = 2; materials[free] && !sameLook(materials[free]!, material); n++) free = `${wanted}-${n}`
    materials[free] = structuredClone(material)
    if (free !== name) renamed.set(name, free)
  }
  if (!renamed.size) return { house: { ...house, materials }, thing }
  const rename = (surface: unknown) => {
    if (typeof surface !== 'string') return surface
    const [name = '', ...tint] = surface.split(':')
    const to = renamed.get(name.trim())
    return to ? [to, ...tint].join(':') : surface
  }
  const copy = structuredClone(thing) as T & Record<string, unknown>
  for (const one of [copy, ...((copy.parts ?? []) as Record<string, unknown>[])]) {
    for (const key of ['surface', 'accent']) if (one[key] !== undefined) one[key] = rename(one[key])
  }
  return { house: { ...house, materials }, thing: copy }
}

/**
 * A house with one of the person's own patterns as it looks now, and its name there: a number behind its id when the
 * house has an earlier look of it, or something else, under that.
 */
export function bringOwn(house: House, { id, material }: { id: string; material: PhotoMaterial }) {
  const brought = bringPatterns(house, { [id]: material }, { surface: id })
  return { house: brought.house, name: brought.thing.surface }
}

/** Which of the person's own patterns a material of a house is; `now`: it also looks like it does now. */
export function ownOf<T extends { id: string; material: PhotoMaterial }>(
  house: House,
  name: string,
  list: T[],
): { own: T; now: boolean } | undefined {
  const material = house.materials[name]
  if (!material) return undefined
  const same = list.find((one) => named(one.id, name) && sameLook(one.material, material))
  const own = same ?? list.find(({ id }) => id === name) ?? list.find(({ id }) => named(id, name))
  return own && { own, now: same !== undefined }
}
const named = (id: string, name: string) =>
  name === id || (name.startsWith(`${id}-`) && /^\d+$/.test(name.slice(id.length + 1)))

// ---------------------------------------------------------------- colors of a pattern, without a DOM

/** One color of a pattern, with the names of what has it ("blossoms") and the elements, by their number. */
export interface ColorGroup {
  color: string
  names: string[]
  elements: number[]
}

interface Tag {
  /** Number in the order of the opening tags, the <svg> itself not counted (it is -1). */
  index: number
  start: number
  end: number
  attributes: string
  name: string | undefined
  /** Fill and stroke it has itself or from a group around it. */
  fill: string | undefined
  stroke: string | undefined
}

const PAINTED = /\b(fill|stroke|stop-color)\s*=\s*(["'])([^"']*)\2/gi
const STYLED = /\b(fill|stroke|stop-color)\s*:\s*([^;"'!]+)/gi

/** A color as one writes it: #abc and #AABBCC alike, names in lower case; none and gradients are not colors. */
export function colorKey(value: string): string | undefined {
  const text = value.trim().toLowerCase()
  if (!text || text === 'none' || text === 'transparent' || text.startsWith('url(') || text === 'currentcolor')
    return undefined
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(text)
  return short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : text
}

type Paint = 'fill' | 'stroke' | 'stop-color'
const PAINTS: Paint[] = ['fill', 'stroke', 'stop-color']

/** An attribute, from the beginning of its name: what is written in the value of another one is none. */
const ATTRIBUTE = /(?<=^|[\s"'])([^\s="']+)\s*=\s*("[^"]*"|'[^']*')/g

const withoutComments = (style: string) => style.replace(/\/\*[^]*?(?:\*\/|$)/g, '')
/** What a style says, one by one: `fill:red`. The ";" of an entity like &quot; ends none. */
const declarations = (style: string) => withoutComments(style).match(/(?:&#?\w+;|[^;])+/g) ?? []
/** What one of them says about a paint. */
const declared = (declaration: string, paint: Paint) => {
  const [name, ...value] = declaration.split(':')
  return name!.trim().toLowerCase() === paint ? value.join(':').trim() : undefined
}
const IMPORTANT = /!\s*important$/i

/** A paint that an element has itself, as it is drawn: the style wins over the attribute, and in it the last one. */
function paintOf(attributes: string, paint: Paint): string | undefined {
  const all = [...attributes.matchAll(ATTRIBUTE)]
  const valueOf = (name: string) => all.find((one) => one[1]!.toLowerCase() === name)?.[2]!.slice(1, -1)
  const said = declarations(valueOf('style') ?? '')
    .map((declaration) => declared(declaration, paint))
    .filter((value) => value?.replace(IMPORTANT, ''))
  const wins = said.findLast((value) => IMPORTANT.test(value!)) ?? said.at(-1)
  return wins?.replace(IMPORTANT, '').trim() || valueOf(paint)?.trim() || undefined
}

function tags(svg: string): Tag[] {
  const out: Tag[] = []
  const open: Pick<Tag, 'name' | 'fill' | 'stroke'>[] = []
  let index = -1
  // What is commented out is no element; everything else stays at its place.
  const blanked = svg.replace(/<!--[\s\S]*?(?:-->|$)/g, (comment) => ' '.repeat(comment.length))
  // Behind the last ">" there is no tag, only many beginnings to look at.
  const text = blanked.slice(0, blanked.lastIndexOf('>') + 1)
  for (const match of text.matchAll(/<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g)) {
    const [, closing, , attributes = '', self] = match
    if (closing) {
      open.pop()
      continue
    }
    const own = /\bdata-name\s*=\s*(["'])([^"']*)\1/i.exec(attributes)?.[2]
    const parent = open.at(-1)
    const item: Tag = {
      index: index++,
      start: match.index!,
      end: match.index! + match[0].length,
      attributes,
      name: own ?? parent?.name,
      fill: paintOf(attributes, 'fill') ?? parent?.fill,
      stroke: paintOf(attributes, 'stroke') ?? parent?.stroke,
    }
    out.push(item)
    if (!self) open.push(item)
  }
  return out
}

/** The colors of a pattern, the most used first. */
export function svgColors(svg: string): ColorGroup[] {
  const groups = new Map<string, ColorGroup>()
  for (const tag of tags(svg)) {
    for (const paint of PAINTS) {
      const key = colorKey(paintOf(tag.attributes, paint) ?? '')
      if (!key) continue
      const group = groups.get(key) ?? { color: key, names: [], elements: [] }
      if (tag.index >= 0 && !group.elements.includes(tag.index)) group.elements.push(tag.index)
      if (tag.name && !group.names.includes(tag.name)) group.names.push(tag.name)
      groups.set(key, group)
    }
  }
  return [...groups.values()].sort((a, b) => b.elements.length - a.elements.length)
}

/** Every use of one color becomes another. */
export function recolor(svg: string, from: string, to: string): string {
  const wanted = colorKey(from)
  if (!wanted) return svg
  const swap = (whole: string, value: string) => (colorKey(value) === wanted ? whole.replace(value.trim(), to) : whole)
  return svg
    .replace(PAINTED, (whole, _key, _quote, value: string) => swap(whole, value))
    .replace(STYLED, (whole, _key, value: string) => swap(whole, value))
}

/** What is drawn, whatever its colors are and are called. */
const linesOf = (image: string): string => {
  const svg = svgOf(image)
    .replace(ROOT, '')
    .replace(/\sdata-name\s*=\s*("[^"]*"|'[^']*')/gi, '')
  return svgColors(svg).reduce((text, { color }) => recolor(text, color, '*'), svg)
}

/** What a material keeps with another picture: its grain, and its relief when only the colors are others. That of another drawing would not fit. */
export function keptLook(old: PhotoMaterial, image: string): Pick<PhotoMaterial, 'grain' | 'relief'> {
  const same =
    image === old.image || (isPattern(image) && isPattern(old.image) && linesOf(image) === linesOf(old.image))
  return {
    ...(old.grain !== undefined && { grain: old.grain }),
    ...(old.relief && same && { relief: old.relief }),
  }
}

/** The color an element is drawn with: its fill, or its stroke when it has none; its own, or that of a group around it. */
export function elementColor(svg: string, index: number): string | undefined {
  const tag = tags(svg).find((t) => t.index === index)
  if (!tag) return undefined
  return colorKey(tag.fill ?? '') ?? colorKey(tag.stroke ?? '')
}

/** One element gets a color of its own: in place of its fill, or of its stroke when that is all it shows. */
export function recolorElement(svg: string, index: number, to: string): string {
  const tag = tags(svg).find((t) => t.index === index)
  if (!tag) return svg
  // Only a stroke shows (fill="none" or none at all): that is its color
  const paint: Paint = !colorKey(tag.fill ?? '') && colorKey(tag.stroke ?? '') ? 'stroke' : 'fill'
  const painted = `${paint}="${to}"`
  let has = false
  let attributes = tag.attributes.replace(ATTRIBUTE, (whole, name: string, quoted: string) => {
    if (name.toLowerCase() === paint) {
      has = true
      return painted
    }
    if (name.toLowerCase() !== 'style') return whole
    // One in its style would win over the attribute
    const quote = quoted[0]!
    const others = declarations(quoted.slice(1, -1)).filter((one) => declared(one, paint) === undefined)
    return `${name}=${quote}${others.join(';')}${quote}`
  })
  if (!has) attributes = `${attributes.trimEnd()} ${painted}`
  const tagText = svg.slice(tag.start, tag.end)
  const head = /^<\/?[a-zA-Z][\w:-]*/.exec(tagText)![0]
  const tail = tagText.endsWith('/>') ? '/>' : '>'
  return svg.slice(0, tag.start) + head + attributes + tail + svg.slice(tag.end)
}

/** The name of an element: its own data-name or that of a group around it. */
export function elementName(svg: string, index: number): string | undefined {
  return tags(svg).find((t) => t.index === index)?.name
}
