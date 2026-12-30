/**
 * Which texts are files that come along, letter by letter: a copy somebody has changed isn't one, whatever its name. Only what was
 * loaded is known, and whoever is asked about any other text says no: then it runs as that of a stranger, to the same result.
 */
const texts = new Set<string>()

/** Only for what was just loaded from this package. */
export function ours(text: string): string {
  texts.add(text)
  return text
}

export const isOurs = (text: string): boolean => texts.has(text)
