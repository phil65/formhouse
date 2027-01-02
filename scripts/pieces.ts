#!/usr/bin/env bun
/** Writes src/pieces/ from pieces/*.prop.ts, src/rooms/ from rooms/*.room.ts and the same for suites and patterns. */
import { resolve } from 'node:path'
import { standardFiles } from '../test/standard'

const root = resolve(import.meta.dir, '..')
for (const folder of ['pieces', 'rooms', 'suites', 'patterns'])
  for (const [file, text] of Object.entries(await standardFiles(`${root}/${folder}`)))
    await Bun.write(`${root}/src/${folder}/${file}`, text)
