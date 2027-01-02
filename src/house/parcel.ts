/** A house as one file (`.haus`), to send it or to keep it: a text with everything in it that it needs. */
import { readObject } from './keep.js'
import { isPattern, patternProblem } from './pattern.js'
import { namesProps, refuseFilled, type WrittenHouse } from './props.js'
import { isFurnished } from './rooms.js'
import type { House } from './schema.js'
import { validateHouse } from './validate.js'

/** How the names of such files end, without the dot. */
export const PARCEL_EXTENSION = 'haus'
/** The key a file is known by, with the version of its format: files that are out there have it. */
const MARK = 'housewizard'
const VERSION = 1
/** Pictures only as data: a file from somewhere must not make the page load anything. */
const PICTURE = /^data:image\/(jpeg|png|webp|gif|avif);base64,[a-z0-9+/=]+$/i

export interface Parcel {
  name: string
  house: WrittenHouse
  /** The real house it is compared with and goes back to. */
  original: WrittenHouse
  /** A small picture for a list of houses. */
  picture?: string
}

const isVersion = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0

/** Whether a file takes it. */
const fits = (image: string) => (isPattern(image) ? !patternProblem(image) : PICTURE.test(image))

/** `newer`: written by a later version; `broken`: anything else that is wrong with it. */
export type ParcelProblem = 'newer' | 'broken'

export class ParcelError extends Error {
  override name = 'ParcelError'
  constructor(
    readonly problem: ParcelProblem,
    message: string,
  ) {
    super(message)
  }
}

/**
 * The text of a file. The pictures of the house have to be data: `withPictures` makes them so. And its props have to be in
 * it (`freezeHouse`): it throws when it names one.
 */
export function packHouse({ name, picture, ...both }: Parcel): string {
  for (const one of [both.house, both.original]) {
    refuseFilled(one)
    const prop = one.objects.find(({ from }) => from !== undefined)
    if (prop) throw new Error(`object "${prop.id}" names the file "${prop.from}": freezeHouse puts it into the house`)
    const room = one.floors.flatMap(({ rooms }) => rooms).find(isFurnished)
    if (room)
      throw new Error(`room "${room.id}" names the file "${room.from}": freezeHouse puts its things into the house`)
  }
  // What was tried and taken down again is nobody else's business.
  const [house, original] = [withoutUnused(both.house), withoutUnused(both.original)]
  for (const { materials } of [house, original])
    for (const [name, source] of Object.entries(materials)) {
      if ('from' in source)
        throw new Error(`material "${name}" names the pattern "${source.from}": freezeHouse draws it into the house`)
      const { image } = source
      if (!fits(image))
        throw new Error(
          `material "${name}": ${isPattern(image) ? patternProblem(image) : 'its picture is not in the house, or of a kind that no file takes: withPictures puts it there'}`,
        )
    }
  const same = JSON.stringify(house) === JSON.stringify(original)
  return JSON.stringify({ [MARK]: VERSION, name, house, ...(!same && { original }), ...(picture && { picture }) })
}

/** What is in a file, checked; throws a `ParcelError`. */
export function unpackHouse(text: string): Parcel {
  const file = readObject(text)
  const version = file?.[MARK]
  if (!file || !isVersion(version)) throw new ParcelError('broken', 'no house file')
  if (version > VERSION) throw new ParcelError('newer', `version ${version}`)
  const [house, original] = [file.house, file.original ?? file.house].map((value) => {
    const problems = validateHouse(value)
    if (problems.length) throw new ParcelError('broken', problems[0]!)
    for (const { image } of Object.values((value as House).materials)) {
      if (image === undefined || !fits(image)) throw new ParcelError('broken', 'a picture is not in the file')
    }
    if (namesProps(value as House)) throw new ParcelError('broken', 'a prop is not in the file')
    return value as House
  }) as [House, House]
  const name = typeof file.name === 'string' ? file.name.trim().slice(0, 60) : ''
  const picture = typeof file.picture === 'string' && PICTURE.test(file.picture) ? file.picture : undefined
  return { name: name || house.name, house, original, ...(picture && { picture }) }
}

/**
 * The house with its pictures in it instead of their addresses or the names of their files. `convert` makes one of a
 * kind that a file takes from any other (an SVG somebody served); rejects when even that doesn't fit.
 */
export async function withPictures(
  house: House,
  load: (name: string) => Promise<string>,
  convert: (url: string) => Promise<string>,
): Promise<House> {
  const materials = await Promise.all(
    Object.entries(house.materials).map(async ([name, material]) => {
      if ('from' in material) return [name, material] as const
      let image = material.image.startsWith('data:') ? material.image : await load(material.image)
      if (!fits(image)) image = await convert(image)
      if (!fits(image)) throw new Error(`${name}: a picture that no file takes`)
      return [name, { ...material, image }] as const
    }),
  )
  return { ...house, materials: Object.fromEntries(materials) }
}

/** The house without the photos that nothing in it shows, or only without those that `gone` takes as well. */
export function withoutUnused(house: House, gone: (name: string) => boolean = () => true): House {
  // What a prop shows is only in its file.
  if (namesProps(house)) return house
  const { materials, ...rest } = house
  const photos = Object.keys(materials).filter((name) => !isPattern(materials[name]!.image))
  if (!photos.length) return house
  const used = new Set<string>()
  JSON.stringify(rest, (_key, value: unknown) => {
    if (typeof value === 'string') for (const word of value.split(':', 2)) used.add(word.trim())
    return value
  })
  // A piece's program may show another one when its sliders are moved.
  const programs = [
    ...house.objects.flatMap(({ recipe }) =>
      recipe ? [...recipe.steps, ...Object.values(recipe.file?.files ?? {})] : [],
    ),
    ...Object.values(house.sources ?? {}),
  ]
  const unused = photos.filter((name) => !used.has(name) && !programs.some((code) => code.includes(name)) && gone(name))
  if (!unused.length) return house
  // In the old order: two houses are the same when their texts are.
  return {
    ...house,
    materials: Object.fromEntries(Object.entries(materials).filter(([name]) => !unused.includes(name))),
  }
}
