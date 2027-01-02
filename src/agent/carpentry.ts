/** The programs that build a piece: running one, and running all of them again with other settings. */
import { chance } from 'madmanscript/options'
import { type Box, partBoxes, partsSize } from '../house/catalog.js'
import { movedTo } from '../house/cuts.js'
import { turnedAbout } from '../house/expand.js'
import { closest } from '../house/find.js'
import type { Furniture } from '../house/furniture.js'
import { goAlong } from '../house/joints.js'
import { readObject } from '../house/keep.js'
import { BY_ITSELF, isPieceChoice } from '../house/look.js'
import type { Control, HouseObject, P3, Part, Recipe } from '../house/schema.js'
import { validateObject } from '../house/validate.js'
import { errorsIn, type PropFault } from '../house/props.js'
import { designProblems, forBench, named, PIECE } from '../house/workshop.js'
import { runProps } from '../props/fill.js'
import { axisFault, meansFault, usualEra } from '../sandbox/options.js'
import { arc, arcPoints, offset } from '../props/arc.js'
import { cutAll, wholeText } from '../props/cut-all.js'
import { type Bag, fail, isBag, ProgramError, runProgram, TIMEOUT } from './program.js'

export type Angle = 'angle' | 'front' | 'back' | 'left' | 'right' | 'above'
export const ANGLES: Angle[] = ['angle', 'front', 'back', 'left', 'right', 'above']

/** What a program says of the piece besides its parts. Undefined: nobody has said; null: it has none any more. */
export interface Said {
  name?: string
  lift?: number | null
  /** Watts; negative: it feeds in. */
  power?: number | null
  /** It belongs outside. */
  outdoor?: boolean | null
  note?: string | null
  /** Which of its doors stand open on the bench. */
  open?: HouseObject['open'] | null
}
const SAID = ['name', 'lift', 'power', 'outdoor', 'note', 'open'] as const

/** Only that. */
export const saidOf = (draft: Said): Said =>
  Object.fromEntries(SAID.flatMap((key) => (draft[key] === undefined ? [] : [[key, draft[key]]])))

/** A piece while programs work on it. */
export interface Draft extends Said {
  parts: Part[]
  controls: Control[]
  /** What the person (or the agent) has set, by the name of the control. */
  values: Recipe['values']
  /** It was cleared: what came before doesn't count any more. */
  cleared: boolean
}

/** What the agent's own run and running it again don't have in common. */
export interface Hooks {
  /** A program that ran before: what it set then is among the values, maybe changed by the person since. */
  again?: boolean
  /** Milliseconds it may take. */
  timeout?: number
  /** Gets what the program takes from the person's own pieces. */
  taken?: Taken
  look?: (angles: Angle[], parts?: string[]) => void
  show?: (angle: Angle, parts?: string[]) => void
  /**
   * Hears what was not done as the program says. No error: it would end the program here, but not when it runs again
   * for a control.
   */
  note?: (text: string) => void
}
type Own = Pick<Furniture, 'list' | 'find'> | undefined

/** What a program got from `mine(…)`, by what it asked for. */
export type Taken = Record<string, { id: string; name: string; type: string; parts: Part[] }>
const TAKEN = '// from "My furniture" '

/**
 * A program with what it took from the person's own pieces, as a comment before it: when it runs again they may be
 * changed or gone, or it is on another computer.
 */
