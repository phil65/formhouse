#!/usr/bin/env bun
/** Writes src/scenery/styles/ from styles/*.style.ts: the styles that come along, as texts one can load. */
import { resolve } from 'node:path'
import { styleFiles } from '../test/styles'

const root = resolve(import.meta.dir, '..')
for (const [file, text] of Object.entries(await styleFiles(`${root}/styles`)))
  await Bun.write(`${root}/src/scenery/styles/${file}`, text)
