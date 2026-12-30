import { readFile } from 'node:fs/promises'

const FILES = ['README.md', 'docs/quantities.md']

/** The code in the README and in some of the docs that needs no page; each piece checks itself with `assert`. */
export async function examples() {
  const texts = await Promise.all(FILES.map((file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8')))
  return texts.flatMap((text) => [...text.matchAll(/^```js\n(.*?)^```$/gms)].map((found) => String(found[1])))
}