export function withTaken(code: string, taken: Taken): string {
  // These two end a line of a program, but not one of JSON.
  const text = JSON.stringify(taken).replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`)
  return Object.keys(taken).length ? `${TAKEN}${text}\n${code}` : code
}

/** The program as it was written. */
export const withoutTaken = (code: string) => (code.startsWith(TAKEN) ? code.slice(code.indexOf('\n') + 1) : code)

const takenBy = (code: string): Taken =>
  (code.startsWith(TAKEN) && (readObject(code.slice(TAKEN.length).split('\n', 1)[0]!) as Taken | undefined)) || {}

const round = (value: number) => Math.round(value * 1000) / 1000 + 0
const EDGES = ['left', 'right', 'front', 'back', 'bottom']

const around = (boxes: Box[]): Box => ({
  min: [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.min[i]!))) as Box['min'],
  max: [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.max[i]!))) as Box['max'],
})
function edges(boxes: Box[]) {
  const { min, max } = around(boxes)
  const [left, front, bottom] = min.map(round)
  const [right, back, top] = max.map(round)
  return { left, right, front, back, bottom, top }
}
/** A part with where it ends; a mirrored one with the box of all its copies. */
const seen = (part: Part) => ({ ...part, ...edges(partBoxes(part)) })
type Seen = ReturnType<typeof seen>
/** What tells that a program hands a part back as it was shown; some leave out its name. */
const copyOf = (part: Bag, name = part.name) =>
  JSON.stringify([name ?? null, part.shape, ...[...EDGES, 'top'].map((key) => part[key])])

const COLOR = /^#[0-9a-f]{6}$/i
/** A choice offers this many. */
const MAX_OPTIONS = 12

/** The texts of `{options: [...]}`. */
const textsOf = (options: unknown[]) =>
  options.filter((one): one is string | number => ['string', 'number'].includes(typeof one)).map(String)

/** Those there is room for, always with the one that is chosen. */
const offered = (texts: string[], value: string) => {
  const first = texts.slice(0, MAX_OPTIONS)
  return first.includes(value) ? first : [...first.slice(0, -1), value]
}

/** Reads `param(name, value, options)`: a slider, a choice, a color or a switch, by what the value is. */
function controlOf(name: string, value: unknown, options: Bag): Control {
  if (typeof value === 'boolean') return { name, kind: 'switch', value }
  if (Array.isArray(options.options)) {
    const texts = textsOf(options.options)
    if (texts.length < 2) throw fail(`param("${name}"): options need at least two texts`)
    const chosen = texts.includes(String(value)) ? String(value) : texts[0]!
    return { name, kind: 'choice', value: chosen, options: offered(texts, chosen) }
  }
  if (typeof value === 'string') {
    if (!COLOR.test(value)) throw fail(`param("${name}"): a text needs {options: [...]}, a color is "#rrggbb"`)
    return { name, kind: 'color', value }
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw fail(`param("${name}", value, {min, max}): the value is a number, a color, true or false, or one of options`)
  }
  const { min = value / 2, max = value * 2, step } = options as { min?: number; max?: number; step?: number }
  if (![min, max].every(Number.isFinite) || min >= max || value < min || value > max)
    throw fail(`param("${name}"): needs numbers min < max with the value between`)
  if (step !== undefined && !(Number.isFinite(step) && step > 0))
    throw fail(`param("${name}"): step must be a number above 0`)
  const whole = options.axis === undefined && Number.isInteger(value) && Number.isInteger(min) && Number.isInteger(max)
  return {
    name,
    kind: 'number',
    value,
    min,
    max,
    step: step ?? (whole ? 1 : max - min > 0.3 ? 0.01 : 0.005),
    ...(whole && { whole }),
  }
}

const kindOf = (value: unknown, options: Bag): Control['kind'] => {
  if (typeof value === 'boolean') return 'switch'
  if (Array.isArray(options.options)) return 'choice'
  return typeof value === 'string' ? 'color' : 'number'
}

/** The control as a program gives it. It keeps the value it began with, if that is still one of its values. */
function declared(name: string, value: unknown, options: Bag, first: Control['initial']): Control {
  if (first !== undefined && kindOf(first, options) === kindOf(value, options)) {
    try {
      const made = controlOf(name, first, options)
      if (made.value === first) return made
    } catch {
      // Not between the new ends.
    }
  }
  return controlOf(name, value, options)
}

/** What a control is worth with what was set; a value from an older version of it may not fit any more. */
export function settled(control: Control, set: unknown): Control['value'] {
  if (control.means === 'piece') return isPieceChoice(set) ? set : control.value
  if (set === undefined || typeof set !== typeof control.value || Number.isNaN(set)) return control.value
  if (control.kind === 'number') return Math.min(control.max!, Math.max(control.min!, set as number))
  if (control.kind === 'choice') return control.options!.includes(set as string) ? (set as string) : control.value
  if (control.kind === 'color' && !COLOR.test(set as string)) return control.value
  return set as Control['value']
}

/** What a control can be, in words. */
export const rangeOf = ({ kind, min, max, options }: Control) =>
  kind === 'number'
    ? `it goes from ${min} to ${max}`
    : kind === 'choice'
      ? `its options are ${options!.join(', ')}`
      : 'a color is "#rrggbb"'

/** The functions a program has, working on the draft. */
export function toolsFor(draft: Draft, code: string, furniture: Own, hooks: Hooks = {}) {
  /** Names, also with a star at the end: "slat*". */
  const pick = (wanted: unknown): string[] => {
    const list = (Array.isArray(wanted) ? wanted : [wanted]).flatMap((one) => {
      const text = String(isBag(one) ? one.name : one)
      const hits = draft.parts.filter(({ name }) =>
        text.endsWith('*') ? name!.startsWith(text.slice(0, -1)) : name === text,
      )
      if (hits.length) return hits.map((p) => p.name!)
      const all = draft.parts.map((p) => p.name!)
      const near = closest(text, all)
      throw fail(
        `No part "${text}"; ${near.length ? `did you mean ${near.join(', ')}?` : `there is ${all.join(', ') || 'none yet'}`}`,
      )
    })
    return [...new Set(list)]
  }
  const angleOf = (value: unknown): Angle => {
    const angle = ANGLES.find((a) => a === value)
    if (!angle) throw fail(`a view is one of ${ANGLES.join(', ')}, not ${JSON.stringify(value)}`)
    return angle
  }

  /**
   * `top` is a part's width at its top, and in what a program sees its upper edge. Copied from there it is the width
   * again: here is which, by name, shape and edges. (A width that is asked for and happens to be the upper edge of the
   * copied part can't be told from it.)
   */
  const widths = new Map<string, number | undefined>()
  const shown = (part: Part): Seen => {
    const all = seen(part)
    for (const name of [all.name, null]) widths.set(copyOf(all, name as string), part.top)
    return all
  }

  const kept = hooks.again ? takenBy(code) : {}
  return {
    param: (given: unknown, value: unknown, options: unknown) => {
      if (typeof given !== 'string' || !given.trim()) throw fail('param(name, value, options): the name is missing')
      const name = given.trim()
      const index = draft.controls.findIndex((c) => c.name === name)
      if (value !== undefined) {
        const fields = isBag(options) ? options : {}
        const made = declared(name, value, fields, draft.controls[index]?.initial)
        if (fields.axis !== undefined) {
          const other = draft.controls.find((c) => c.name !== name && c.axis === fields.axis)
          const wrong = axisFault(fields.axis, made.kind === 'number', other?.name)
          if (wrong) throw fail(`param("${name}"): ${wrong}`)
          made.axis = fields.axis as Control['axis']
        }
        const means = fields.means === undefined && usualEra(name, made.options) ? 'era' : fields.means
        if (means !== undefined) {
          const other = draft.controls.find((c) => c.name !== name && c.means === means)
          const wrong = meansFault(means, made.kind, other?.name)
          if (wrong) throw fail(`param("${name}"): ${wrong}`)
          made.means = means as Control['means']
        }
        const control: Control = {
          ...made,
          initial: made.value as Control['initial'],
          value: settled(made, draft.values[name]),
        }
        const all = made.kind === 'choice' ? textsOf((options as Bag).options as unknown[]) : []
        const left = all.filter((text) => !made.options!.includes(text))
        if (left.length)
          hooks.note?.(`param("${name}") offers at most ${MAX_OPTIONS} options; left out: ${left.join(', ')}`)
        const { kind } = draft.controls[index] ?? {}
        if (!kind) draft.controls.push(control)
        // Without options it is only read, unless it has become something else. (A choice can look like all of them.)
        else if (isBag(options) || (kind !== 'choice' && kind !== made.kind)) draft.controls[index] = control
      }
      const control = draft.controls.find((c) => c.name === name)
      if (!control) throw fail(`There is no param "${name}" yet: give it a value`)
      return control.value
    },
    setParam: (name: unknown, value: unknown) => {
      if (hooks.again) return
      const control = draft.controls.find((c) => c.name === name)
      if (!control)
        throw fail(
          `There is no param "${String(name)}"; there is ${draft.controls.map((c) => c.name).join(', ') || 'none'}`,
        )
      if (typeof value !== typeof control.value || Number.isNaN(value))
        throw fail(`param "${String(name)}" is ${JSON.stringify(control.value)} now`)
      if (settled(control, value) !== value) {
        const stays = settled(control, draft.values[control.name])
        hooks.note?.(
          `setParam: "${control.name}" can't be ${JSON.stringify(value)}, ${rangeOf(control)}; it stays ${JSON.stringify(stays)}`,
        )
        return
      }
      draft.values = { ...draft.values, [control.name]: value as Control['value'] }
    },
    parts: () => draft.parts.map(shown),
    part: (given: unknown, fields: unknown) => {
      if (typeof given !== 'string' || !given.trim()) throw fail('part(name, fields): the name is missing')
      if (!isBag(fields)) throw fail(`part("${given}", fields): the fields are missing`)
      const clean: Bag = { ...fields }
      const copied = copyOf(fields)
      if (widths.has(copied)) clean.top = widths.get(copied)
      for (const key of [...EDGES, 'name']) delete clean[key]
      // The color of a light is that of its surface; agents write it here.
      if (typeof clean.glow === 'string') Object.assign(clean, { surface: clean.glow, glow: true })
      const index = draft.parts.findIndex((p) => p.name === given)
      const next: Bag = { ...(index < 0 ? {} : draft.parts[index]), ...clean, name: given }
      for (const [key, v] of Object.entries(next)) if (v === null || v === undefined) delete next[key]
      const made = next as unknown as Part
      const problems = validateObject({ type: 'custom', parts: [made] })
      if (problems.length)
        throw fail(problems.join('\n').replaceAll(`object "${PIECE}", `, '').replaceAll(`object "${PIECE}": `, ''))
      if (index < 0) draft.parts.push(made)
      else draft.parts[index] = made
      return given
    },
    remove: (names: unknown) => {
      const gone = new Set(pick(names))
      draft.parts = draft.parts.filter((p) => !gone.has(p.name!))
    },
    clear: () => {
      draft.parts = []
      draft.controls = []
      draft.cleared = true
    },
    move: (names: unknown, by: unknown) => {
      if (!Array.isArray(by) || by.length !== 3 || !by.every(Number.isFinite)) {
        throw fail('move(names, [right, back, up]) in metres')
      }
      const moved = new Set(pick(names))
      const hinges = goAlong(draft.parts, (p) => moved.has(p.name!))
      const off = (at: Part['at'] = [0, 0, 0]) => at.map((v, i) => round(v + by[i])) as P3
      draft.parts = draft.parts.map((p) => {
        if (!moved.has(p.name!)) return p
        const { joint } = p
        return {
          ...movedTo(p, off(p.at)),
          ...(joint && hinges.has(joint.name) && { joint: { ...joint, at: off(joint.at) } }),
        }
      })
    },
    turn: (names: unknown, given: unknown) => {
      const { about, rotate, toward } = (isBag(given) ? given : {}) as { about?: P3; rotate?: P3; toward?: P3 }
      const spot = (at: unknown): at is P3 => Array.isArray(at) && at.length === 3 && at.every(Number.isFinite)
      if (!spot(about) || spot(rotate) === spot(toward) || (toward && about.every((v, i) => v === toward[i]))) {
        throw fail('turn(names, {about: [x, y, z], toward: [x, y, z]}) or {about, rotate: [x, y, z] degrees}')
      }
      const wanted = new Set(pick(names))
      const by = toward ? { about, toward } : { about, rotate: rotate! }
      draft.parts = draft.parts.flatMap((p) => {
        if (!wanted.has(p.name!)) return [p]
        if (p.joint) throw fail(`turn: "${p.name}" has a joint, which stays where it is; give it one after turning`)
        const turned = turnedAbout(p, by)
        if (!turned) throw fail(`turn: "${p.name}" repeats along a path; turn that instead`)
        return turned
      })
    },
    box: (names: unknown) => {
      const wanted = names === undefined ? null : new Set(pick(names))
      const boxes = draft.parts.filter((p) => !wanted || wanted.has(p.name!)).flatMap(partBoxes)
      if (!boxes.length) throw fail('There are no parts yet')
      const { min, max } = around(boxes)
      return { ...edges(boxes), size: max.map((v, i) => round(v - min[i]!)) }
    },
    piece: (fields: unknown) => {
      if (!isBag(fields)) throw fail(`piece({${SAID.join(', ')}}): the fields are missing`)
      const { name, lift, power, outdoor, note, open, ...rest } = fields
      const [odd] = Object.keys(rest)
      if (odd) throw fail(`piece takes ${SAID.join(', ')}, not "${odd}"`)
      if (![undefined, null, true, false].includes(outdoor as null)) throw fail('piece: outdoor must be true or false')
      const more = Object.entries({ power, note, open }).filter(([, value]) => value !== undefined)
      const given = Object.fromEntries(more.filter(([, value]) => value !== null))
      const [wrong] = validateObject({ type: 'chair', ...given })
      if (wrong) throw fail(wrong.replace(/^object "piece"[,:]? /, 'piece: '))
      if (typeof name === 'string' && name.trim()) draft.name = name.trim()
      if (lift === null || typeof lift === 'number') draft.lift = lift
      Object.assign(draft, Object.fromEntries(more), outdoor !== undefined && { outdoor })
    },
    mine: (ref: unknown) => {
      if (ref === undefined) {
        const before = Object.values(kept)
        const now = (furniture?.list() ?? []).filter(({ id }) => !before.some((one) => one.id === id))
        return [...before, ...now].map(({ id, name, type }) => ({ id, name, type }))
      }
      const wanted = String(ref)
      if (Object.hasOwn(kept, wanted)) return kept[wanted]!.parts.map(shown)
      const found = furniture?.find(wanted)
      if (!found) throw fail(`There is no own piece "${wanted}"; mine() lists them`)
      const { id, name, type } = found
      const parts = forBench(found).parts ?? []
      if (hooks.taken) hooks.taken[wanted] = { id, name, type, parts }
      return parts.map(shown)
    },
    arc,
    arcPoints,
    offset,
    cutAll: (names: unknown, cuts: unknown) => {
      const wanted = new Set(pick(names))
      const given = draft.parts.filter((p) => wanted.has(p.name!))
      const { parts, whole } = cutAll(given, cuts)
      const text = wholeText(whole)
      if (text) hooks.note?.(text)
      const next = draft.parts.flatMap((p) => parts[given.indexOf(p)] ?? [p])
      const twice = next.find((p, i) => next.findIndex((other) => other.name === p.name) < i)
      if (twice) throw fail(`cutAll: there is a "${twice.name}" already, and one of the copies would be called so, too`)
      draft.parts = next
      return parts.flat().map((p) => p.name)
    },
    problems: () => designProblems(draft.parts, typeof draft.lift === 'number'),
    look: (wanted: unknown, of: unknown) => {
      const angles = (wanted === undefined ? ['angle', 'front', 'left', 'back'] : [wanted].flat()).map(angleOf)
      hooks.look?.(angles.slice(0, 4), of === undefined ? undefined : pick(of))
    },
    show: (wanted: unknown, of: unknown) => hooks.show?.(angleOf(wanted), of === undefined ? undefined : pick(of)),
  }
}

