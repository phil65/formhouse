/**
 * Changes by hand to what a program has made. Everything is made as if there were none, and they are laid over it: so
 * nothing else moves. One whose thing is gone does nothing and says so.
 */
import { entries, listOf } from './find.js'
import { overlaid } from './look.js'
import type { Change, Changes, House, HouseObject, Look, Part } from './schema.js'
import { validateObject } from './validate.js'

/** What is wrong with a change: the names that lead to it. */
export interface ChangeFault {
  /** `warning`: it does nothing. `error`: it can't be done, and the thing is as it was made. */
  severity: 'error' | 'warning'
  change: string[]
  message: string
}

const NAMED = 8
/** Nobody guesses which other one was meant. */
export const gone = (names: string[]): string => {
  const more = names.length > NAMED ? ` and ${names.length - NAMED} more` : ''
  return `there is none (any more), so this does nothing; there is ${names.slice(0, NAMED).join(', ') || 'nothing'}${more}`
}

const inline = (look: unknown): look is Look => typeof look === 'object' && look !== null

/** The thing with these fields: options, looks and changes one by one, all others in the place of its own; null takes one away. */
export function changed<T extends object>(item: T, fields: Change): T {
  const own = item as Record<string, unknown>
  const next = { ...own }
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue
    if (value === null) delete next[key]
    else if (key === 'options' || key === 'changes') next[key] = { ...(own[key] as object | undefined), ...value }
    else if (key === 'look' && inline(value) && inline(own.look)) next.look = overlaid([own.look, value])
    else next[key] = value
  }
  return next as T
}

/** Another file makes it, it is of another type, or its parts were replaced altogether. */
const isOther = ({ from, type, parts }: Change, was: Change): boolean =>
  from !== undefined ? from !== was.from : (type !== undefined && type !== was.type) || parts !== undefined
/** What of a change still counts below another one: options, product and mass were those of what it was. */
export function keptBelow(was: Change, over: Change): Change {
  const { options: _, changes: __, product: ___, mass: ____, ...rest } = was
  return isOther(over, was) ? rest : was
}

type Within = NonNullable<Change['changes']>
/** What makes these changes to what is in a thing of those its program gave it: only what is different. */
export const changesOver = (was: Within, now: Within): Within =>
  Object.fromEntries([
    ...Object.keys(was).flatMap((id) => (Object.hasOwn(now, id) ? [] : [[id, null] as const])),
    ...Object.entries(now).flatMap(([id, change]) => {
      const old = was[id]
      if (JSON.stringify(old) === JSON.stringify(change)) return []
      // What another file was told is none of its business.
      if (!change || typeof change !== 'object' || typeof old !== 'object' || !old?.changes || old.from !== change.from)
        return [[id, change] as const]
      return [[id, { ...change, changes: changesOver(old.changes, change.changes ?? {}) }] as const]
    }),
  ])
/** Once they are laid over those there is nothing left to take away. */
export const withoutGone = (changes: Within): Changes =>
  Object.fromEntries(
    Object.entries(changes).flatMap(([id, change]) => {
      if (change === null) return []
      const within = change === 'none' ? undefined : change.changes
      return [[id, within ? { ...(change as Change), changes: withoutGone(within) } : change] as const]
    }),
  )

/** Changes over changes: of the same thing field by field, and of one with another file only the new ones. */
export function laidOver(own: Changes, over: Changes): Changes
export function laidOver(own: Within, over: Within): Within
export function laidOver(own: Within, over: Within): Within {
  const next = { ...own }
  for (const [id, change] of Object.entries(over)) {
    const was = Object.hasOwn(own, id) ? own[id]! : 'none'
    if (was === 'none' || !was || !change || change === 'none') {
      next[id] = change
      continue
    }
    const kept = keptBelow(was, change)
    next[id] = {
      ...kept,
      ...change,
      ...(kept.options && change.options && { options: { ...kept.options, ...change.options } }),
      ...(kept.changes && change.changes && { changes: laidOver(kept.changes, change.changes) }),
      ...(inline(was.look) && inline(change.look) && { look: overlaid([was.look, change.look]) }),
    }
  }
  return next
}

