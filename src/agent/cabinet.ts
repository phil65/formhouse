/** The person's own furniture as programs: written, read and looked at without a bench and without the house. */
import { objectSize } from '../house/catalog.js'
import { type Furniture, type Piece, type Template, thingOf } from '../house/furniture.js'
import { readObject } from '../house/keep.js'
import type { MyPatterns } from '../house/patterns.js'
import { picturesOf } from '../house/pattern.js'
import type { PhotoMaterial, Recipe } from '../house/schema.js'
import { surfaceWarnings, validateObject } from '../house/validate.js'
import { bench, designProblems, PIECE } from '../house/workshop.js'
import {
  type Angle,
  ANGLES,
  newDraft,
  rebuild,
  runStep,
  type Taken,
  tryControls,
  withoutTaken,
  withTaken,
} from './carpentry.js'
import type { Examples } from './examples.js'
import { type Bag, type Content, imageOf, isBag, type Tool } from './program.js'
import { cabinetGuide } from './prompt.js'
import { withOptions } from './refit.js'
import { furnitureLines, optionsText } from './text.js'

/** One picture on a sheet: a piece by itself, with what is written below it. */
export interface PieceShot {
  piece: Piece
  from: Angle
  label: string
}

export interface CabinetOptions {
  furniture: Pick<Furniture, 'list' | 'find' | 'add'>
  patterns?: Pick<MyPatterns, 'list' | 'find'>
  materials?: Record<string, string>
  examples?: Examples
  /** Draws them on one sheet, in this order: a data URL. Without it the agent goes by the numbers. */
  pictures?: (shots: PieceShot[]) => Promise<string>
}

/** Pictures on one sheet. */
const MAX_SHOTS = 12
/** Of what is wrong the agent hears this much at once. */
const MAX_WRONG = 10
const round = (value: number) => Math.round(value * 1000) / 1000 + 0

const text = (description: string) => ({ type: 'string', description })

/** The patterns it is drawn with, also those its program only names: with other options it may take them. */
function patternsFor(
  program: string,
  piece: Piece,
  patterns: CabinetOptions['patterns'],
): Record<string, PhotoMaterial> {
  const own = Object.fromEntries((patterns?.list() ?? []).map(({ id, material }) => [id, material]))
  const named = Object.keys(own).filter((id) => program.includes(id))
  const surfaces = [...(piece.parts ?? []), ...named.map((surface) => ({ surface }))]
  return structuredClone(picturesOf({ ...bench(), materials: own }, { parts: surfaces }))
}

/** As JSON, or as the object that some send anyway. */
function optionsOf(given: unknown): Bag {
  if (given === undefined || given === null || given === '') return {}
  const set = typeof given === 'string' ? readObject(given) : given
  if (!isBag(set)) throw new Error('options: a JSON object with values by their names, such as {"Width": 1.2}')
  return set
}

/** What made it, as one program to go on from. */
function codeOf({ id, recipe }: Template): string {
  if (!recipe || recipe.file) return `It was not made by programs. Its parts: mine(${JSON.stringify(id)}) in a program.`
  const steps = recipe.steps.map(withoutTaken)
  const set = Object.entries(recipe.values).map(
    ([name, value]) => `${JSON.stringify(name)} to ${JSON.stringify(value)}`,
  )
  return [
    ...(recipe.base?.length
      ? [`Its programs change parts it had before: mine(${JSON.stringify(id)}) has them all.`]
      : []),
    ...(steps.length > 1 ? [`${steps.length} programs made it, one after the other. Write one that does it all.`] : []),
    ...(set.length ? [`After that somebody set ${set.join(', ')}.`] : []),
    ...steps.map((code) => `\`\`\`js\n${code}\n\`\`\``),
  ].join('\n')
}

/**
 * `read_furniture`, `write_furniture` and, with `pictures`, `render_furniture`. Each call stands for itself, so several
 * agents can work side by side, each on pieces of its own, while another one changes the house.
 */