/** Its dice fall the same every time the same program runs: a piece is built again with every slider that is moved. */
function steadyMath(code: string) {
  let thrown = 0
  const own = Object.getOwnPropertyNames(Math).map((key) => [key, Math[key as keyof Math]] as const)
  return { ...Object.fromEntries(own), random: () => chance(code, thrown++) }
}

/** Runs one program on the draft, which it changes; throws where the program stops. */
export function runStep(draft: Draft, code: string, furniture: Own, hooks: Hooks = {}) {
  const functions = () => ({ ...toolsFor(draft, code, furniture, hooks), Math: steadyMath(code) })
  // Its piece goes along in a file to other people, who run it again with every slider they move.
  return runProgram(code, functions, {
    foreign: true,
    typescript: true,
    timeout: Math.min(hooks.timeout ?? TIMEOUT, TIMEOUT),
  })
}

/** The parts a piece began with, without what is none in a damaged file. */
function partsOf({ base }: Pick<Recipe, 'base'>): Part[] {
  const isPiece = (parts: Part[]) => !validateObject({ type: 'custom', parts }).length
  if (!Array.isArray(base)) return []
  return isPiece(base) ? base : base.filter((part) => isPiece([part]))
}

export const newDraft = (recipe: Pick<Recipe, 'base' | 'values'>): Draft => ({
  parts: structuredClone(named(partsOf(recipe))),
  controls: [],
  values: { ...recipe.values },
  cleared: false,
})

