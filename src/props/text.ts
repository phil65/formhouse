/** The way back: a piece that is in a house, as the text of a file. */
import { BY_ITSELF } from '../house/look.js'
import type { Prop } from '../house/props.js'
import type { Changes, Control, HouseObject, Look, Part, Product, Recipe } from '../house/schema.js'
import { named } from '../house/workshop.js'
import { isMultiple, MOST_OPTIONS, type OptionValues } from '../sandbox/options.js'
import { runProps, USUAL_HIGH } from './fill.js'

export type PropText =
  | {
      text: string
      /** How it is set in the house, where that differs from the file's own. */
      options: OptionValues
      /** Of a copy of a file: with it the piece is the same again. */
      seed?: number | string
      /** Of a copy, too: the files it puts on itself, by the names it has for them. */
      files?: Record<string, string>
      /** The look it stood in, and the changes by hand to it. */
      look?: Look
      changes?: Changes
      /** What the thing says of itself and its file doesn't, or says otherwise: it belongs beside `from`. */
      product?: Product
      mass?: number
      /** Why the file has only the parts as they are now, and no options. Not there when the piece had none either. */
      fixed?: string
      problem?: never
    }
  | { problem: string; text?: never }

/**
 * The file of a piece, with options for its sliders when it has programs; `{ op: 'set', id, item: { from, options, seed, product, mass } }`
 * then names it in the house. `problem`: why it can't be one.
 */
export async function propText(
  object: Pick<HouseObject, 'type' | 'name' | 'as' | 'parts' | 'recipe' | 'product' | 'mass'>,
): Promise<PropText> {
  const { type, name, parts, recipe, product, mass } = object
  if (type !== 'custom' || !parts?.length) return { problem: 'only a piece made of parts can be a file' }
  let fixed: string | undefined
  if (recipe?.steps.length) {
    const made = await fromRecipe(recipe, metaOf(object))
    if (typeof made === 'string') fixed = made
    else {
      const { wrong, prop } = await differs(made, parts, recipe)
      if (!wrong) {
        // A copy of a file: that says what it did.
        const isNew = (key: 'product' | 'mass') =>
          object[key] !== undefined && JSON.stringify(object[key]) !== JSON.stringify(prop[key])
        return { ...made, ...(isNew('product') && { product }), ...(isNew('mass') && { mass }) }
      }
      fixed = wrong
    }
  }
  const text = metaOf(object) + asTheyAre(name, parts, object.as)
  const { wrong } = await differs({ text, options: {} }, parts)
  return wrong ? { problem: wrong } : { text, options: {}, ...(fixed !== undefined && { fixed }) }
}

/** Whether the file makes something else than these parts. */
async function differs(made: PropText, parts: Part[], recipe?: Recipe): Promise<{ wrong?: string; prop: Prop }> {
  const { text = '', options, seed, files, look, changes } = made as Exclude<PropText, { problem: string }>
  const thing = { from: '', options, seed, changes }
  const around = () => ({ high: recipe?.file?.high ?? USUAL_HIGH, looks: look ? [look] : [], roll: BY_ITSELF })
  const prop = (await runProps([thing], { ...files, '': text }, { around }))(thing)!
  const wrong = prop.faults.find(({ severity }) => severity === 'error')
  if (wrong) return { wrong: `as a file it ${wrong.message}`, prop }
  if (isSame(prop.parts!, named(parts))) return { prop }
  return { wrong: 'its programs make something else than its parts by now', prop }
}

/** What the thing says of itself, for every one from the file. */
function metaOf({ product, mass }: Pick<HouseObject, 'product' | 'mass'>): string {
  if (product === undefined && mass === undefined) return ''
  return `export const meta = ${literal({ ...(product && { product }), ...(mass !== undefined && { mass }) })} as const\n\n`
}

