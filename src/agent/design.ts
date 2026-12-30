import { partsSize } from '../house/catalog.js'
import { applyOps } from '../house/edit.js'
import type { Furniture } from '../house/furniture.js'
import type { Recipe } from '../house/schema.js'
import type { HouseStore } from '../house/store.js'
import { surfaceWarnings } from '../house/validate.js'
import { designProblems, onBench, PIECE } from '../house/workshop.js'
import {
  type Angle,
  answerOf,
  type Draft,
  newDraft,
  rebuild,
  runStep,
  saidOf,
  type Taken,
  tryControls,
  withTaken,
} from './carpentry.js'
import { type Content, ideasIn, imageOf, LABEL, NEXT, ProgramError, type Tool } from './program.js'

/** What the tool needs from the view of the bench. */
export interface BenchView {
  /** One picture with a view from each angle, of everything or close to some parts. */
  capture(angles: Angle[], parts?: string[]): Promise<string>
  /** Turns what the person sees. */
  show(angle: Angle, parts?: string[]): void
}

export interface DesignOptions {
  furniture?: Pick<Furniture, 'list' | 'find'>
  materials?: Record<string, string>
  active?: () => boolean
  onIdeas?: (ideas: string[]) => void
  /** The person's name for the piece, when the agent gives it one. */
  onName?: (name: string) => void
  /** Whether the piece belongs outside, when the agent says so; null: it doesn't say any more. */
  onOutdoor?: (outdoor: boolean | null) => void
}

/** A program that stopped at a mistake, as one that ends there: it runs again whenever a control is moved. */
const untilStopped = (code: string) => `try {\n${code}\n} catch {}`
const round = (value: number) => Math.round(value * 1000) / 1000 + 0
/** Pictures of one program, besides the one it gets by itself. */
const MAX_LOOKS = 3
/** Of what is wrong the agent hears this much at once. */
const MAX_WRONG = 10