export function cabinetTools(options: CabinetOptions): Tool[] {
  const { furniture, patterns, pictures, examples } = options
  const known = options.materials && Object.keys(options.materials)
  /** What was written here, as it was then: only that is replaced without a word. */
  const written = new Map<string, string>()
  const must = (name: unknown): Template => {
    const found = furniture.find(String(name))
    if (found) return found
    const all = furniture.list().map((one) => one.name)
    throw new Error(`There is no own piece "${String(name)}"; there is ${all.join(', ') || 'none yet'}`)
  }

  const read: Tool = {
    name: 'read_furniture',
    description:
      "The person's own furniture. Without a name: the rules for write_furniture, to be read before the first piece, and which pieces there are. With a name: the program that made it.",
    inputSchema: { type: 'object', properties: { name: text('or id of a piece') } },
    handler({ name }) {
      if (name === undefined || name === null || name === '')
        return `${cabinetGuide({ materials: options.materials, examples })}\n\n${furnitureLines(furniture.list()).join('\n')}`
      const piece = must(name)
      return [...furnitureLines([piece]).slice(1), codeOf(piece)].join('\n')
    },
  }

  const write: Tool = {
    name: 'write_furniture',
    description:
      "Builds one piece with a JavaScript program and keeps it in the person's own furniture. The house stays as it is, and pieces of other names, too: several agents can each write their own. The rules are in read_furniture. Always the whole program; the same name again replaces the piece.",
    inputSchema: {
      type: 'object',
      properties: {
        name: text("what the person calls it, in their language, such as 'bookshelf'"),
        code: text('the body of a function that makes the parts'),
        replace: { type: 'boolean', description: 'true to replace a piece you have not written: only when asked to' },
      },
      required: ['name', 'code'],
    },
    async handler({ name: given, code, replace }) {
      const name = typeof given === 'string' ? given.trim() : ''
      if (!name) throw new Error('Nothing was kept: name is missing')
      const refuseOther = () => {
        // By its name only, as `add` does: an id may be the name of another one.
        const old = furniture.list().find((one) => one.name.toLowerCase() === name.toLowerCase())
        if (old && written.get(old.id) !== JSON.stringify(old) && replace !== true)
          throw new Error(
            `Nothing was kept: they have a "${old.name}" (${old.id}) that you did not write, or that was changed since. Take another name, or replace: true if they want that one changed.`,
          )
      }
      refuseOther()
      const wrong = new Set<string>()
      const taken: Taken = {}
      const draft = newDraft({ values: {} })
      const program = String(code ?? '')
      const { value, logs } = await runStep(draft, program, furniture, {
        taken,
        note: (what) => void wrong.add(what),
        look: () => void wrong.add('look() shows nothing here: render_furniture does'),
      }).catch((error: Error) => {
        throw new Error(error.message.replace('Nothing was changed.', 'Nothing was kept.'), { cause: error })
      })
      if (!draft.parts.length) throw new Error('Nothing was kept: the program made no parts')

      const steps = [withTaken(program, taken)]
      const { values, lift, power, note, outdoor } = draft
      // What it set with setParam counts from its first line on.
      const again = Object.keys(values).length > 0 && (await rebuild({ steps, values }, furniture))
      if (again && (again.stopped.length || !again.draft.parts.length))
        throw new Error('Nothing was kept: with what setParam sets the program does not get to its end')
      const { parts, controls } = again ? again.draft : draft
      const recipe: Recipe = { steps, controls, values }
      const piece: Piece = {
        type: 'custom',
        parts,
        recipe,
        ...(typeof lift === 'number' && { lift }),
        ...(typeof power === 'number' && { power }),
        ...(typeof note === 'string' && { note }),
        ...(outdoor && { outdoor }),
      }
      const [broken] = validateObject(thingOf(piece))
      if (broken) throw new Error(`Nothing was kept: ${broken}`)
      const drawn = patternsFor(program, piece, patterns)
      if (Object.keys(drawn).length) piece.patterns = drawn

      const hangs = piece.lift !== undefined
      for (const what of designProblems(parts, hangs)) wrong.add(what)
      if (known) for (const what of surfaceWarnings(bench(piece), known, [PIECE])) wrong.add(what)
      for (const what of await tryControls(recipe, hangs, furniture)) wrong.add(what)

      // Meanwhile another agent may have kept one of this name.
      refuseOther()
      const kept = furniture.add(piece, name, { replace: true })
      written.set(kept.id, JSON.stringify(furniture.find(kept.id)))
      const lines = [
        `Kept as "${kept.name}", type ${JSON.stringify(kept.id)}: ${parts.length} parts, ${objectSize(kept).map(round).join(' x ')} (width, depth, height).`,
      ]
      const settable = optionsText(controls)
      lines.push(
        settable ? `${settable[0]!.toUpperCase()}${settable.slice(1)}.` : 'It has no options: param() makes them.',
      )
      if (wrong.size) {
        const more = wrong.size - MAX_WRONG
        lines.push('Check these:', ...[...wrong].slice(0, MAX_WRONG).map((what) => `- ${what}`))
        if (more > 0) lines.push(`- ... and ${more} more`)
      }
      if (value !== undefined && value !== null) lines.push(typeof value === 'string' ? value : JSON.stringify(value))
      return [...lines, ...logs].join('\n')
    },
  }

  const render: Tool = {
    name: 'render_furniture',
    description: `Pictures of the person's own furniture on one sheet, without the house: one piece from several sides, several side by side, or one with different options. At most ${MAX_SHOTS} pictures. Changes nothing.`,
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: text('or id of the piece'),
              // An object without known fields is more than some providers take.
              options: text('other values for its options, as JSON: {"Width": 1.2}'),
            },
            required: ['name'],
          },
        },
        from: {
          type: 'array',
          description: 'default: angle, front, left and back of one piece, angle of several',
          items: { type: 'string', enum: ANGLES },
        },
      },
      required: ['items'],
    },
    async handler({ items, from }) {
      const list = (Array.isArray(items) ? items : [items]).map((item): Bag => (isBag(item) ? item : { name: item }))
      if (!list.length) throw new Error('items: at least one {name, options}')
      const sides = [from ?? (list.length > 1 ? ['angle'] : ['angle', 'front', 'left', 'back'])].flat() as Angle[]
      const odd = sides.find((side) => !ANGLES.includes(side))
      if (odd !== undefined || !sides.length)
        throw new Error(
          `from: a list of ${ANGLES.join(', ')}${odd === undefined ? '' : `, not ${JSON.stringify(odd)}`}`,
        )
      if (list.length * sides.length > MAX_SHOTS)
        throw new Error(
          `These are ${list.length * sides.length} pictures, and at most ${MAX_SHOTS} fit: fewer items or sides`,
        )
      const shots: PieceShot[] = []
      const lines: string[] = []
      for (const { name, options: given } of list) {
        const set = optionsOf(given)
        const template = must(name)
        const { id: _, ...plain } = template
        const piece = Object.keys(set).length ? await withOptions(template.name, plain, set, furniture) : plain
        const size = objectSize(piece).map(round).join(' x ')
        lines.push(`- ${template.name}: ${[size, optionsText(piece.recipe?.controls)].filter(Boolean).join('; ')}`)
        for (const side of sides) shots.push({ piece, from: side, label: `${template.name}, ${size}, ${side}` })
      }
      const image = imageOf(await pictures!(shots).catch(() => ''))
      const what = image
        ? 'The sheet, left to right and top to bottom, each picture as large as its piece fits:'
        : 'A picture could not be taken; go by the numbers.'
      const content: Content[] = [{ type: 'text', text: [what, ...lines].join('\n') }]
      if (image) content.push(image)
      return content
    },
  }
  return [read, write, ...(pictures ? [render] : [])]
}