/** The parts with one of them changed; `undefined`: there is no such part. */
export function changedParts(
  parts: readonly Part[],
  name: string,
  change: 'none' | Change,
): Part[] | { wrong: string } | undefined {
  const part = parts.find((one) => one.name === name)
  if (!part) return undefined
  if (change === 'none') return parts.filter((one) => one !== part)
  const next = changed(part, change)
  if (next.name !== name) return { wrong: 'its name stays: changes find it by that' }
  const [wrong] = validateObject({ type: 'custom', parts: [next] })
  if (wrong) return { wrong: wrong.replace(/^object "piece", part [^:]*: /, '') }
  return parts.map((one) => (one === part ? next : one))
}

/** What stays of a thing when another file makes it. */
const WHATEVER_IT_IS = [
  'id',
  'name',
  'note',
  'group',
  'floor',
  'position',
  'rotation',
  'outlet',
  'circuit',
  'look',
] as const
const pick = <T extends object>(item: T, keys: readonly (keyof T)[]): Partial<T> =>
  Object.fromEntries(keys.flatMap((key) => (item[key] === undefined ? [] : [[key, item[key]]]))) as Partial<T>
/**
 * What stays of a thing under a change that makes something else of it: its looks, size, product and mass were those of another
 * piece, or of another type, as `applyOps` has it.
 */
export function basisOf(item: HouseObject, { from, type }: { from?: unknown; type?: unknown }): HouseObject {
  if (from && from !== item.from) return { ...(pick(item, WHATEVER_IT_IS) as HouseObject), type: 'custom' }
  if (!type || type === item.type) return item
  const { look: _, ...own } = pick(item, [...WHATEVER_IT_IS, 'stands', 'on']) as HouseObject
  return { ...own, type: item.type }
}

/**
 * A house that a program has made with these changes, each by the id of a thing in it. One after which `wrongWith` finds
 * something is left out.
 */
export function changedHouse(
  house: House,
  changes: Changes,
  wrongWith: (house: House) => string | undefined,
): { house: House; faults: ChangeFault[] } {
  const faults: ChangeFault[] = []
  const items = Object.entries(changes)
  if (!items.length) return { house, faults }
  const draft = structuredClone(house)
  let applied = false
  for (const [id, change] of items) {
    const say = (message: string, path: string[] = [id], severity: ChangeFault['severity'] = 'error') =>
      faults.push({ severity, change: path, message })
    const all = entries(draft).filter(({ kind }) => kind !== 'house' && kind !== 'scene')
    const found = all.find((one) => one.id === id)
    const list = found && listOf(draft, found)
    if (!list) {
      say(gone(all.map((one) => one.id)), [id], 'warning')
      continue
    }
    const at = list.indexOf(found.item as { id: string })
    const prev = list[at]!
    if (change === 'none') list.splice(at, 1)
    else if (change.id !== undefined) {
      say('its id stays: changes find it by that')
      continue
    } else {
      const { changes: within, ...fields } = structuredClone(change)
      const own = found.item as HouseObject
      const item = changed(found.kind === 'object' ? basisOf(own, fields) : own, fields)
      if (within === null) {
        if (found.kind === 'object') delete item.changes
      } else if (within && !(found.kind === 'object' && (item.parts || item.from !== undefined))) {
        say('has nothing in it that could have changes of its own: name that here by its id')
        continue
      }
      const [broken] = within && item.parts ? validateObject({ type: item.type, parts: item.parts }) : []
      if (broken) {
        say(broken.replace(/^object "piece"[,:] /, ''))
        continue
      }
      if (within && item.from !== undefined) item.changes = withoutGone(laidOver(item.changes ?? {}, within))
      else if (within) {
        // Its programs would undo that.
        delete item.recipe
        for (const [name, one] of Object.entries(withoutGone(within))) {
          const parts = changedParts(item.parts!, name, one)
          if (!parts) say(gone(item.parts!.map((part, i) => part.name ?? String(i + 1))), [id, name], 'warning')
          else if ('wrong' in parts) say(parts.wrong, [id, name])
          else item.parts = parts
        }
      }
      list[at] = item
    }
    const wrong = wrongWith(draft)
    if (wrong) {
      if (change === 'none') list.splice(at, 0, prev)
      else list[at] = prev
      say(wrong)
    } else applied = true
  }
  return { house: applied ? draft : house, faults }
}
