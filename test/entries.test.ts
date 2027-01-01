import { Glob } from 'bun'
import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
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
    ['.', ['madmanscript/options']],
    ['./agent', ['madmanscript', 'madmanscript/options']],
    ['./scenery', ['madmanscript/options']],
    ['./geo', ['madmanscript/options']],
    ['./program', ['madmanscript', 'madmanscript/options']],
    ['./example', ['madmanscript/options']],
    ['./de', ['madmanscript/options']],
  ] as const) {
    test(entry, () => {
      expect(foreign(entry).sort()).toEqual([...needs])
      const files = [...loadedBy(sourceOf(entry))].map((path) => relative(root, path))
      expect(files.filter((path) => /^src\/(build|view)\//.test(path))).toEqual([])
    })
  }
})

test('the texts of the pieces that come along are only loaded when a house names one', () => {
  const files = [...loadedBy(sourceOf('.'))].map((path) => relative(root, path))
  expect(files.filter((path) => path.startsWith('src/pieces/'))).toEqual(['src/pieces/index.ts'])
})

test('what builds a house needs no page or interpreter to load', () => {
  expect(foreign('./three').filter((path) => !/^three(\/|$)/.test(path) && path !== 'madmanscript/options')).toEqual([])
  expect([...loadedBy(sourceOf('./three'))].filter((path) => path.includes('/src/view/'))).toEqual([])
})

test('src/sandbox and ./program import nothing from src/house', () => {
  const fromProgram = [...loadedBy(sourceOf('./program'))]
    .filter((path) => existsSync(path))
    .map((path) => relative(root, path))
  expect(fromProgram.filter((path) => path !== 'src/program.ts' && !path.startsWith('src/sandbox/'))).toEqual([])
  for (const file of new Glob('src/sandbox/*.ts').scanSync(root)) {
    const loaded = [...loadedBy(resolve(root, file))]
      .filter((path) => existsSync(path))
      .map((path) => relative(root, path))
    expect(
      loaded.filter((path) => !path.startsWith('src/sandbox/')),
      file,
    ).toEqual([])
  }
})

test('no runtime circular module dependencies in src/sandbox, src/house, src/props and src/agent', () => {
  const dirs = ['src/sandbox', 'src/house', 'src/props', 'src/agent']
  const files = dirs.flatMap((dir) => [...new Glob(`${dir}/**/*.ts`).scanSync(root)])
  const edges = new Map<string, string[]>()
  for (const file of files) {
    const abs = resolve(root, file)
    const targets: string[] = []
    for (const { path, kind } of transpiler.scanImports(readFileSync(abs, 'utf8'))) {
      if (kind === 'dynamic-import' || !path.startsWith('.')) continue
      targets.push(relative(root, resolve(dirname(abs), path.replace(/\.js$/, '.ts'))))
    }
    edges.set(file, targets)
  }
  let next = 0
  const index = new Map<string, number>()
  const low = new Map<string, number>()
  const onStack = new Set<string>()
  const stack: string[] = []
  const cycles: string[][] = []
  function visit(v: string) {
    index.set(v, next)
    low.set(v, next)
    next++
    stack.push(v)
    onStack.add(v)
    for (const w of edges.get(v) ?? []) {
      if (!edges.has(w)) continue
      if (!index.has(w)) {
        visit(w)
        low.set(v, Math.min(low.get(v)!, low.get(w)!))
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v)!, index.get(w)!))
      }
    }
    if (low.get(v) === index.get(v)) {
      const scc: string[] = []
      while (true) {
        const w = stack.pop()!
        onStack.delete(w)
        scc.push(w)
        if (w === v) break
      }
      if (scc.length > 1) cycles.push(scc.sort())
    }
  }
  for (const file of edges.keys()) if (!index.has(file)) visit(file)
  expect(cycles).toEqual([])
})

test('no older Node is promised than the programs of an agent run in', () => {
  const needs = JSON.parse(readFileSync(resolve(root, 'node_modules/madmanscript/package.json'), 'utf8')).engines.node
  expect(pkg.engines.node).toBe(needs)
})
