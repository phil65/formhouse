#!/usr/bin/env bun
/** Writes src/pieces/ from pieces/*.prop.ts, src/rooms/ from rooms/*.room.ts and src/suites/ from suites/*.suite.ts. */
import { resolve } from 'node:path'
import { standardFiles } from '../test/standard'

const root = resolve(import.meta.dir, '..')
for (const folder of ['pieces', 'rooms', 'suites'])
  for (const [file, text] of Object.entries(await standardFiles(`${root}/${folder}`)))
    await Bun.write(`${root}/src/${folder}/${file}`, text)
