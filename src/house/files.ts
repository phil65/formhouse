/**
 * Files a house names instead of holding what is in them: "../brand/logo.svg". Nothing here reads a file. The host is
 * told which ones there are, reads them as it sees fit and hands in what is in them; the house keeps the name.
 */
import { entries } from './find.js'
import { isAddress, LARGEST_SVG_FILE, patternImage } from './pattern.js'
import type { Fault } from './problem.js'
import type { House } from './schema.js'
import { SURFACE_FIELDS } from './surface.js'

/** What a file is used as: a picture on a surface, or the program of a piece (`from`), which `fillProps` runs. */
export type FileKind = 'picture' | 'prop'

export interface FileUse {
  /** As in the findings: `material "logo"`, `object "chair-1"`. */
  where: string
  /** The way to the name in the house. */
  path: string[]
  /** What shows it. */
  ids: string[]
}

export interface NamedFile {
  /** As it is written in the house. What it is relative to is the host's matter. */
  name: string
  kind: FileKind
  uses: FileUse[]
}

/**
 * What is in a file: the text of an SVG or of a program, the bytes of a picture, or a data URL. An error says why it can't
 * be read; what is left out is missing.
 */
export type FileContent = string | Uint8Array | Error | null | undefined
/** By the names in the house. A file that has changed is another value. */
export type Files = Readonly<Record<string, FileContent>>

/** Of a photo, in bytes. */
export const LARGEST_PHOTO = 20_000_000

/** The files a house names, each once. */
export function filesOf(house: House): NamedFile[] {
  const files = new Map<string, NamedFile>()
  const note = (name: string, kind: FileKind, use: FileUse) => {
    const file = files.get(`${kind} ${name}`) ?? { name, kind, uses: [] }
    file.uses.push(use)
    files.set(`${kind} ${name}`, file)
  }
  const shown = usersOf(house)
  for (const [material, { image }] of Object.entries(house.materials)) {
    if (isAddress(image)) continue
    const path = ['materials', material, 'image']
    note(image, 'picture', { where: `material "${material}"`, path, ids: shown.get(material) ?? [] })
  }
  for (const [i, { id, from }] of house.objects.entries()) {
    if (from === undefined) continue
    note(from, 'prop', { where: `object "${id}"`, path: ['objects', String(i), 'from'], ids: [id] })
  }
  return [...files.values()]
}

/** Reads the files a house names, side by side. What `read` throws is kept as the reason why there is nothing. */
export async function readFiles(
  house: House,
  read: (name: string, kind: FileKind) => FileContent | Promise<FileContent>,
): Promise<Files> {
  const readOne = async ({ name, kind }: NamedFile): Promise<[string, FileContent]> => {
    try {
      return [name, await read(name, kind)]
    } catch (error) {
      return [name, error instanceof Error ? error : new Error(String(error))]
    }
  }
  return Object.fromEntries(await Promise.all(filesOf(house).map(readOne)))
}

/** What is wrong with the files a house names, said like the problems of a house. It still shows without them. */
export const fileProblems = (house: House, files: Files): string[] =>
  fileFaults(house, files).map(({ message }) => message)

export function fileFaults(house: House, files: Files): Fault[] {
  return filesOf(house).flatMap(({ name, kind, uses }) => {
    const { problem } = kind === 'prop' ? textIn(files, name) : pictureIn(files, name)
    if (!problem) return []
    return uses.map(({ where, path: [, at, key] }) => ({
      message: `${where}: the file "${name}" ${problem}`,
      item: kind === 'prop' ? house.objects[Number(at)] : house.materials[at!],
      key: key!,
      kind: 'file' as const,
    }))
  })
}

/** What is in a file, whatever that is, or why there is nothing. */
function contentOf(files: Files, name: string): { content: string | Uint8Array } | { problem: string } {
  const content = Object.hasOwn(files, name) ? files[name] : undefined
  if (content === undefined || content === null) return { problem: 'is missing' }
  return content instanceof Error ? { problem: `can't be read: ${content.message}` } : { content }
}

/** Letters of a program, as many as a style may have. */
export const LONGEST_PROGRAM = 150_000

/** The text of a program, or what is wrong with the file. */
export function textIn(
  files: Files,
  name: string,
): { text: string; problem?: never } | { problem: string; text?: never } {
  const found = contentOf(files, name)
  if ('problem' in found) return found
  const { content } = found
  if (content.length > LONGEST_PROGRAM) return { problem: `is longer than ${LONGEST_PROGRAM / 1000},000 letters` }
  const text = typeof content === 'string' ? content : new TextDecoder().decode(content)
  return { text: text.replace(/^\uFEFF/, '') }
}

