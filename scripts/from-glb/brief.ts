/** What somebody needs who goes on with a piece that didn't come out by itself: an agent, or a person. */
import type { Off } from './near'
import type { Result } from './run'

const mm = (metres: number) => `${(metres * 1000).toFixed(1)} mm`
const places = (offs: readonly Off[], who: (off: Off) => string) =>
  offs.map((off) => `- ${mm(off.far)} at [${off.at.map((v) => v.toFixed(3)).join(', ')}], near "${plain(who(off))}"`)
/** One word for a shell, whatever is in it. */
export const quoted = (word: string) => (/^[\w./-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`)
/** A name out of a file, on one line. */
const plain = (name: string) => name.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').slice(0, 60)
const block = (title: string, lines: readonly string[]) => (lines.length ? [`## ${title}`, '', ...lines, ''] : [])

export function briefOf(
  result: Result,
  model: string,
  folder: string,
  missing: readonly Off[] = [],
  added: readonly Off[] = [],
): string {
  const { key, verdict, why, furniture, numbers, notes, doubts, said } = result
  const program = `${folder}/${key}.prop.ts`
  return [
    `# ${key}: ${verdict}`,
    '',
    `The model is \`${model}\`${furniture ? `, a ${furniture}` : ''}. ${result.parts ? `What came out by itself is \`${program}\`, its pictures are beside it.` : 'No piece came out of it.'}`,
    'How to go on: docs/from-models.md. Keep what is right: names, joints and options.',
    '',
    ...block('Why', why.map((one) => `- ${one}`)),
    ...(numbers
      ? block('How far off', [
          `${mm(numbers.mean)} on average, 95 % within ${mm(numbers.within)}; outlines in common: ${Object.entries(numbers.outlines).map(([side, share]) => `${side} ${Math.round(share * 100)} %`).join(', ')}.`,
          `What the model that sees said, from 0 to 1: ${Object.entries(said).map(([name, value]) => `${name} ${value.toFixed(2)}`).join(', ')}.`,
        ])
      : []),
    ...block('The model is there and the piece is not', places(missing, ({ there }) => there)),
    ...block('The piece is there and the model is not', places(added, ({ here }) => here)),
    ...block('What was left out while it was written', notes.map((one) => `- ${one}`)),
    ...block('What nobody was sure about', doubts.map((one) => `- ${one}`)),
    '## To try a change',
    '',
    '```bash',
    ...(result.parts ? [] : [`bun scripts/from-glb.ts measure ${quoted(model)} --draft ${quoted(program)}`]),
    `bun scripts/from-glb.ts look ${quoted(model)} ${quoted(program)} -o ${quoted(`${folder}/look.png`)}`,
    `bun scripts/from-glb.ts compare ${quoted(model)} ${quoted(program)}`,
    '```',
    '',
  ].join('\n') // prettier-ignore
}
