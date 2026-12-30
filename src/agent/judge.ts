/** What a program of an agent asks a decision model, which the app hands in: nothing here knows one or asks a network. */
import type { Signal } from '../sandbox/code.js'
import type { Decide } from '../scenery/sentence/answers.js'
import type { PlaceQuestion } from '../scenery/sentence/asked.js'
import { isBag } from './program.js'

/** Requests of one program: each costs the person something and takes some 0.4 s of its 30, and a loop may have no end. */
export const MOST_QUESTIONS = 40
const LONGEST = 50_000

const HOW =
  'judge(what, "The bed stands against a wall."), or judge(what, "Which one is it?", {a: "what a means", b: "…"})'

export interface Judgment {
  state: string
  question: PlaceQuestion
}

/** What is asked for these arguments. Throws when they make no question: then nobody was asked. */
export function judgmentOf([about, text, choices]: readonly unknown[]): Judgment {
  const state = typeof about === 'string' ? about : JSON.stringify(about)
  if (!state?.trim()) throw new Error(`there is nothing to judge: ${HOW}`)
  if (state.length > LONGEST)
    throw new Error(`that is ${state.length} characters to judge, ${LONGEST} at most: give only what matters`)
  if (typeof text !== 'string' || !text.trim()) throw new Error(`the statement is missing: ${HOW}`)
  if (choices === undefined || choices === null) return { state, question: { type: 'noul', instructions: text } }
  if (
    !isBag(choices) ||
    Object.keys(choices).length < 2 ||
    !Object.values(choices).every((one) => typeof one === 'string')
  )
    throw new Error(`choices are two or more names, each with what it means: ${HOW}`)
  return { state, question: { type: 'choice', instructions: text, criteria: choices as Record<string, string> } }
}

const isShare = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1

/** From 0 to 1 how probable the statement is; of choices the name of the one that fits best. */
export async function judged(decide: Decide, { state, question }: Judgment, signal?: Signal): Promise<number | string> {
  const { answers } = await decide({ state, questions: { it: question } }, { signal: signal as AbortSignal })
  const said = answers?.it
  const answer = said?.type === 'refusal' ? undefined : said
  if (question.type === 'choice') {
    const [best] = Object.entries(answer?.probabilities ?? {})
      .filter(([name, share]) => Object.hasOwn(question.criteria, name) && isShare(share) && share > 0)
      .sort((a, b) => b[1]! - a[1]!)
    const name = best?.[0] ?? answer?.choice
    if (name !== undefined && Object.hasOwn(question.criteria, name)) return name
  } else if (isShare(answer?.noul)) return answer.noul
  throw new Error('the model gave no answer to that: put it another way, or decide by the numbers')
}