/** With what the file has instead of the functions of the workshop; or why that can't be. */
async function fromRecipe(recipe: Recipe, meta: string): Promise<Exclude<PropText, { problem: string }> | string> {
  const { steps, values, file } = recipe
  // What doesn't fit any more counts as what fits best, and what is gone not at all.
  const { rebuild } = await import('../agent/carpentry.js')
  const now = (await rebuild(recipe, undefined)).draft.controls
  const first = (await rebuild({ ...recipe, values: {} }, undefined)).draft.controls
  const own = (control: Control) => first.find(({ name }) => name === control.name)?.value ?? control.value
  const set = now.filter((control) => Object.hasOwn(values, control.name) && control.value !== own(control))
  if (file) {
    if (steps.length > 1) return 'it was changed since it was copied from its file'
    const { seed, files, look, changes } = file
    const options = Object.fromEntries(set.map(({ name, value }) => [name, value]))
    return {
      text: steps[0]!,
      options,
      seed,
      ...(files && { files }),
      ...(look && { look }),
      ...(changes && { changes }),
    }
  }
  const { globalsOf } = await import('../sandbox/code.js')
  const used = steps.map(globalsOf)
  const missing = ONLY_THERE.find((name) => used.flat().includes(name))
  if (missing) return `its programs use ${missing}(), which only the workshop has`
  const all = [...now, ...first.filter(({ name }) => !now.some((one) => one.name === name))].slice(0, MOST_OPTIONS)
  const names = optionNames(all.map(({ name }) => name))
  return {
    text: fileOf(
      recipe,
      all.map((control) => ({ name: names.get(control.name)!, control, own: own(control) })),
      names,
      used,
      meta,
    ),
    options: Object.fromEntries(set.flatMap(({ name, value }) => (names.has(name) ? [[names.get(name)!, value]] : []))),
  }
}

