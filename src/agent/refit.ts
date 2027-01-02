import { find } from '../house/find.js'
import type { FindPiece } from '../house/edit.js'
import { isPieceChoice } from '../house/look.js'
import type { Control, House, HouseObject, Recipe } from '../house/schema.js'
import { adjusted, ALL, rangeOf, settled } from './carpentry.js'
import type { Furniture } from '../house/furniture.js'
import { type Bag, isBag } from './program.js'

type Piece = Pick<HouseObject, 'recipe' | 'parts' | 'size'>
type Made = Awaited<ReturnType<typeof adjusted>>

/** What an agent is told of a control: what it is set to, and what it can be. */
export const settable = (controls: Control[]) =>
  controls.map(({ initial: _, whole: __, step: ___, ...control }) => control)

/** Throws when a control can't be that. */
function refuse(control: Control, value: unknown): void {
  const fits =
    control.means === 'piece'
      ? isPieceChoice(value)
      : typeof value === typeof control.value &&
        settled(control, value) === value &&
        (!control.whole || Number.isInteger(value))
  if (fits) return
  const range = control.kind === 'switch' ? 'it is true or false' : rangeOf(control)
  throw new Error(`"${control.name}" can't be ${JSON.stringify(value)}, ${range}${control.whole ? ', whole' : ''}`)
}

/** The new values; null: as it was made. */
function valuesOf({ controls }: Recipe, options: Bag): Recipe['values'] {
  const next: Recipe['values'] = {}
  for (const [name, value] of Object.entries(options)) {
    const control = controls.find((one) => one.name === name)
    if (!control) {
      const all = controls.map((one) => one.name).join(', ')
      throw new Error(all ? `there is no option "${name}"; there is ${all}` : `it has no options`)
    }
    if (value === null) next[name] = control.initial ?? control.value
    else {
      refuse(control, value)
      next[name] = value as Control['value']
    }
  }
  return next
}

/** A piece with other options, for a picture of it. */
export async function withOptions<T extends Piece>(
  what: string,
  piece: T,
  options: Bag,
  furniture?: Pick<Furniture, 'list' | 'find'>,
): Promise<T> {
  if (!piece.recipe) throw new Error(`${what}: it has no options`)
  const made = await adjusted(piece, named(what, piece.recipe, options), furniture)
  if (!made) throw new Error(`${what}: with these options its programs build nothing`)
  return { ...piece, ...made }
}

/** The same, and what is refused says of which piece. */
function named(what: string, recipe: Recipe, options: Bag): Recipe['values'] {
  try {
    return valuesOf(recipe, options)
  } catch (error) {
    throw new Error(`${what}: ${(error as Error).message}`, { cause: error })
  }
}

/**
 * `options` of pieces that programs of the workshop made, in the ops of an agent. Such a piece is built again, which
 * takes its time, but ops are applied at once: so the first time a piece stays as it is, `make` builds what was asked
 * for, and then the agent's program runs again.
 */
export class Refit {
  #furniture: Pick<Furniture, 'list' | 'find'> | undefined
  #made = new Map<string, Made>()
  #wanted = new Map<string, { piece: Piece; values: Recipe['values'] }>()
  #until: number | undefined

  constructor(furniture?: Pick<Furniture, 'list' | 'find'>) {
    this.#furniture = furniture
  }

  /** Whether something was asked for that isn't built yet. */
  get isOpen(): boolean {
    return this.#wanted.size > 0
  }

  /** Builds what was asked for since the last time. */
  async make(): Promise<void> {
    this.#until ??= Date.now() + ALL
    for (const [key, { piece, values }] of this.#wanted) {
      if (Date.now() > this.#until)
        throw new Error(
          'Nothing was changed: building the pieces with these options takes too long. Set fewer at once.',
        )
      this.#made.set(key, await adjusted(piece, values, this.#furniture))
    }
    this.#wanted.clear()
  }

  /** The ops with the parts of the pieces in place of their `options`. */
  ops(house: House, ops: unknown, findPiece: FindPiece): unknown {
    /** Pieces as the ops before in the same list leave them. */
    const later = new Map<string, Piece>()
    if (!Array.isArray(ops)) return this.#op(house, ops, findPiece, later)
    return ops.map((op) => this.#op(house, op, findPiece, later))
  }

  #op(house: House, op: unknown, findPiece: FindPiece, later: Map<string, Piece>): unknown {
    if (!isBag(op) || !isBag(op.item)) return op
    const { options, ...item } = op.item
    const own = typeof item.type === 'string' ? findPiece(item.type) : undefined
    const id = String(op.op === 'set' ? op.id : item.id)
    if (own) later.set(id, own)
    if (!isBag(options) || item.from !== undefined || item.recipe !== undefined) return op
    const there = op.op === 'set' ? find(house, id, 'object') : undefined
    const piece = own ?? later.get(id) ?? (there?.item as HouseObject | undefined)
    // From a file: the host runs that one.
    if (!piece?.recipe) return op
    const what = own ? String(item.type) : id
    const values = named(what, piece.recipe, options as Bag)
    const { base, steps, file } = piece.recipe
    const key = JSON.stringify([base, steps, file, piece.recipe.values, values, piece.size, piece.size && piece.parts])
    if (!this.#made.has(key)) {
      this.#wanted.set(key, { piece: { recipe: piece.recipe, parts: piece.parts, size: piece.size }, values })
      return { ...op, item }
    }
    const made = this.#made.get(key)
    if (!made) throw new Error(`${what}: with these options its programs build nothing`)
    later.set(id, { ...piece, ...made })
    return { ...op, item: { ...made, ...item } }
  }
}
