// The package as npm gives it: packed, installed in an empty folder, every entry loaded in Node and Bun, its types
// checked, and the examples of the README run.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { examples } from './examples.mjs'

const root = resolve(fileURLToPath(import.meta.url), '../..')
const { name, version, exports, peerDependencies, devDependencies } = JSON.parse(
  await readFile(join(root, 'package.json'), 'utf8'),
)
const folder = await mkdtemp(join(tmpdir(), 'formhouse-pack-'))
const run = (command, ...args) => execFileSync(command, args, { cwd: folder, encoding: 'utf8', stdio: 'pipe' })
try {
  const packed = execFileSync('npm', ['pack', '--pack-destination', folder, '--json'], { cwd: root, encoding: 'utf8' })
  const [{ filename, files, size }] = JSON.parse(packed)
  assert.deepEqual(
    files
      .map((file) => file.path)
      .filter((path) => !/^(dist\/|README\.md$|CHANGELOG\.md$|LICENSE$|package\.json$)/.test(path)),
    [],
  )
  // A library puts nothing into the page of its host, and nothing in it needs to know where it lies: a host that
  // bundles it would get links to nowhere, and the folder it was built in in its own files.
  for (const { path } of files.filter((file) => file.path.endsWith('.js'))) {
    const text = await readFile(join(root, path), 'utf8')
    assert.ok(!/modulepreload|import\.meta\.url/.test(text), `${path} preloads its chunks or asks where it is`)
  }
  await writeFile(join(folder, 'package.json'), JSON.stringify({ name: 'guest', private: true, type: 'module' }))

  // First without three.js: what needs none of it must load.
  run('bun', 'add', `./${filename}`)
  const own = `${name}/package.json`
  const entries = Object.keys(exports)
    .map((entry) => entry.replace('.', name))
    .filter((entry) => entry !== own)
  const draws = (entry) => /\/(three|view)$/.test(entry)
  // Those have only types.
  const load = (some) =>
    some.map((entry) =>
      /\/(piece|room|suite|home)$/.test(entry)
        ? `await import('${entry}')`
        : `assert.ok(Object.keys(await import('${entry}')).length, '${entry}')`,
    )
  const check = async (file, lines) => {
    await writeFile(join(folder, file), `import assert from 'node:assert/strict'\n${lines.join('\n')}\n`)
    run('node', file)
    run('bun', file)
  }
  const plain = entries.filter((entry) => !draws(entry))
  await check('plain.js', load(plain))
  // For a host that keeps what it has built by this version.
  await check('version.js', [
    `import pkg from '${own}' with { type: 'json' }`,
    `assert.equal(pkg.version, '${version}')`,
  ])
  // Its types need neither a page nor three.js; psychoscript's own know the fetch of a page or of Node.
  const types = (file, lib) => {
    const options = `--noEmit --strict --target es2023 --module esnext --moduleResolution bundler --lib ${lib}`
    run('bun', 'check', '--no-script', '--no-pretty', ...options.split(' '), file)
  }
  // Each under a name of its own: a piece and a room both have their `Where`.
  await writeFile(join(folder, 'plain.ts'), plain.map((entry, i) => `export * as entry${i} from '${entry}'\n`).join(''))
  try {
    types('plain.ts', 'esnext')
  } catch ({ stdout }) {
    const own = stdout.split('\n').filter((line) => !line.startsWith('node_modules/psychoscript/'))
    assert.deepEqual(own.filter(Boolean), [])
  }
  for (const [i, code] of (await examples()).entries()) {
    await writeFile(join(folder, `example-${i}.js`), code)
    run('node', `example-${i}.js`)
    run('bun', `example-${i}.js`)
  }

  run('bun', 'add', `three@${peerDependencies.three}`, `@types/three@${devDependencies['@types/three']}`)
  await check('all.js', load(entries))

  // The types, with the examples for a page (psychoscript's own need more than es2023).
  const readme = await readFile(join(root, 'README.md'), 'utf8')
  const pages = [...readme.matchAll(/^```ts\n(.*?)^```$/gms)].map(([, page]) => page)
  assert.equal(pages.length, 9)
  for (const [i, page] of pages.entries()) {
    await writeFile(join(folder, `page-${i}.ts`), page)
    types(`page-${i}.ts`, 'esnext,dom,dom.iterable')
  }
  console.log(`ok: ${filename}, ${files.length} files, ${Math.round(size / 1024)} KB, ${entries.join(' ')}`)
} catch (error) {
  console.error(error.stdout ?? '', error.stderr ?? '')
  throw error
} finally {
  await rm(folder, { recursive: true, force: true })
}
