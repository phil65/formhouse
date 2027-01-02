import { isPattern, keptLook, patternImage, svgColors, svgOf, tileOf } from '../house/pattern.js'
import { onPatternBench, withPattern } from '../house/patterns.js'
import type { P2, PhotoMaterial } from '../house/schema.js'
import type { HouseStore } from '../house/store.js'
import { type Content, ideasIn, imageOf, LABEL, NEXT, type Tool } from './program.js'

/** What the tool needs from the view of the pattern bench. */
export interface SwatchView {
  /** A picture of the pattern repeated three times three, as a data URL. */
  capture(): Promise<string | undefined>
}

export interface DrawingOptions {
  active?: () => boolean
  onIdeas?: (ideas: string[]) => void
  /** The person's name for the pattern, when the agent gives it one. */
  onName?: (name: string) => void
}

const cm = (metres: number) => Math.round(metres * 100)

/** The colors of a pattern as the agent reads them: "#d9773a (blossoms)". */
export function colorLines(svg: string): string {
  const groups = svgColors(svg)
  return groups.length
    ? groups.map((g) => `${g.color}${g.names.length ? ` (${g.names.join(', ')})` : ' (no name)'}`).join(', ')
    : 'none'
}

/** What is still missing in it, so that the person can change its colors. */
export const unnamed = (svg: string): string[] =>
  svgColors(svg).some((g) => !g.names.length)
    ? ['Give every color a name with data-name on its group, so the person can change it themselves.']
    : []

/** The pattern an agent describes; what it leaves out stays as it was. Throws when something is wrong with it. */
export function drawn({ svg, size, roughness }: Record<string, unknown>, old?: PhotoMaterial): PhotoMaterial {
  const kept = old && isPattern(old.image) ? old.image : undefined
  const image = typeof svg === 'string' && svg.trim() ? patternImage(svg) : kept
  if (!image) throw new Error('there is nothing yet: give the whole svg of one tile')
  const [width, height] = tileOf(svgOf(image))
  const ratio = height / width
  let tile: P2 = old?.size ?? [0.5, 0.5 * ratio]
  if (size !== undefined && size !== null) {
    const [wide, high] = Array.isArray(size) ? size : [size]
    if (![wide, high ?? 1].every((side) => typeof side === 'number' && side > 0))
      throw new Error('size: [width, height] of one tile in metres; height follows the drawing when it is left out')
    tile = [wide, high ?? wide * ratio]
  }
  if (!(tile[0] >= 0.01 && tile[0] <= 100 && tile[1] >= 0.01 && tile[1] <= 100)) {
    throw new Error('size: one tile is 0.01 to 100 metres wide and high')
  }
  const material: PhotoMaterial = { image, size: tile, ...(old && keptLook(old, image)) }
  const shine = typeof roughness === 'number' ? roughness : old?.roughness
  if (typeof shine === 'number') material.roughness = Math.min(1, Math.max(0, shine))
  return material
}

/** The pattern bench's tool: the whole SVG of the tile, with its size. */
export function drawTool(store: HouseStore, view: SwatchView, options: DrawingOptions = {}): Tool {
  const { active = () => true, onName } = options
  return {
    name: 'draw',
    description:
      'Draws the pattern on the bench: the whole SVG of one tile, and how large one tile is in reality. ' +
      'One step to undo. You get back its colors and a picture of it repeated three times three.',
    inputSchema: {
      type: 'object',
      properties: {
        label: LABEL,
        svg: { type: 'string', description: 'one tile, the whole <svg> with a viewBox; leave out to keep it' },
        size: {
          type: 'array',
          items: { type: 'number' },
          description: '[width, height] of one tile in metres; height follows the viewBox when only the width counts',
        },
        name: { type: 'string', description: "what the pattern is called, in the person's language" },
        roughness: { type: 'number', description: '0 shiny (glazed tiles) to 1 matt (paper, fabric)' },
        next: NEXT,
      },
      required: ['label'],
    },
    async handler({ svg, size, name, roughness, label, next }) {
      if (!active()) throw new Error('Nothing was done: the person has another pattern on the bench now. Stop here.')
      const before = store.house
      const material = drawn({ svg, size, roughness }, onPatternBench(before))
      const { image, size: tile } = material
      const text = svgOf(image)
      store.commit(
        withPattern(before, material),
        typeof label === 'string' && label ? label : 'draw',
        undefined,
        before,
      )
      if (typeof name === 'string' && name.trim()) onName?.(name.trim())
      options.onIdeas?.(ideasIn(next))

      const lines = [
        `Done. One tile is ${cm(tile[0])} × ${cm(tile[1])} cm. Colors: ${colorLines(text)}.`,
        ...unnamed(text),
      ]
      // It is drawn already: a picture that fails is no reason to do it again.
      const picture = await (async () => view.capture())().catch(() => undefined)
      const image64 = picture && imageOf(picture)
      lines.push(
        image64
          ? 'Look at the picture: does it join without seams at the edges, are the proportions right?'
          : 'A picture could not be taken; the pattern is drawn all the same.',
      )
      const content: Content[] = [{ type: 'text', text: lines.join('\n') }]
      if (image64) content.push(image64)
      return content
    },
  }
}
