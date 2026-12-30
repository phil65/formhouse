/** What came of many models, for somebody who scrolls through it: a table, then the pictures of each. */
import type { Result } from './run'

const safe = (text: string) => text.replace(/[&<>"]/g, (one) => `&#${one.charCodeAt(0)};`)
const mm = (metres: number | undefined) => (metres === undefined ? '' : (metres * 1000).toFixed(1))
const list = (all: readonly string[]) =>
  all.length ? `<ul>${all.map((one) => `<li>${safe(one)}</li>`).join('')}</ul>` : ''

export const VERDICTS = ['good', 'look again', 'for an agent'] as const

export function tableOf(results: readonly Result[]): string {
  const rows = results.map((one) =>
    [
      one.key,
      one.furniture ?? '',
      one.verdict,
      mm(one.numbers?.mean),
      mm(one.numbers?.within),
      String(one.parts),
      one.options.length ? [...new Set(one.options.map((name) => name.split(' ')[0]))].join(' ') : '-',
      String(one.opens),
      `${one.time.toFixed(0)} s`,
      one.why[0] ?? '',
    ].join(' | '),
  )
  const count = (verdict: string) => results.filter((one) => one.verdict === verdict).length
  const cost = results.reduce((sum, one) => sum + one.cost, 0)
  return [
    'piece | what it is | verdict | mean mm | 95 % within mm | parts | options | opens | time | why',
    ...rows,
    '',
    `${VERDICTS.map((verdict) => `${count(verdict)} ${verdict}`).join(', ')}; ${cost.toFixed(4)} dollars`,
  ].join('\n')
}

export function pageOf(results: readonly Result[], texts: ReadonlyMap<string, string>, credit: string): string {
  const order = results.toSorted(
    (a, b) => VERDICTS.indexOf(a.verdict) - VERDICTS.indexOf(b.verdict) || a.key.localeCompare(b.key),
  )
  const cell = (row: string, tag: string) =>
    `<tr>${row
      .split(' | ')
      .map((one) => `<${tag}>${safe(one)}</${tag}>`)
      .join('')}</tr>`
  const [head, ...rows] = tableOf(order).split('\n')
  const picture = (one: Result, name: string, about: string) =>
    `<figure><img loading="lazy" src="${encodeURIComponent(one.key)}/${name}.png" alt=""><figcaption>${safe(about)}</figcaption></figure>`
  const pieces = order.map((one) => {
    const said = Object.entries(one.said)
      .map(([key, value]) => `${key} ${value.toFixed(2)}`)
      .join(', ')
    return `<section id="${safe(one.key)}">
<h2>${safe(one.key)} <span class="${one.verdict.replaceAll(' ', '-')}">${one.verdict}</span></h2>
<p>${safe(one.furniture ?? '')}, ${one.parts} parts, ${mm(one.numbers?.mean)} mm off on average, 95 % within ${mm(one.numbers?.within)} mm. ${safe(said)}</p>
${list(one.why)}
<div class="row">${one.parts ? picture(one, 'color', 'Model, and the piece') + (one.opens ? picture(one, 'open', 'All open') : '') : ''}</div>
${one.parts ? picture(one, 'shape', 'Above the model, below the piece') : ''}
${one.options.length ? picture(one, 'ends', `As it is, then ${one.options.join(', ')}`) : ''}
<details><summary>Program, ${one.letters} letters</summary><pre>${safe(texts.get(one.key) ?? '')}</pre></details>
${one.notes.length + one.doubts.length ? `<details><summary>Notes</summary>${list([...one.notes, ...one.doubts])}</details>` : ''}
</section>`
  })
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Pieces from models</title>
<style>
body { font: 15px/1.45 system-ui, sans-serif; margin: 2rem auto; max-width: 1240px; padding: 0 1rem; color: #222; background: #fafafa }
table { border-collapse: collapse; font-size: 13px } td, th { padding: 2px 10px 2px 0; text-align: left; border-bottom: 1px solid #ddd }
section { margin: 2.5rem 0; border-top: 2px solid #ccc } img { max-width: 100%; max-height: 520px } figure { margin: .5rem 0 } figcaption { color: #666; font-size: 13px }
.row { display: flex; gap: 1rem; flex-wrap: wrap; align-items: start } .row figure { flex: 0 1 auto; max-width: 66% }
h2 span { font-size: 13px; padding: 2px 8px; border-radius: 9px; color: #fff; vertical-align: middle } .good { background: #2f7d46 } .look-again { background: #b9770e } .for-an-agent { background: #a93226 }
pre { background: #fff; border: 1px solid #ddd; padding: 1rem; overflow: auto; font-size: 12px }
</style>
<h1>Pieces from models</h1>
<p>${safe(credit)}</p>
<table>${cell(head!, 'th')}${rows
    .filter((row) => row.includes(' | '))
    .map((row) => cell(row, 'td'))
    .join('\n')}</table>
<p>${safe(rows.at(-1)!)}</p>
${pieces.join('\n')}
</html>
`
}
