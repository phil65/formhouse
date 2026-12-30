/** What a piece and its parts are: chosen from lists by a decision model that sees them. */
import type { Answer, Asker, Question, Said } from './ask'
import {
  FURNITURE,
  type FurnitureName,
  LOOKS,
  type LookName,
  type PartName,
  PARTS,
  type Stuff,
  STUFFS,
} from './furniture'
import type { Shape } from './mesh'
import { type Kind, sizeOf } from './pieces'
import { sheet } from './picture'

export interface NamedKind {
  bits: Kind
  what: PartName
  stuff: Stuff
}
export interface Names {
  furniture: FurnitureName
  look: LookName
  kinds: NamedKind[]
  /** What the answers say against each other, or were not sure about: for somebody to look at. */
  doubts: string[]
}

/** Below that an answer was a guess. */
const SURE = 0.5
/** More kinds than that in one piece are asked about by size, the largest first; the rest are trims. */
const MOST = 26

const cm = (v: number) => Math.round(v * 100)
const span = (low: number, high: number) => `${cm(low)} to ${cm(high)}`

function saidOf(kind: Kind): string {
  const { shape, fits } = kind[0]!
  const [w, d, h] = sizeOf(shape).map((v) => Math.round(v * 1000) / 10)
  const { low, high, color, metal } = shape
  const more = kind.length > 1 ? `, ${kind.length} of them` : ''
  return `${w} wide, ${d} deep, ${h} high, a ${fits[0]!.part.shape}${more}; the first is ${span(low[0], high[0])} across, ${span(low[1], high[1])} from front to back, ${span(low[2], high[2])} above the floor; color ${color}${metal > 0.6 ? ', shines like metal' : ''}`
}

export async function namesOf(asker: Asker, about: string, shapes: readonly Shape[], kinds: Kind[]): Promise<Names> {
  const size = (kind: Kind) => Math.max(...sizeOf(kind[0]!.shape)) * Math.cbrt(kind.length)
  const asked = new Set(kinds.toSorted((a, b) => size(b) - size(a)).slice(0, MOST))
  const whole = shapes.reduce((most, { high }) => Math.max(most, high[2]), 0)
  const state: Said[] = [
    `A piece of furniture, ${cm(whole)} cm high. What its maker says of it:\n${about}\nIt is seen from the front, the right side, and at an angle:`,
    sheet([shapes], { cell: 320, views: ['front', 'right', 'angle'] }),
  ]
  const questions: Record<string, Question> = {
    furniture: {
      type: 'choice',
      instructions: 'What is this piece of furniture?',
      criteria: Object.fromEntries(Object.entries(FURNITURE).map(([name, { is }]) => [name, is])),
    },
    look: { type: 'choice', instructions: 'Which style does it have?', criteria: LOOKS },
  }
  const all = kinds.flat()
  for (const [i, kind] of kinds.entries()) {
    if (!asked.has(kind)) continue
    const own = new Set(kind.map(({ shape }) => shape))
    const painted = all.map(({ shape }) => ({ ...shape, color: own.has(shape) ? '#e8281e' : '#d9d6cf' }))
    state.push(`Part ${i}, red in the next picture: ${saidOf(kind)}`)
    state.push(sheet([painted], { cell: 240, views: ['front', 'angle', 'behind'] }))
    questions[`is-${i}`] = { type: 'choice', instructions: `What is part ${i}, the red one after its name?`, criteria: PARTS } // prettier-ignore
    questions[`of-${i}`] = { type: 'choice', instructions: `What is part ${i} made of, as one sees it in the first picture?`, criteria: STUFFS } // prettier-ignore
  }
  const answers = await asker.ask(state, questions)
  const doubts: string[] = []
  // An answer is one of the names asked for, the asker sees to that. `otherwise`: for what wasn't asked.
  const chosen = <Name extends string>(key: string, otherwise: Name): Name => {
    const answer: Answer | undefined = answers[key]
    if (!answer) return otherwise
    const { choice, probabilities } = answer
    const sure = probabilities?.[choice!] ?? 1
    if (sure < SURE) doubts.push(`${key} is "${choice}" with only ${Math.round(sure * 100)} %`)
    return choice as Name
  }
  const named = kinds.map((bits, i): NamedKind => ({
    bits,
    what: chosen(`is-${i}`, 'trim'),
    stuff: chosen(`of-${i}`, bits[0]!.shape.metal > 0.6 ? 'metal' : 'painted'),
  }))
  // One color that is said to be two things: it stays what was said.
  const colors = new Map<string, Map<Stuff, number[]>>()
  for (const [i, { bits, stuff }] of named.entries()) {
    const own = colors.get(bits[0]!.shape.color) ?? new Map<Stuff, number[]>()
    colors.set(bits[0]!.shape.color, own.set(stuff, [...(own.get(stuff) ?? []), i]))
  }
  for (const [color, stuffs] of colors)
    if (stuffs.size > 1)
      doubts.push(
        `${color} is ${[...stuffs].map(([stuff, parts]) => `${stuff} (parts ${parts.join(', ')})`).join(' and ')}`,
      )
  return { furniture: chosen('furniture', 'other'), look: chosen('look', 'modern'), kinds: named, doubts }
}

/** Without asking anybody: by where a part is and what the file says of its material. */
export function drafted(kinds: readonly Kind[]): Names {
  const all = kinds.flat().map(({ shape }) => shape)
  const low = [0, 1].map((k) => Math.min(...all.map((shape) => shape.low[k]!)))
  const high = [0, 1, 2].map((k) => Math.max(...all.map((shape) => shape.high[k]!)))
  const wide = high[0]! - low[0]!
  const whatOf = (shape: Shape): PartName => {
    const [w, d, h] = sizeOf(shape)
    const [long, thin] = [Math.max(w, d), Math.min(w, d)]
    if (shape.low[2] < 0.04 && h > 0.1 && long < Math.min(0.2, 0.6 * h)) return 'leg'
    if (h < 0.08 && w * d > 0.4 * wide * (high[1]! - low[1]!)) return shape.high[2] > high[2]! - 0.002 ? 'top' : 'shelf'
    if (h > 0.5 * high[2]! && thin < 0.05) return w < d ? 'side' : 'back'
    return long > 6 * Math.max(h, thin) ? 'rail' : 'trim'
  }
  const stuffOf = ({ material, color, metal }: Shape): Stuff => {
    if (/velvet|fabric|cloth|textile|upholster/i.test(material)) return 'fabric'
    if (/leather/i.test(material)) return 'leather'
    if (metal > 0.6 || /metal|steel|iron|brass|chrome/i.test(material)) return 'metal'
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16)) as [number, number, number]
    const isBrown = r > g && g > b && r - b > 0.25 * r && r < 235
    return isBrown || /wood|oak|walnut|pine|birch/i.test(material) ? 'wood' : 'painted'
  }
  const named = kinds.map((bits) => ({ bits, what: whatOf(bits[0]!.shape), stuff: stuffOf(bits[0]!.shape) }))
  return { furniture: 'other', look: 'modern', kinds: named, doubts: [] }
}
