/**
 * Pieces in files of their own, "armchair.prop.ts": a house names them, and somebody else runs their programs
 * (`fillProps`). Here is what comes out of that, and how it gets into a house for everything that only looks at one.
 */
import type { Fault, Problem } from './problem.js'
import type { Control, House, HouseObject, Part } from './schema.js'

/** What is wrong with a prop, said behind the name of its file: "stopped: there is no part …". */
export interface PropFault {
  message: string
  /** In its file. */
  line?: number
  /** The one of the house's `values` it is about. */
  value?: string
}

/** What a prop is with some values. Without parts it has `faults`. */
export interface Prop {
  parts?: Part[]
  /** What can be set, with the values of now. */
  controls: Control[]
  name?: string
  /** Its lower edge above the floor, where the house says nothing else. */
  lift?: number
  faults: PropFault[]
}

/** Finds what a thing of a house is, by its `from` and `values`; undefined when that is not known (yet). */
export type FindProp = (object: Pick<HouseObject, 'from' | 'values'>) => Prop | undefined

declare const FILLED: unique symbol
/**
 * A house with the parts of its props in it: to draw it, to measure it, to read it. It is no file: what changes, keeps or
 * checks one takes the house that was written, and refuses this one.
 */
export interface FilledHouse extends House {
  readonly [FILLED]: true
}
/** Any house but a filled one. */
export type WrittenHouse = House & { readonly [FILLED]?: never }

/** A house whose props have run. */
export interface Props {
  house: FilledHouse
  /** Errors at the things whose prop has one; the rest of the house can be shown. */
  problems: Problem[]
  of: FindProp
}

/** The lists of parts that came out of files. A copy of one is none: in a file that was saved they would be found. */
const putIn = new WeakSet<Part[]>()
export const isPutIn = (parts: Part[] | undefined): boolean => parts !== undefined && putIn.has(parts)

/** The same house with the parts of its props, as far as they are known. */
export function filled(house: WrittenHouse, of: FindProp): FilledHouse {
  refuseFilled(house)
  const objects = house.objects.map((object) => {
    const prop = object.from === undefined ? undefined : of(object)
    if (!prop?.parts) return object
    const { name, lift, parts } = prop
    putIn.add(parts)
    return { ...(name !== undefined && { name }), ...(lift !== undefined && { lift }), ...object, parts }
  })
  const same = objects.every((object, i) => object === house.objects[i])
  return (same ? house : { ...house, objects }) as House as FilledHouse
}

/** What is wrong with the props of a house, at the things that name them. */
export const propFaults = (house: House, of: FindProp): Fault[] =>
  house.objects.flatMap((object) => {
    const { id, from, values } = object
    const faults = from === undefined ? [] : (of(object)?.faults ?? [])
    return faults.map(({ message, line, value }) => ({
      message: `object "${id}": the file "${from}"${line === undefined ? '' : `, line ${line},`} ${message}`,
      ...(value === undefined ? { item: object, key: 'from' } : { item: values, key: value }),
    }))
  })

export const namesProps = ({ objects }: House): boolean => objects.some(({ from }) => from !== undefined)

/** For whoever has no types: what is filled in must not get into a file. What is no house is somebody else's matter. */
export function refuseFilled(house: unknown): void {
  const { objects } = (house ?? {}) as Partial<House>
  if (Array.isArray(objects) && objects.some((object) => object?.from !== undefined && isPutIn(object.parts)))
    throw new TypeError(
      'This house has the parts of its props filled in: change, keep and check the one that was written (to check it with them: checkHouse(house, { props: of }))',
    )
}

/** Puts props into a house while it is changed, thing by thing, and takes them out again. */
export class Guests {
  readonly #put = new Map<HouseObject, { parts: Part[]; lift: number | undefined }>()

  constructor(private readonly of: FindProp | undefined) {}

  enter(object: HouseObject): void {
    // Nothing is checked yet while a house is changed.
    if (typeof object.from !== 'string' || object.parts || object.recipe) return
    const { parts, lift } = this.of?.(object) ?? {}
    if (!parts) return
    putIn.add(parts)
    object.parts = parts
    const brought = object.lift === undefined ? lift : undefined
    if (brought !== undefined) object.lift = brought
    this.#put.set(object, { parts, lift: brought })
  }

  /** Its height is that of what it was put on or above: it stays, also when it is what the prop has by itself. */
  placed(object: HouseObject, place: { on?: unknown; above?: unknown } | undefined): void {
    const put = this.#put.get(object)
    if (put && (place?.on !== undefined || place?.above !== undefined)) put.lift = undefined
  }

  /** What was changed meanwhile stays. */
  leave(object: HouseObject): void {
    const put = this.#put.get(object)
    if (!put) return
    this.#put.delete(object)
    if (object.parts === put.parts) delete object.parts
    if (put.lift !== undefined && object.lift === put.lift) delete object.lift
  }
}
