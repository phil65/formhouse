#!/usr/bin/env bun
/** Writes src/pieces/ from pieces/*.prop.ts: the pieces that come along, as texts one can load. */
import { resolve } from 'node:path'
import { pieceFiles } from '../test/standard'

const root = resolve(import.meta.dir, '..')
for (const [file, text] of Object.entries(await pieceFiles(`${root}/pieces`)))
  await Bun.write(`${root}/src/pieces/${file}`, text)