/** All programs of a piece together; one of them has `TIMEOUT`. */
export const ALL = 2 * TIMEOUT

/**
 * Builds a piece again from its programs, with these settings. `stopped`: programs that didn't get to their end;
 * `endless`: it took too long, and those after it didn't run any more. `until`: when it has to be done.
 */
export async function rebuild(
  recipe: Pick<Recipe, 'base' | 'steps' | 'values' | 'file'>,
  furniture: Own,
  until = Date.now() + ALL,
) {
  const draft = newDraft(recipe)
  const stopped: number[] = []
  for (const [i, code] of recipe.steps.entries()) {
    const timeout = until - Date.now()
    if (timeout <= 0) return { draft, stopped: [...stopped, i], endless: true }
    if (!i && recipe.file) {
      const errors = await runFile(draft, code, recipe.file, timeout)
      if (errors.length) stopped.push(i)
      if (errors.some((error) => error.endless)) return { draft, stopped, endless: true }
      continue
    }
    try {
      await runStep(draft, code, furniture, { again: true, timeout })
    } catch (error) {
      stopped.push(i)
      if (error instanceof ProgramError && error.endless) return { draft, stopped, endless: true }
    }
  }
  return { draft, stopped, endless: false }
}

/** The first step of a copied piece is the text of its file. A value that its options don't take (any more) is left out. */
async function runFile(
  draft: Draft,
  text: string,
  { seed, high, files, look, changes, materials }: NonNullable<Recipe['file']>,
  timeout: number,
): Promise<PropFault[]> {
  const run = async (options: Recipe['values']) => {
    const piece = { from: '', options, seed, changes }
    const around = () => ({ high, materials, looks: look ? [look] : [], roll: BY_ITSELF })
    return (await runProps([piece], { ...files, '': text }, { timeout, around }))(piece)!
  }
  let prop = await run(draft.values)
  const wrong = new Set(errorsIn(prop.faults).map(({ option }) => option))
  if (Object.keys(draft.values).some((name) => wrong.has(name)))
    prop = await run(Object.fromEntries(Object.entries(draft.values).filter(([name]) => !wrong.has(name))))
  const { parts = [], controls, name, lift, faults } = prop
  Object.assign(draft, { parts: named(parts), controls, ...(name && { name }), ...(lift !== undefined && { lift }) })
  return errorsIn(faults)
}

