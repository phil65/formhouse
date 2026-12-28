/**
 * The pieces and rooms that come along: what a kind such as "armchair" or "living" is as long as neither a look nor the host
 * says otherwise.
 */
import { STANDARD, isStandard } from '../pieces/index.js'
import { isStandardRoom, STANDARD_ROOM } from '../rooms/index.js'
import { type OptionsSchema, schemaOf } from '../sandbox/options.js'

export interface StandardPiece {
  /** For `from`: "armchair". */
  name: string
  /** One line: what it is. */
  about: string
  options: OptionsSchema
  /** Of its file, to read, copy and change it. */
  text: string
}

/** Their names, with a line each. */
export const STANDARD_PIECES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(STANDARD).map(([name, { about }]) => [name, about]),
)

/** One of them by its name, with its options and the text of its file; nothing for any other name. */
export async function standardPiece(name: string): Promise<StandardPiece | undefined> {
  if (!isStandard(name)) return undefined
  const { about, load } = STANDARD[name]!
  const { default: text, options } = await load()
  return { name, about, options: schemaOf(options), text }
}

/** All of them, for a list to choose from. */
export const standardPieces = async (): Promise<StandardPiece[]> =>
  Promise.all(Object.keys(STANDARD).map(async (name) => (await standardPiece(name))!))

/** The rooms that come along, for `from` of a room: their names, with a line each. */
export const STANDARD_ROOMS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(STANDARD_ROOM).map(([name, { about }]) => [name, about]),
)

/** One of them by its name, with its options and the text of its file; nothing for any other name. */
export async function standardRoom(name: string): Promise<StandardPiece | undefined> {
  if (!isStandardRoom(name)) return undefined
  const { about, load } = STANDARD_ROOM[name]!
  const { default: text, options } = await load()
  return { name, about, options: schemaOf(options), text }
}

export const standardRooms = async (): Promise<StandardPiece[]> =>
  Promise.all(Object.keys(STANDARD_ROOM).map(async (name) => (await standardRoom(name))!))
