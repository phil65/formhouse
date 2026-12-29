import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import pkg from '../package.json'

const root = resolve(import.meta.dir, '..')
const transpiler = new Bun.Transpiler({ loader: 'ts' })

/** What a module loads at once, and all that it loads: neither types nor what it only loads when it needs it. */
function loadedBy(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen
  seen.add(file)
  if (file.endsWith('.json')) return seen
  for (const { path, kind } of transpiler.scanImports(readFileSync(file, 'utf8'))) {
    if (kind === 'dynamic-import') continue
    if (path.startsWith('.')) loadedBy(resolve(file, '..', path.replace(/\.js$/, '.ts')), seen)
    else seen.add(path)
  }
  return seen
}
// The package itself is there for its version.
const { './package.json': own, ...code } = pkg.exports
type Entry = keyof typeof code
const sourceOf = (entry: Entry) => resolve(root, code[entry].import.replace('./dist/', 'src/').replace(/\.js$/, '.ts'))
const foreign = (entry: Entry) => [...loadedBy(sourceOf(entry))].filter((path) => !existsSync(path))

test('every entry has its source', () => {
  for (const entry of Object.keys(code) as Entry[]) expect(existsSync(sourceOf(entry)), entry).toBe(true)
  expect(own).toBe('./package.json')
})

// A server, a worker or a command line loads these.
describe('without three.js and without what builds and shows a house', () => {
  for (const [entry, needs] of [
    ['.', []],
    ['./agent', ['psychoscript']],
    ['./scenery', []],
    ['./program', ['psychoscript']],
    ['./example', []],
    ['./de', []],
  ] as const) {
    test(entry, () => {
      expect(foreign(entry)).toEqual([...needs])
      const files = [...loadedBy(sourceOf(entry))].map((path) => relative(root, path))
      expect(files.filter((path) => /^src\/(build|view)\//.test(path))).toEqual([])
    })
  }
})

test('the texts of the pieces that come along are only loaded when a house names one', () => {
  const files = [...loadedBy(sourceOf('.'))].map((path) => relative(root, path))
  expect(files.filter((path) => path.startsWith('src/pieces/'))).toEqual(['src/pieces/index.ts'])
})

test('what builds a house needs no page to load: only three.js', () => {
  expect(foreign('./three').filter((path) => !/^three(\/|$)/.test(path))).toEqual([])
  expect([...loadedBy(sourceOf('./three'))].filter((path) => path.includes('/src/view/'))).toEqual([])
})

test('no older Node is promised than the programs of an agent run in', () => {
  const needs = JSON.parse(readFileSync(resolve(root, 'node_modules/psychoscript/package.json'), 'utf8')).engines.node
  expect(pkg.engines.node).toBe(needs)
})
