/** Tracks part lists filled in from prop files so validation and saving tell them apart from written parts. */
import type { Prop } from './props.js'
import type { Part } from './schema.js'

const putIn = new WeakMap<Part[], Prop>()

export const markPutIn = (parts: Part[], prop: Prop): void => {
  putIn.set(parts, prop)
}

export const isPutIn = (parts: Part[] | undefined): boolean => parts !== undefined && putIn.has(parts)

export const propOf = (parts: Part[]): Prop | undefined => putIn.get(parts)
