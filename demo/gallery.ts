import type { House } from '../src/house/schema'
import { controls } from './gallery-fields'
import { make, snippet } from './gallery-model'
import {
  address,
  counterpart,
  defaults,
  destination,
  exhibit,
  type Exhibit,
  type Item,
  type Kind,
  names,
  type Settings,
  settingsOf,
} from './gallery-stock'
import { catalogue } from './gallery-list'
import { Studio } from './gallery-view'

type Job = { item: Item; settings: Settings }
type Answer = { house: House; other?: House } | { reason: string }

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

// The same bundle runs in the worker. Only the names in stock can select a program.
if (typeof document === 'undefined') {
  self.onmessage = async ({ data: { item, settings } }: MessageEvent<Job>) => {
    try {
      const house = await make(await exhibit(item), settings)
      const other = settings.compare ? await make(await exhibit(counterpart(item)!), defaults()) : undefined
      self.postMessage({ house, other })
    } catch (error) {
      self.postMessage({ reason: reasonOf(error) })
    }
  }
} else gallery()

function gallery() {
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!

  const worker = new Worker(import.meta.url, { type: 'module' })
  const overview = get('#overview')
  const detail = get('#detail')
  const canvas = get<HTMLCanvasElement>('canvas')
  const loading = get('#loading')
  const reason = get('#reason')
  const size = get('#size')
  const captions = get('#captions')
  const compare = get<HTMLButtonElement>('#compare')
  const seed = get<HTMLInputElement>('#seed')
  const copy = get<HTMLButtonElement>('#copy')
  const back = get<HTMLAnchorElement>('#back')
  let studio: Studio | undefined
  let current: Exhibit | undefined
  let settings = defaults()
  let version = 0
  let working = false
  let pending = false
  const list = catalogue(schedule)
  let scroll = 0
  let lastHash = location.hash

  function schedule() {
    if (!working && (pending || list.waiting)) {
      working = true
      requestAnimationFrame(run)
    }
  }

  function present(view: Studio, level: Kind, house: House, other?: House) {
    const labels = view.show(house, level, other)
    const titles = level === 'older' ? ['Older type', 'Piece'] : ['Piece', 'Older type']
    size.replaceChildren(
      ...labels.map((text, index) => {
        const line = document.createElement('span')
        line.textContent = (other ? titles[index] + ' · ' : '') + text
        return line
      }),
    )
    captions.hidden = !other
    captions.replaceChildren(
      ...titles.map((title) => {
        const label = document.createElement('span')
        label.textContent = title
        return label
      }),
    )
    view.setGrid(get<HTMLInputElement>('#grid').checked)
    view.setPerson(get<HTMLInputElement>('#person').checked)
  }

  async function run() {
    const revision = version
    const tile = list.next()
    const item = current?.item ?? tile?.[1]
    pending = false
    try {
      if (!item) return
      if (current) {
        // A link may have changed the address before its hashchange event reaches this page.
        if (lastHash !== location.hash) return
        const hash = address(item, settings)
        if (hash !== location.hash) {
          history.replaceState(null, '', hash)
          lastHash = location.hash
        }
      }
      // The first piece can be ready before the worker has loaded.
      const firstTile = !studio && !current && item.level === 'piece'
      const result: Answer = firstTile
        ? { house: await make(await exhibit(item), defaults()) }
        : await new Promise<Answer>((resolve, reject) => {
            worker.onmessage = (event) => resolve(event.data)
            worker.onerror = (event) => reject(new Error(event.message))
            worker.postMessage({ item, settings: current ? settings : defaults() })
          })
      if (version !== revision || (tile && !tile[0].isConnected)) return
      if ('reason' in result) throw new Error(result.reason)
      studio ??= new Studio(canvas)
      if (current) {
        present(studio, item.level, result.house, result.other)
      } else if (tile?.[0].isConnected) {
        const url = await studio.picture(result.house, item.level)
        list.picture(tile[0], item, url)
      }
    } catch (error) {
      if (version === revision) {
        if (current) {
          reason.textContent = reasonOf(error) + (size.textContent ? ' Showing the last valid model.' : '')
          reason.hidden = false
        } else if (tile) tile[0].textContent = reasonOf(error)
      }
    } finally {
      if (current && version === revision) {
        loading.hidden = true
        detail.setAttribute('aria-busy', 'false')
      }
      working = false
      schedule()
    }
  }

  function update() {
    if (!current) return
    version++
    const { item } = current
    compare.setAttribute('aria-pressed', String(settings.compare))
    get('#snippet').textContent = JSON.stringify(snippet(current, settings), null, 2)
    get('#note').textContent = settings.values.slope
      ? 'Slope is only available in a scenery. House files use level ground.'
      : item.level === 'suite'
        ? 'Use the name and settings with placeSuite.'
        : !current.text
          ? 'Built into formhouse in TypeScript.'
          : ''
    copy.textContent = 'Copy JSON'
    reason.hidden = true
    loading.hidden = false
    detail.setAttribute('aria-busy', 'true')
    pending = true
    schedule()
  }

  function configure() {
    if (!current) return
    seed.value = String(settings.seed)
    get('#fields').replaceChildren(...controls(current, settings, update))
    update()
  }

  seed.oninput = () => {
    if (!Number.isSafeInteger(seed.valueAsNumber) || seed.valueAsNumber < 0) return
    settings.seed = seed.valueAsNumber
    update()
  }
  seed.onchange = () => {
    seed.value = String(settings.seed)
  }
  get('#dice').onclick = () => {
    settings.seed = crypto.getRandomValues(new Uint32Array(1))[0]! % 1000000
    seed.value = String(settings.seed)
    update()
  }
  get('#defaults').onclick = () => {
    settings = { ...defaults(), compare: settings.compare }
    configure()
  }
  compare.onclick = () => {
    settings.compare = !settings.compare
    update()
  }
  get('#fit').onclick = () => studio?.fit()
  get('#grid').onchange = (event) => studio?.setGrid((event.target as HTMLInputElement).checked)
  get('#person').onchange = (event) => studio?.setPerson((event.target as HTMLInputElement).checked)
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(get('#snippet').textContent!)
      copy.textContent = 'Copied'
    } catch {
      window.getSelection()?.selectAllChildren(get('#snippet'))
      copy.textContent = 'Use Copy'
    }
  }

  async function navigate() {
    lastHash = location.hash
    const target = destination(lastHash)
    const item = target.item
    const revision = ++version
    pending = false
    list.stop()
    studio?.clear()
    const last = current?.item
    current = undefined
    if (item && !overview.hidden) scroll = window.scrollY
    overview.hidden = !!item
    detail.hidden = !item
    document.title = item ? item.name + ' · Gallery · formhouse' : 'Gallery · formhouse'
    if (!item) {
      list.open(target.kind)
      window.scrollTo(0, last ? scroll : 0)
      if (last) get<HTMLAnchorElement>('#tiles a[href="' + address(last) + '"]')?.focus({ preventScroll: true })
      return
    }
    window.scrollTo(0, 0)
    back.href = '#' + (list.kind ?? 'all')
    size.replaceChildren()
    captions.hidden = reason.hidden = true
    loading.hidden = false
    detail.setAttribute('aria-busy', 'true')
    get('#kind').textContent = names[item.level]
    get('#name').textContent = item.name
    get('#name').focus({ preventScroll: true })
    get('#about').textContent = item.about
    compare.hidden = !counterpart(item)
    for (const element of [seed, get('label[for=seed]'), get('#dice')]) element.hidden = item.level === 'older'
    const program = get<HTMLDetailsElement>('#program')
    program.open = false
    const show = await exhibit(item)
    if (revision !== version) return
    current = show
    program.hidden = !show.text
    get('summary').textContent = 'Program · ' + (show.text?.length ?? 0).toLocaleString('en') + ' characters'
    get('#code').textContent = show.text ?? ''
    settings = settingsOf(show, target.query)
    configure()
  }

  history.scrollRestoration = 'manual'
  window.onhashchange = navigate
  void navigate()
}