/** A size that was set for these parts, for others. */
export function stretched(size: [number, number, number], from: Part[], to: Part[]): [number, number, number] {
  const [was, now] = [partsSize(from), partsSize(to)]
  return size.map((n, i) => round((n * now[i]!) / was[i]!)) as [number, number, number]
}

/** The same piece with a control set to something else; undefined when nothing sensible comes out. */
export async function adjusted(
  object: Pick<HouseObject, 'recipe' | 'parts' | 'size'>,
  values: Recipe['values'],
  furniture: Own,
): Promise<{ parts: Part[]; recipe: Recipe; size?: HouseObject['size'] } | undefined> {
  if (!object.recipe) return undefined
  const recipe = { ...object.recipe, values: { ...object.recipe.values, ...values } }
  const until = Date.now() + ALL
  const { draft, stopped, endless } = await rebuild(recipe, furniture, until)
  // The one of before would take as long.
  if (!draft.parts.length || endless) return undefined
  if (stopped.length) {
    // The agent may have left a program that stops. But what it built then has to come out of it still.
    const before = await rebuild(object.recipe, furniture, until)
    if (before.endless) return undefined
    const names = (parts: Part[] | undefined) => JSON.stringify(parts?.map((part) => part.name))
    if (stopped.length > before.stopped.length || names(before.draft.parts) !== names(object.parts)) return undefined
  }
  const made = { parts: draft.parts, recipe: { ...recipe, controls: draft.controls } }
  // Stretched by hand: it stays as much larger or smaller than it is made.
  return object.size && object.parts ? { ...made, size: stretched(object.size, object.parts, draft.parts) } : made
}

