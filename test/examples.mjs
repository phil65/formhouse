import { readFile } from 'node:fs/promises'

/** The code in the README that needs no page; each piece checks itself with `assert`. */
export async function examples() {
  const text = await readFile(new URL('../README.md', import.meta.url), 'utf8')
  return [...text.matchAll(/^```js\n(.*?)^```$/gms)].map((found) => String(found[1]))
}