/** The workshop's tool: a program that builds one piece out of named parts. */
export function designTool(store: HouseStore, view: BenchView, options: DesignOptions = {}): Tool {
  const { furniture, active = () => true, onName, onOutdoor } = options
  const known = options.materials && Object.keys(options.materials)
  return {
    name: 'build',
    description:
      'Runs a short JavaScript program that builds and changes the piece on the bench; the functions are in your instructions. ' +
      'All changes of a program are one step to undo; if it stops at a mistake, what it built before stays. You get back the size, what looks wrong and pictures from four sides.',
    inputSchema: {
      type: 'object',
      properties: {
        label: LABEL,
        code: { type: 'string', description: 'the body of a function; `return` what you want to know' },
        next: NEXT,
      },
      required: ['label', 'code'],
    },
    async handler({ code, label, next }) {
      if (!active()) throw new Error('Nothing was done: the person has another piece on the bench now. Stop here.')
      const before = store.house
      const old = onBench(before)
      const program = String(code ?? '')
      const recipe = old?.recipe ?? { ...(old?.parts && { base: old.parts }), steps: [], controls: [], values: {} }
      let draft: Draft = {
        ...newDraft({ base: old?.parts ?? [], values: recipe.values }),
        controls: structuredClone(recipe.controls),
      }
      const start = JSON.stringify([draft.parts, draft.values])
      const pictures: { angles: Angle[]; parts?: string[] }[] = []
      let shown: { angle: Angle; parts?: string[] } | undefined
      const wrong = new Set<string>()

      // A long program with a mistake near its end: what was built until then is worth keeping. Not one without an
      // end, which every control would run again, and not an empty bench.
      let stopped = ''
      const taken: Taken = {}
      const { value, logs } = await runStep(draft, program, furniture, {
        taken,
        look: (angles, parts) => {
          if (pictures.length < MAX_LOOKS) pictures.push({ angles, ...(parts && { parts }) })
          else wrong.add(`look(): at most ${MAX_LOOKS} in one program, the others were left out`)
        },
        note: (text) => void wrong.add(text),
        show: (angle, parts) => (shown = { angle, ...(parts && { parts }) }),
      }).catch((error: Error) => {
        const nothing = !draft.parts.length || JSON.stringify([draft.parts, draft.values]) === start
        if (nothing || (error instanceof ProgramError && error.endless)) throw error
        stopped = error.message.replace('Nothing was changed. ', '')
        return { value: undefined, logs: [] as string[] }
      })
      // Another shape, or where it hangs: that is worth pictures, and trying its controls.
      const looksNew =
        JSON.stringify([draft.parts, draft.values]) !== start ||
        JSON.stringify(draft.controls) !== JSON.stringify(recipe.controls) ||
        draft.lift !== undefined
      const changed =
        (old !== undefined || draft.parts.length > 0) &&
        (looksNew || draft.power !== undefined || draft.note !== undefined || draft.open !== undefined)
      const step = withTaken(stopped ? untilStopped(program) : program, taken)
      const made: Recipe = {
        ...(recipe.base && !draft.cleared && { base: recipe.base }),
        ...(recipe.file && !draft.cleared && { file: recipe.file }),
        steps: changed && looksNew ? [...(draft.cleared ? [] : recipe.steps), step] : recipe.steps,
        controls: draft.controls,
        values: draft.values,
      }
      // A new value counts for everything that was built with it.
      if (JSON.stringify(draft.values) !== JSON.stringify(recipe.values)) {
        const again = await rebuild(made, furniture)
        if (again.endless) throw new Error('Nothing was changed: with these values its programs take too long.')
        if (draft.parts.length && !again.draft.parts.length) {
          throw new Error('Nothing was changed: with these values the program stops before it has built anything.')
        }
        draft = { ...again.draft, ...saidOf(draft) }
        made.controls = draft.controls
      }

      if (!active()) throw new Error('Nothing was done: the person has another piece on the bench now. Stop here.')
      if (store.house !== before) {
        throw new Error('Nothing was changed: the person changed the piece just now. Run it again.')
      }
      options.onIdeas?.(ideasIn(next))
      const lines: string[] = stopped
        ? [stopped, "Everything before that is on the bench. Go on from there with the rest only, don't start over."]
        : []
      const { parts } = draft
      const title = typeof label === 'string' && label ? label : undefined
      if (changed && !parts.length) {
        store.commit({ ...before, objects: [] }, title ?? 'cleared', undefined, before)
        lines.push('The bench is empty.')
      } else if (changed) {
        const natural = partsSize(parts)
        // Stretched by the person: it stays so with other parts.
        const was = old?.size && old.parts ? partsSize(old.parts) : undefined
        const size = was ? natural.map((n, i) => round((n * old!.size![i]!) / was[i]!)) : null
        const looks = {
          type: 'custom',
          parts,
          recipe: made,
          size,
          ...(draft.lift !== undefined && { lift: draft.lift }),
          ...(draft.power !== undefined && { power: draft.power }),
          ...(draft.note !== undefined && { note: draft.note }),
          ...(draft.open !== undefined && { open: draft.open }),
        }
        const op = old
          ? { op: 'set', id: PIECE, item: looks }
          : { op: 'add', to: 'objects', item: { id: PIECE, position: [0, 0], ...looks } }
        store.commit(applyOps(before, [op]).house, title ?? 'changed', undefined, before)
        if (draft.name) onName?.(draft.name)
        const hangs = onBench(store.house)!.lift !== undefined
        for (const text of designProblems(parts, hangs)) wrong.add(text)
        if (known) for (const text of surfaceWarnings(store.house, known, [PIECE])) wrong.add(text)
        if (!stopped && looksNew) for (const text of await tryControls(made, hangs, furniture)) wrong.add(text)
        const [w, d, h] = natural.map(round)
        lines.push(`Done: ${parts.length} parts, ${w} wide, ${d} deep, ${h} high.`)
        if (size) lines.push(`The person has stretched the whole to ${size.join(' x ')}.`)
        if (made.controls.length) {
          lines.push(`Controls: ${made.controls.map((c) => `${c.name} = ${String(c.value)}`).join(', ')}.`)
        }
        const isNew = looksNew || draft.open !== undefined
        if (!pictures.length && !stopped && isNew) pictures.push({ angles: ['angle', 'front', 'left', 'back'] })
      }
      if (wrong.size) {
        const [first, more] = [[...wrong].slice(0, MAX_WRONG), wrong.size - MAX_WRONG]
        lines.push('Check these:', ...first.map((text) => `- ${text}`))
        if (more > 0) lines.push(`- ... and ${more} more: they are told with the next change`)
      }
      if (draft.name) {
        if (!changed || !parts.length) onName?.(draft.name)
        lines.push(`It is called "${draft.name}" now.`)
      }
      const { name: _, lift: __, open: ___, ...rest } = saidOf(draft)
      if (rest.outdoor !== undefined) onOutdoor?.(rest.outdoor)
      // Those belong to the thing on the bench.
      if (!parts.length) for (const key of ['power', 'note'] as const) delete rest[key]
      if (Object.keys(rest).length) lines.push(`Kept with it: ${JSON.stringify(rest)}.`)
      // While the controls were tried or a picture was taken, the person may have put something else on the bench.
      if (shown && active()) view.show(shown.angle, shown.parts)
      // Asked for a name it is one.
      lines.push(...answerOf(value, changed ? draft : { parts: [] }))
      lines.push(...logs)
      const content: Content[] = [{ type: 'text', text: lines.join('\n') || 'Done; nothing was changed or returned.' }]
      for (const { angles, parts: of } of parts.length ? pictures : []) {
        if (!active()) break
        const image = imageOf(await view.capture(angles, of).catch(() => ''))
        const what = `${angles.join(', ')}${angles.length > 1 ? ' (left to right, top to bottom)' : ''}${of ? `, close to ${of.join(', ')}` : ''}`
        content.push({
          type: 'text',
          text: image ? `Picture: ${what}` : 'A picture could not be taken; go by the numbers.',
        })
        if (image) content.push(image)
      }
      return content
    },
  }
}