/** The picture in a file as a data URL, or what is wrong with it. */
export function pictureIn(
  files: Files,
  name: string,
): { image: string; problem?: never } | { problem: string; image?: never } {
  const found = contentOf(files, name)
  if ('problem' in found) return found
  const { content } = found
  if (typeof content !== 'string') return fromBytes(content)
  return /^\s*data:/i.test(content) ? fromUrl(content.trim()) : fromSvg(content)
}

const NO_PICTURE = 'is no picture: it takes SVG, JPEG, PNG, WebP, GIF and AVIF'
const tooLarge = (size: number, most: number) =>
  size > most ? `is too large: ${(size / 1e6).toFixed(1)} MB, at most ${most / 1e6}` : undefined

function fromSvg(text: string) {
  const large = tooLarge(text.length, LARGEST_SVG_FILE)
  if (large) return { problem: large }
  // Some editors begin a file with a mark nobody sees.
  const svg = text.replace(/^\uFEFF/, '')
  if (!/<svg\b/i.test(svg)) return { problem: NO_PICTURE }
  try {
    return { image: patternImage(svg, LARGEST_SVG_FILE) }
  } catch (error) {
    return { problem: `can't be used: ${(error as Error).message}` }
  }
}

function fromBytes(bytes: Uint8Array) {
  const type = photoType(bytes)
  if (!type) {
    // The text of an SVG, or something else: only so much of it is looked at.
    const large = tooLarge(bytes.length, LARGEST_SVG_FILE)
    return large ? { problem: large } : fromSvg(new TextDecoder().decode(bytes))
  }
  const large = tooLarge(bytes.length, LARGEST_PHOTO)
  if (large) return { problem: large }
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { image: `data:image/${type};base64,${btoa(text)}` }
}

function fromUrl(url: string) {
  const comma = url.indexOf(',')
  const head = url.slice(0, comma).toLowerCase()
  const data = url.slice(comma + 1)
  try {
    if (head.startsWith('data:image/svg+xml')) {
      if (!head.endsWith(';base64')) return fromSvg(decodeURIComponent(data))
      return fromSvg(new TextDecoder().decode(Uint8Array.from(atob(data), (one) => one.charCodeAt(0))))
    }
    const photo = /^data:image\/(jpeg|png|webp|gif|avif);base64$/.test(head) && /^[a-z0-9+/=]+$/i.test(data)
    if (!photo) return { problem: NO_PICTURE }
  } catch {
    return { problem: `can't be used: not a valid data URL` }
  }
  const large = tooLarge(data.length * 0.75, LARGEST_PHOTO)
  return large ? { problem: large } : { image: url }
}

/** By how a file begins: its name may say something else. */
function photoType(bytes: Uint8Array): string | undefined {
  const start = String.fromCharCode(...bytes.subarray(0, 16))
  if (start.startsWith('\xFF\xD8\xFF')) return 'jpeg'
  if (start.startsWith('\x89PNG\r\n')) return 'png'
  if (start.startsWith('GIF8')) return 'gif'
  if (start.startsWith('RIFF') && start.slice(8, 12) === 'WEBP') return 'webp'
  return /^ftypavi[fs]/.test(start.slice(4)) ? 'avif' : undefined
}

/** The ids of the things that have a surface, by its name. */
function usersOf(house: House): Map<string, string[]> {
  const users = new Map<string, string[]>()
  for (const { kind, id, item } of entries(house)) {
    if (kind === 'floor') continue
    // The house itself shows one on the building around a flat.
    const parts = kind === 'object' ? (item.parts ?? []) : kind === 'house' && item.building ? [item.building] : []
    // Of a room `floor` is a surface, of other things where they are.
    const fields = SURFACE_FIELDS.filter((field) => field !== 'floor' || kind === 'room')
    const values = [item, ...parts].flatMap((one) =>
      fields.map((field) => (one as unknown as Record<string, unknown>)[field]),
    )
    const names = values.flatMap((value) => (typeof value === 'string' ? [value.split(':')[0]!.trim()] : []))
    for (const name of new Set(names)) users.set(name, [...(users.get(name) ?? []), id])
  }
  return users
}
