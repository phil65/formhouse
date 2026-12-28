/**
 * Pieces in files of their own, "armchair.prop.ts": a house names them, and somebody else runs their programs
 * (`fillProps`). Here is what comes out of that, and how it gets into a house for everything that only looks at one.
 */
import type { Fault, Problem } from './problem.js'
import type { Control, House, HouseObject, Look, Part } from './schema.js'

/** What is wrong with a prop, said behind the name of its file: "stopped: part "leg", shape …". */
export interface PropFault {
  /** `warning`: the piece is as it should be, but its file has something in it that does nothing. */
  severity: 'error' | 'warning'
  message: string
  /** In its file. */
  line?: number
  /** The one of the house's `options` it is about. */
  option?: string
  /** The change by hand it is about: the names that lead to it. */
  change?: string[]
  /** It was stopped because it took too long. */
  endless?: true
}

/** What a prop is with some options. Without parts it has errors. */
export interface Prop {
  parts?: Part[]
  /** What can be set, with the values of now: from the options of its file. */
  controls: Control[]
  name?: string
  /** Its lower edge above the floor, where the house says nothing else. */
  lift?: number
  /** The files of what it puts on itself, and of what those do; also those that nobody has read. */
  puts?: string[]
  /** The one it came out of, where a look says which one stands for the kind. */
  file?: string
  /** The look it stood in, one of each list. */
  look?: Look
  faults: PropFault[]
}

/** What decides how a prop is made: its seed, or else its id, and where it stands: how high the room is, and the looks there. */
export type NamedProp = Pick<HouseObject, 'from' | 'options' | 'seed' | 'look' | 'changes' | 'floor'> &
  Partial<Pick<HouseObject, 'id' | 'position'>>
/** Finds what a thing of a house is; undefined when that is not known (yet). */
export type FindProp = (object: NamedProp) => Prop | undefined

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
  /** The files that its props put on themselves (`puts` of each), which `filesOf` can't know. */
  puts: string[]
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

/**
 * The errors in the props of a house, at the things that name them. The warnings are about changes by hand that do nothing;
 * others are for who writes the file.
 */
export const propFaults = (house: House, of: FindProp, severity: PropFault['severity'] = 'error'): Fault[] =>
  house.objects.flatMap((object) => {
    const { id, from, options, changes } = object
    const { faults = [], file = from } = (from === undefined ? undefined : of(object)) ?? {}
    return faults.flatMap((fault): Fault[] => {
      if (fault.severity !== severity || (severity === 'warning' && !fault.change)) return []
      const { message, line, option, change } = fault
      const kind = severity === 'warning' ? { kind: 'piece' as const, id } : {}
      if (change) {
        const said = `object "${id}": changes "${change.join('.')}": ${message}`
        return [{ message: said, item: changes, key: change[0]!, ...kind }]
      }
      return [
        {
          message: `object "${id}": the file "${file}"${line === undefined ? '' : `, line ${line},`} ${message}`,
          ...(option === undefined ? { item: object, key: 'from' } : { item: options, key: option }),
        },
      ]
    })
  })

export const errorsIn = (faults: PropFault[]): PropFault[] => faults.filter(({ severity }) => severity === 'error')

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

  /** Whether it is another piece on the floor it came to: it may be as high as the room. */
  isOther(object: HouseObject): boolean {
    const put = this.#put.get(object)
    if (typeof object.from !== 'string' || object.recipe || (object.parts && !put)) return false
    return this.of?.(object)?.parts !== put?.parts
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