const ONLY_THERE = ['mine', 'box']
/** The others, as they are in a file. `made` has the parts by their names. */
const WORDS: Record<string, string> = {
  param: 'param: (name: string, value: any) => set[names[name.trim()] ?? name.trim()] ?? value,',
  part: `part: (name: string, fields: any) => {
      const all = Object.entries({ ...made.get(name), ...fields }).filter(([, value]) => value !== null && value !== undefined)
      made.set(name, Object.fromEntries(all))
      return name
    },`,
  parts: 'parts: () => [...made].map(([name, fields]) => ({ ...fields, name })),',
  // The rest is said by the thing itself, not by its file.
  piece:
    'piece: ({ name, lift }: any) => void Object.assign(about, name && { name }, lift !== undefined && { lift: lift ?? undefined }),',
  clear: 'clear: () => made.clear(),',
  remove: 'remove: (names: any) => pick(names).forEach((name) => made.delete(name)),',
  move: `move: (names: any, by: number[]) => {
      const moved = pick(names)
      const stay = new Set([...made].filter(([name]) => !moved.includes(name)).map(([, { joint }]) => joint?.name))
      const to = (one: any) => ({ ...one, at: (one.at ?? [0, 0, 0]).map((n: number, i: number) => n + by[i]!) })
      for (const name of moved) {
        const { cut, joint, ...fields } = made.get(name)
        const hinge = joint?.at && !stay.has(joint.name) ? to(joint) : joint
        made.set(name, { ...to(fields), ...(cut && { cut: cut.map(to) }), ...(joint && { joint: hinge }) })
      }
    },`,
  arc: `arc: ({ center = [0, 0], radius, from = 0, to = 360, z = 0 }: any) => {
      const exact = (value: number) => Math.round(value * 1e6) / 1e6 + 0
      const count = Math.ceil(Math.abs(to - from) / 90)
      const each = (to - from) / count
      const at = (degrees: number, far: number) => {
        const angle = (degrees * Math.PI) / 180
        return [exact(center[0] + far * Math.cos(angle)), exact(center[1] + far * Math.sin(angle)), z]
      }
      const outside = radius / Math.cos((each * Math.PI) / 360)
      const path = Array.from({ length: count }, (_, i) => at(from + each * (i + 0.5), outside))
      if (Math.abs(to - from) === 360) return { path, bend: exact(radius), closed: true }
      return { path: [at(from, radius), ...path, at(to, radius)], bend: exact(radius) }
    },`,
  problems: 'problems: () => [],',
  setParam: 'setParam: () => undefined,',
  look: 'look: () => undefined,',
  show: 'show: () => undefined,',
}
const PICK = `  const pick = (names: any): string[] =>
    [names].flat().flatMap((one) => {
      const text = String(one?.name ?? one)
      return [...made.keys()].filter((name) => (text.endsWith('*') ? name.startsWith(text.slice(0, -1)) : name === text))
    })
`
const TYPES = /^[ \t]*import\s+(?:type\s|\{\s*type\s)[^'";]*(['"])[^'"\n]*\1[ \t]*;?[ \t]*\n?/gm

/**
 * One program after the other, each with names of its own. Nothing is changed in them: they get functions that do in the
 * file what those of the workshop do there.
 */
function fileOf(
  { base, steps }: Recipe,
  all: { name: string; control: Control; own: Control['value'] }[],
  names: Map<string, string>,
  used: (readonly string[])[],
  meta: string,
): string {
  // In a function there can be no import.
  const types = new Set(steps.flatMap((step) => step.match(TYPES) ?? []).map((line) => `${line.trim()}\n`))
  const words = Object.keys(WORDS).filter((name) => used.flat().includes(name))
  const renamed = [...names].filter(([name, option]) => name !== option)
  const programs = steps.map((step, i) => {
    const text = step.replace(TYPES, '').trim()
    const own = words.filter((name) => used[i]!.includes(name)).join(', ')
    return /\bawait\b/.test(text)
      ? `  await (async ({ ${own} }) => {\n${text}\n  })(workshop)\n`
      : `  ;(({ ${own} }) => {\n${text}\n  })(workshop)\n`
  })
  const before = named(base ?? []).map(({ name, ...fields }) => `[${JSON.stringify(name)}, ${literal(fields)}]`)
  const isLater = programs.some((text) => text.startsWith('  await'))
  return [
    ...types,
    meta,
    all.length ? `export const options = {\n` : '',
    ...all.map((one) => `  ${one.name}: ${literal(optionOf(one))},\n`),
    all.length ? `} as const\n\n` : '',
    `export default ${isLater ? 'async ' : ''}function (_where: unknown, _dice: unknown, set: Record<string, any>) {\n`,
    `  const about: { name?: string; lift?: number } = {}\n`,
    `  const made = new Map<string, any>(${before.length ? `[\n    ${before.join(',\n    ')},\n  ]` : ''})\n`,
    words.includes('param') ? `  const names: Record<string, string> = ${literal(Object.fromEntries(renamed))}\n` : '',
    words.some((name) => name === 'remove' || name === 'move') ? PICK : '',
    `  // What the programs below had in the workshop.\n`,
    `  const workshop = {\n${words.map((name) => `    ${WORDS[name]}\n`).join('')}  }\n`,
    ...programs,
    `  return { ...about, parts: [...made].map(([name, fields]) => part(name, fields)) }\n}\n`,
  ].join('')
}

function optionOf({ name, control, own }: { name: string; control: Control; own: Control['value'] }) {
  const { kind, min = 0, max = 1, step, whole, options = [] } = control
  const title = control.name === name ? {} : { title: control.name }
  if (kind === 'switch') return { type: 'boolean', default: own, ...title }
  if (kind === 'color') return { type: 'string', format: 'color', default: own, ...title }
  if (kind === 'choice') return { type: 'string', enum: [...new Set(options)], default: own, ...title }
  const even =
    step !== undefined && [min, max, own as number, control.value as number].every((n) => isMultiple(n, step))
  return {
    type: whole ? 'integer' : 'number',
    minimum: min,
    maximum: max,
    ...(even && { multipleOf: step }),
    default: own,
    ...title,
  }
}

/** "cushion color" is `cushionColor`: a name one can write behind `set.`. */
function optionNames(names: string[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const name of names) {
    const [first = '', ...rest] = name
      .normalize('NFD')
      .split(/[^a-z\d]+/i)
      .filter(Boolean)
    const word = [first, ...rest.map((one) => one[0]!.toUpperCase() + one.slice(1))].join('').slice(0, 36)
    const own = /^[a-z]\w*$/i.test(name) && name.length <= 40 ? name : /^[a-z]/i.test(word) ? word : `option${word}`
    let free = own
    for (let i = 2; [...out.values()].includes(free); i++) free = `${own}${i}`
    out.set(name, free)
  }
  return out
}

/** As one writes it: names without quotes. */
const literal = (fields: object) => {
  const written = Object.entries(fields).map(
    ([key, value]) => `${/^[a-z_]\w*$/i.test(key) ? key : JSON.stringify(key)}: ${JSON.stringify(value)}`,
  )
  return written.length ? `{ ${written.join(', ')} }` : '{}'
}

function asTheyAre(name: string | undefined, parts: Part[], as?: string): string {
  const calls = named(parts).map(({ name, ...fields }) => `      part(${JSON.stringify(name)}, ${literal(fields)}),\n`)
  const own = (name ? `    name: ${JSON.stringify(name)},\n` : '') + (as ? `    as: ${JSON.stringify(as)},\n` : '')
  return `export default function () {\n  return {\n${own}    parts: [\n${calls.join('')}    ],\n  }\n}\n`
}

/** To a tenth of a millimetre: so exact a file is. */
function isSame(a: Part[], b: Part[]): boolean {
  const plain = (parts: Part[]) =>
    JSON.stringify(
      parts.map((part) => Object.entries(part).sort(([x], [y]) => (x < y ? -1 : 1))),
      (_, value: unknown) => (typeof value === 'number' ? Math.round(value * 1e4) / 1e4 + 0 : value),
    )
  return plain(a) === plain(b)
}
