/** A model becomes a piece without anybody's help: each step leaves its files, so that it goes on where it stopped. */
import { rm } from 'node:fs/promises'
import type { Asker } from './ask'
import { briefOf } from './brief'
import { compared, type Compared } from './compare'
import { type Judged, judged, picturesOf } from './gate'
import type { PartName } from './furniture'
import { type Kept, keptOf, kindsOf, signOf } from './kept'
import { modelShapes, partShapes } from './mesh'
import { type Names, namesOf } from './names'
import { sheet } from './picture'
import { takenApart } from './pieces'
import { triedOut } from './tried'

export interface Result extends Judged {
  key: string
  furniture?: Names['furniture']
  /** Seconds and dollars. */
  time: number
  cost: number
  numbers?: Pick<Compared, 'mean' | 'within' | 'worst' | 'outlines'>
  parts: number
  letters: number
  options: string[]
  opens: number
  notes: string[]
  doubts: string[]
  kinds?: { what: PartName; count: number }[]
}

export async function rebuilt(
  key: string,
  model: string,
  about: string,
  credit: string | undefined,
  out: string,
  asker: Asker,
  how: { turn?: number; scale?: number } = {},
): Promise<Result> {
  const begun = performance.now()
  // The verdict of an earlier run is none on what is written now, should this one stop halfway.
  for (const name of ['result.json', 'agent.md']) await rm(`${out}/${key}/${name}`, { force: true })
  const shapes = await modelShapes(await Bun.file(model).bytes(), how)
  const file = Bun.file(`${out}/${key}/shapes.json`)
  const sign = await signOf(shapes)
  const kept = (await file.exists()) ? ((await file.json()) as Kept) : undefined
  const kinds = kept?.sign === sign ? kindsOf(kept.kinds, shapes) : takenApart(shapes).kinds
  if (kept?.sign !== sign) await Bun.write(file, JSON.stringify({ sign, kinds: keptOf(kinds, shapes) } satisfies Kept))
  const names = await namesOf(asker, about, shapes, kinds)
  const { text, parts, ends, notes, problems } = await triedOut(names, shapes, credit)
  await Bun.write(`${out}/${key}/${key}.prop.ts`, text)
  const piece = partShapes(parts)
  const numbers = compared(shapes, piece)
  const others = ends.map((end) => partShapes(end.parts))
  const pictures = picturesOf(shapes, piece, others)
  for (const [name, png] of Object.entries(pictures)) await Bun.write(`${out}/${key}/${name}.png`, png)
  const joints = new Set(parts.flatMap(({ joint }) => (joint ? [joint.name] : [])))
  if (joints.size)
    await Bun.write(`${out}/${key}/open.png`, sheet([partShapes(parts, true)], { cell: 420, views: ['angle'] }))
  const { missing, added, ...plain } = numbers
  const result: Result = {
    key,
    ...(await judged(asker, pictures, numbers, problems)),
    furniture: names.furniture,
    time: (performance.now() - begun) / 1000,
    cost: asker.kept,
    numbers: plain,
    parts: parts.length,
    letters: text.length,
    options: ends.map(({ name }) => name),
    opens: joints.size,
    notes,
    doubts: names.doubts,
  }
  await Bun.write(`${out}/${key}/result.json`, JSON.stringify({ ...result, missing, added }, null, 1))
  if (result.verdict !== 'good')
    await Bun.write(`${out}/${key}/agent.md`, briefOf(result, model, `${out}/${key}`, missing, added))
  return result
}
