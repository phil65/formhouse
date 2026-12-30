/** Writes a program, tries each of its options at both ends, and writes it again without those that don't work. */
import type { Part } from '../../src/house/schema'
import { checkProp } from '../../src/index'
import type { Shape } from './mesh'
import type { Names } from './names'
import { programOf } from './program'
import { NAMES } from './stretch'

export interface End {
  /** `width 1.6`. */
  name: string
  parts: Part[]
}
export interface Tried {
  text: string
  parts: Part[]
  size: number[]
  /** The piece with each option at each end. */
  ends: End[]
  notes: string[]
  /** What the checks found in the piece as it is. */
  problems: string[]
}

/** A door has a gap of some millimetres all around: it hangs on hinges that nobody sees, and is not "in the air". */
const isGap = (message: string) =>
  message.startsWith('in the air') &&
  !/ and \d+ more$/.test(message) &&
  [...message.matchAll(/([\d.]+) (mm|cm)/g)].every(([, much, unit]) => Number(much) * (unit === 'cm' ? 10 : 1) < 8)

/** The same is wrong with the same parts, by whatever length. */
const alike = (message: string) => message.replace(/[\d.]+/g, '#')

export async function triedOut(names: Names, shapes: readonly Shape[], credit?: string): Promise<Tried> {
  const without = new Set<string>()
  const lost: string[] = []
  for (;;) {
    const { text, options, notes } = programOf(names, shapes, { without, ...(credit && { credit }) })
    const { parts, size, problems } = await checkProp(text)
    if (!parts || !size) throw new Error(`it makes no piece: ${problems.map(({ message }) => message).join('; ')}`)
    const wrong = problems.map(({ message }) => message).filter((message) => !isGap(message))
    const known = new Set(wrong.map(alike))
    const ends: End[] = []
    const failed = async (values: Record<string, number>): Promise<string | undefined> => {
      const end = await checkProp(text, { options: values })
      const name = Object.entries(values).map(([key, value]) => `${key} ${value}`).join(', ') // prettier-ignore
      if (!end.parts || !end.size) return `${name}: ${end.problems[0]?.message}`
      const worse = end.problems.find(({ message }) => !known.has(alike(message)) && !isGap(message))
      if (worse) return `${name}: ${worse.message}`
      for (const [key, value] of Object.entries(values)) {
        const k = NAMES.indexOf(key as 'width')
        const was = Number(/default: ([\d.]+)/.exec(text.split(`  ${key}: {`)[1]!)![1])
        if (k >= 0 && Math.abs(end.size[k]! - value - (size[k]! - was)) > 0.015)
          return `${name}: it is ${end.size[k]!.toFixed(2)} m then`
      }
      ends.push({ name, parts: end.parts })
      return undefined
    }
    let worst: string | undefined
    for (const [name, both] of Object.entries(options))
      for (const value of new Set(both)) {
        const why = await failed({ [name]: value })
        if (!why) continue
        worst ??= name
        lost.push(`no option "${name}": ${why}`)
      }
    // All of them at once, small and large.
    for (const end of worst ? [] : [0, 1]) {
      const values = Object.fromEntries(Object.entries(options).map(([name, both]) => [name, both[end]!]))
      if (Object.keys(values).length < 2) break
      const why = await failed(values)
      if (!why) ends.pop()
      else {
        worst ??= Object.keys(options).at(-1)
        lost.push(`not with all others: ${why}`)
      }
    }
    if (!worst) return { text, parts, size, ends, notes: [...notes, ...lost], problems: wrong }
    without.add(worst)
  }
}
