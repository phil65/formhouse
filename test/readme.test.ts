import { expect, test } from 'bun:test'
import { mkdir, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import pkg from '../package.json'
import { examples } from './examples.mjs'

const folder = resolve(import.meta.dir, '../node_modules/.readme')

test('the examples in the README and the docs run', async () => {
  const found = await examples()
  expect(found.length).toBe(22)
  await mkdir(folder, { recursive: true })
  try {
    for (const [i, code] of found.entries()) {
      const local = code.replace(/'formhouse(\/\w+)?'/g, (_, path = '') => {
        const entry = pkg.exports[`.${path}` as Exclude<keyof typeof pkg.exports, './package.json'>]
        return `'${resolve(import.meta.dir, '..', entry.import.replace('./dist/', 'src/').replace(/\.js$/, '.ts'))}'`
      })
      const file = resolve(folder, `example-${i}.ts`)
      await Bun.write(file, local)
      await import(file)
    }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}, 60_000)
