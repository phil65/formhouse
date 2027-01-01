/** `cutAll()` in programs: what is wrong with a call is an error at its line. */
import { cutAll as cutThrough, type CutAll } from '../house/cut-all.js'
import { fail } from '../sandbox/code.js'

export function cutAll(parts: unknown, cuts: unknown): CutAll {
  try {
    return cutThrough(parts, cuts)
  } catch (error) {
    if (error instanceof Error) throw fail(`cutAll(parts, cuts): ${error.message}`)
    throw error
  }
}

/** What to say about parts that can't be cut and are in the way; nothing where there are none. */
export const wholeText = (whole: string[]): string | undefined =>
  whole.length
    ? `cutAll leaves ${whole.map((name) => `"${name}"`).join(', ')} whole: only shapes with an inside can be cut, not a tube, ring, wheel, sheet, cushion, roof, text or piece`
    : undefined
