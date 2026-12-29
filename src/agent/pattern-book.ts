/** The person's own patterns: drawn, read and kept without a bench and without the house. */
import type { Piece } from '../house/furniture.js'
import { patternProblem, svgOf } from '../house/pattern.js'
import type { MyPattern, MyPatterns } from '../house/patterns.js'
import type { PhotoMaterial } from '../house/schema.js'
import type { CabinetOptions } from './cabinet.js'
import { colorLines, drawn, unnamed } from './drawing.js'
import type { Examples } from './examples.js'
import { type Content, imageOf, type Tool } from './program.js'
import { patternGuide } from './prompt.js'

export interface PatternBookOptions {
  patterns: Pick<MyPatterns, 'list' | 'find' | 'add'>
  examples?: Examples
  /** The same as for furniture: a pattern is a board of three times three tiles. Without it the agent sees no picture. */
  pictures?: CabinetOptions['pictures']
}

const text = (description: string) => ({ type: 'string', description })
const cm = (metres: number) => Math.round(metres * 1000) / 10
const sizeOf = ({ size: [w, h] }: PhotoMaterial) => `one tile is ${cm(w)} x ${cm(h)} cm`

/** Three times three tiles as a board, to be photographed like a piece of furniture. */
function board({ id, material }: MyPattern): Piece {
  const [width, height] = material.size.map((side) => side * 3) as [number, number]
  const thick = Math.min(width, height) * 0.01
  return {
    type: 'custom',
    parts: [{ name: 'board', shape: 'box', size: [width, thick, height], at: [0, 0, 0], surface: id }],
    patterns: { [id]: material },
  }
}

/**
 * `read_pattern` and `write_pattern`. Each call stands for itself, so several agents can work side by side, each on
 * patterns of its own, while another one changes the house.
 */
export function patternTools({ patterns, examples, pictures }: PatternBookOptions): Tool[] {
  /** What was written here, as it was then: only that is replaced without a word. */
  const written = new Map<string, string>()

  const read: Tool = {
    name: 'read_pattern',
    description:
      "The person's own patterns. Without a name: the rules for write_pattern, to be read before the first one, and which there are. With a name: its SVG and size.",
    inputSchema: { type: 'object', properties: { name: text('or id of a pattern') } },
    handler({ name }) {
      const list = patterns.list()
      if (name === undefined || name === null || name === '') {
        const lines = list.map((one) => `- ${one.id} ${JSON.stringify(one.name)}: ${sizeOf(one.material)}`)
        return [patternGuide(examples), '', 'Their patterns now:', ...(lines.length ? lines : ['none yet'])].join('\n')
      }
      const found = patterns.find(String(name))
      if (!found) {
        const all = list.map((one) => one.name).join(', ')
        throw new Error(`There is no own pattern "${String(name)}"; there is ${all || 'none yet'}`)
      }
      const { id, material } = found
      const shine = material.roughness === undefined ? '' : `, roughness ${material.roughness}`
      return `${id} ${JSON.stringify(found.name)}: ${sizeOf(material)}${shine}.\n${svgOf(material.image)}`
    },
  }

  const write: Tool = {
    name: 'write_pattern',
    description:
      "Draws one pattern (wallpaper, tiles, fabric, a rug, a sign) and keeps it in the person's own patterns. The house stays as it is, and patterns of other names, too: several agents can each write their own. The rules are in read_pattern. The same name again replaces the pattern.",
    inputSchema: {
      type: 'object',
      properties: {
        name: text("what the person calls it, in their language, such as 'rose wallpaper'"),
        svg: text('one tile, the whole <svg> with a viewBox; leave out to keep that of this name'),
        size: { type: 'array', items: { type: 'number' }, description: '[width, height] of one tile in metres' },
        roughness: { type: 'number', description: '0 shiny (glazed tiles) to 1 matt (paper, fabric)' },
        replace: { type: 'boolean', description: 'true to replace one you have not written: only when asked to' },
      },
      required: ['name'],
    },
    async handler({ name: given, svg, size, roughness, replace }) {
      const name = typeof given === 'string' ? given.trim() : ''
      if (!name) throw new Error('Nothing was kept: name is missing')
      // By its name only, as `add` does: an id may be the name of another one.
      const old = patterns.list().find((one) => one.name.toLowerCase() === name.toLowerCase())
      if (old && written.get(old.id) !== JSON.stringify(old) && replace !== true)
        throw new Error(
          `Nothing was kept: they have a "${old.name}" (${old.id}) that you did not write, or that was changed since. Take another name, or replace: true if they want that one changed.`,
        )
      let material: PhotoMaterial
      try {
        material = drawn({ svg, size, roughness }, old?.material)
        const problem = patternProblem(material.image)
        if (problem) throw new Error(problem)
      } catch (error) {
        throw new Error(`Nothing was kept: ${(error as Error).message}`, { cause: error })
      }
      const kept = patterns.add(material, name, { replace: true })
      written.set(kept.id, JSON.stringify(patterns.find(kept.id)))

      const code = svgOf(material.image)
      const lines = [
        `Kept as "${kept.name}": ${sizeOf(material)}. Colors: ${colorLines(code)}.`,
        `In this house: pattern("${kept.id}", {own: true}) in a program gives its name there, which is a surface. In write_furniture "${kept.id}" is one.`,
        ...unnamed(code),
      ]
      const label = `${kept.name}, 3 x 3 tiles`
      // It is kept already: a picture that fails is no reason to do it again.
      const shot = async () => pictures?.([{ piece: board(kept), from: 'front', label }])
      const picture = await shot().catch(() => undefined)
      const image = picture ? imageOf(picture) : undefined
      lines.push(
        image
          ? 'Three times three tiles: does it join without seams at the edges, are the proportions right?'
          : 'There is no picture; it is kept all the same.',
      )
      const content: Content[] = [{ type: 'text', text: lines.join('\n') }]
      if (image) content.push(image)
      return content
    },
  }
  return [read, write]
}
