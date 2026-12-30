/** What `bestOfMany` is asked for and what it gives back. Nothing here is about houses. */
import type { Signal } from '../sandbox/code.js'

/** As a piece, a room, a house and a place have one. */
export type Seed = number | string

/** For what may take long: an `AbortSignal` to hand on. */
export interface Work {
  signal?: Signal
}

/** What one of the many is made from. */
export interface From<O> {
  seed: Seed
  options: O
}

/** One that was made and that no check dropped. */
export interface Candidate<T, O> extends From<O> {
  made: T
  /** The numbers of `measure`, by name. */
  measures: Record<string, number>
  /** What the judges said of it, by name: empty until they were asked. */
  judged: Record<string, number>
}

/** Yes, or the reason as a text: it is dropped. */
export type Drop<T, O> = (made: T, from: From<O>) => Verdict | Promise<Verdict>
export type Verdict = string | boolean | null | undefined

export type Measure<T, O> = (made: T, from: From<O>) => number | Promise<number>

/** How true a statement is of one, as a number: more is better unless `least` is asked for. */
export interface Rate<T, O> {
  rate: (one: Candidate<T, O>, work: Work) => number | Promise<number>
}
/** `a`, `b`, or how sure it is of `a` from 0 to 1: more than 0.5 names `a`, less names `b`, and 0.5 names neither. */
export type Preference = 'a' | 'b' | number
/**
 * "A or B?" for two of the short list. Each pair is asked both ways round, and what comes out is the share of its
 * comparisons that one won, from 0 to 1. Two orders that name the same one: it won by the mean of how sure they were.
 * Two that name different ones: half a win each, however sure they were.
 */
export interface Prefer<T, O> {
  prefer: (a: Candidate<T, O>, b: Candidate<T, O>, work: Work) => Preference | Promise<Preference>
}
/** A function of the host: it shows a decision model a picture or a text, or asks a person. */
export type Judge<T, O> = Rate<T, O> | Prefer<T, O>

/** A measure or a judge by its name: the most of it is best, with `least` the least. */
export type By = string | { most: string } | { least: string }

/** From 0 for two that are alike. */
export type Distance<T, O> = (a: Candidate<T, O>, b: Candidate<T, O>) => number

/**
 * How many, and by what. `best`: so many, the best first. `each`: the best at each of these, so one that is best at two
 * of them is there once. `differ`: so many that are far from each other, by their measures or by `distance`.
 */
export type Choose<T, O> =
  | { best: number; by: By }
  | { each: readonly By[] }
  | { differ: number; distance?: Distance<T, O> }

export interface Many<T, O = Record<string, unknown>> {
  /** One of them. What it throws or rejects with drops this one, and the others go on. */
  make: (seed: Seed, options: O, work: Work) => T | Promise<T>
  /** A number: the seeds from 1 to it. */
  seeds: number | readonly Seed[]
  /** What to vary: each seed is made with each of these. Without them once, with `{}`. */
  options?: readonly O[]
  /** Checks by name, for all. */
  drop?: Record<string, Drop<T, O>>
  /** Numbers by name, for all that are left. One that throws or gives no number drops what it was asked about. */
  measure?: Record<string, Measure<T, O>>
  /** Those the judges are asked about. A number: the first so many. `by` names a measure. */
  shortlist?: number | Choose<T, O>
  /** By name, only for the short list. What one rejects with, `bestOfMany` rejects with. */
  judge?: Record<string, Judge<T, O>>
  choose: Choose<T, O>
  /**
   * Stops it between two candidates and between two questions: it rejects with what the signal was stopped with, also
   * when that was while the last one was made or asked about.
   */
  signal?: Signal
}

/** `place` 1 is the best by it among `of`; `differs` is how far it is from the nearest of the others chosen. */
export type Why = { by: string; least?: true; place: number; of: number } | { differs: number; of: number }

/** What to write down, so that it is made again later and nobody is asked. */
export interface Choice<O> extends From<O> {
  measures: Record<string, number>
  /** Where there were judges. */
  judged?: Record<string, number>
  why: Why[]
}

export interface Dropped<O> extends From<O> {
  /** It could not be made, a check said so, or a measure gave no number. */
  at: 'make' | 'drop' | 'measure'
  /** The check or the measure. */
  by?: string
  reason: string
}

/** A pair of which a judge named the one it was shown first, or second, both times: the two orders disagree. */
export interface Disagreed<O> {
  judge: string
  a: From<O>
  b: From<O>
}

export interface Best<T, O> {
  chosen: { choice: Choice<O>; made: T }[]
  dropped: Dropped<O>[]
  /** "A or B?" was asked both ways round: where the winner went with the order, each of the two has half a win. */
  disagreed: Disagreed<O>[]
  /** How many were tried, how many of them the judges were asked about, and in how many questions. */
  tried: number
  asked: number
  questions: number
}
