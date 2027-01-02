/**
 * The pieces and rooms that come along: what a kind such as "armchair" or "living" is as long as neither a look nor the host
 * says otherwise.
 */
import { schemaOf } from 'madmanscript/options'
import type { Meta } from '../meta.js'
import { STANDARD_PATTERN, isStandardPattern } from '../patterns/index.js'
import { STANDARD, isStandard } from '../pieces/index.js'
import { isStandardRoom, STANDARD_ROOM } from '../rooms/index.js'
import { isStandardSuite, STANDARD_SUITE } from '../suites/index.js'
import type { OptionSchema, OptionsSchema } from '../sandbox/options.js'
import type { House } from '../house/schema.js'
import { optionSchema } from './colors.js'
import { markPieceOptions } from './controls.js'
import { ours } from '../sandbox/ours.js'

export interface StandardPiece extends Meta {
  /** For `from`: "armchair". */
  name: string
  options: OptionsSchema<OptionSchema>
  /** Of its file, to read, copy and change it. */
  text: string
}

/** Their names, with a line each. */
export const STANDARD_PIECES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(STANDARD).map(([name, { meta }]) => [name, meta.about]),
)

/** One of them by its name, with its options and the text of its file; nothing for any other name. */
export async function standardPiece(
  name: string,
  materials: House['materials'] = {},
): Promise<StandardPiece | undefined> {
  if (!isStandard(name)) return undefined
  const { meta, load } = STANDARD[name]!
  const { default: text, options } = await load()
  const schema = optionSchema(options, Object.keys(materials))
  markPieceOptions(schema.properties)
  return { name, ...meta, options: schema, text: ours(text) }
}

/** All of them, for a list to choose from. */
export const standardPieces = async (materials?: House['materials']): Promise<StandardPiece[]> =>
  Promise.all(Object.keys(STANDARD).map(async (name) => (await standardPiece(name, materials))!))

/** The rooms that come along, for `from` of a room: their names, with a line each. */
export const STANDARD_ROOMS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(STANDARD_ROOM).map(([name, { meta }]) => [name, meta.about]),
)

/** One of them by its name, with its options and the text of its file; nothing for any other name. */
export async function standardRoom(name: string): Promise<StandardPiece | undefined> {
  if (!isStandardRoom(name)) return undefined
  const { meta, load } = STANDARD_ROOM[name]!
  const { default: text, options } = await load()
  return { name, ...meta, options: schemaOf(options), text: ours(text) }
}

export const standardRooms = async (): Promise<StandardPiece[]> =>
  Promise.all(Object.keys(STANDARD_ROOM).map(async (name) => (await standardRoom(name))!))

/** The furniture suites that come along: their names, with a line each. */
export const STANDARD_SUITES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(STANDARD_SUITE).map(([name, { meta }]) => [name, meta.about]),
)

/** One of them by its name, with its options and the text of its file; nothing for any other name. */
export async function standardSuite(name: string): Promise<StandardPiece | undefined> {
  if (!isStandardSuite(name)) return undefined
  const { meta, load } = STANDARD_SUITE[name]!
  const { default: text, options } = await load()
  return { name, ...meta, options: schemaOf(options), text: ours(text) }
}

export const standardSuites = async (): Promise<StandardPiece[]> =>
  Promise.all(Object.keys(STANDARD_SUITE).map(async (name) => (await standardSuite(name))!))

/** The patterns that come along, for `from` of a pattern: their names, with a line each. */
export const STANDARD_PATTERNS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(STANDARD_PATTERN).map(([name, { meta }]) => [name, meta.about]),
)

/** One of them by its name, with its options and the text of its file; nothing for any other name. */
export async function standardPattern(name: string): Promise<StandardPiece | undefined> {
  if (!isStandardPattern(name)) return undefined
  const { meta, load } = STANDARD_PATTERN[name]!
  const { default: text, options } = await load()
  return { name, ...meta, options: schemaOf(options), text: ours(text) }
}

export const standardPatterns = async (): Promise<StandardPiece[]> =>
  Promise.all(Object.keys(STANDARD_PATTERN).map(async (name) => (await standardPattern(name))!))