/** Tries both ends of every slider and every choice, and says what goes wrong there and doesn't now. */
export async function tryControls(recipe: Recipe, hangs: boolean, furniture: Own): Promise<string[]> {
  // The person waits: what isn't tried by then isn't tried.
  const start = Date.now()
  const until = start + 3000
  const now = await rebuild(recipe, furniture)
  const usual = Date.now() - start
  const known = new Set(designProblems(now.draft.parts, hangs))
  const out: string[] = []
  for (const control of recipe.controls) {
    const tries =
      control.kind === 'number'
        ? [control.min!, control.max!]
        : control.kind === 'choice'
          ? control.options!
          : control.kind === 'switch'
            ? [!control.value]
            : []
    for (const value of tries) {
      if (Date.now() > until) return out
      if (value === control.value) continue
      const began = Date.now()
      const { draft, stopped, endless } = await rebuild(
        { ...recipe, values: { ...recipe.values, [control.name]: value } },
        furniture,
        until,
      )
      if (endless) {
        // Not when it only began too late.
        if (Date.now() - began > 500 + 4 * usual)
          out.push(`with ${control.name} = ${String(value)}: the program takes too long`)
        return out
      }
      const wrong = designProblems(draft.parts, hangs).filter((text) => !known.has(text))
      if (stopped.length > now.stopped.length) wrong.unshift('the program stops')
      if (wrong.length) out.push(`with ${control.name} = ${String(value)}: ${wrong.slice(0, 2).join('; ')}`)
    }
  }
  return out
}

/** What a program that made parts returns. Its last line is mostly a `part()`, and the name that gives is no answer. */
export const answerOf = (value: unknown, { parts }: Pick<Draft, 'parts'>): string[] =>
  value === undefined || value === null || parts.some(({ name }) => name === value)
    ? []
    : [typeof value === 'string' ? value : JSON.stringify(value)]
