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
  items,
  type Kind,
  kinds,
  matches,
  type Settings,
  settingsOf,
} from './gallery-stock'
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
  const names = { piece: 'Piece', suite: 'Suite', room: 'Room', style: 'House', older: 'Older type' }
  const worker = new Worker(import.meta.url, { type: 'module' })
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
  const overview = get('#overview')
  const detail = get('#detail')
  const canvas = get<HTMLCanvasElement>('canvas')
  const tiles = get('#tiles')
  const loading = get('#loading')
  const reason = get('#reason')
  const size = get('#size')
  const captions = get('#captions')
  const compare = get<HTMLButtonElement>('#compare')
  const seed = get<HTMLInputElement>('#seed')
  const copy = get<HTMLButtonElement>('#copy')
  const search = get<HTMLInputElement>('#search')
  const role = get<HTMLSelectElement>('#role')
  const tag = get<HTMLSelectElement>('#tag')
  const back = get<HTMLAnchorElement>('#back')
  let studio: Studio | undefined
  let current: Exhibit | undefined
  let settings = defaults()
  let version = 0
  let working = false
  let pending = false
  let kind: Kind | undefined
  let scroll = 0
  const pictures = new Map<Item, string>()
  const visible = new Map<Element, Item>()
  const entries = new WeakMap<Element, Item>()
  const observer = new IntersectionObserver((changes) => {
    for (const entry of changes) {
      const item = entries.get(entry.target)!
      if (entry.isIntersecting && !pictures.has(item)) visible.set(entry.target, item)
      else visible.delete(entry.target)
    }
    schedule()
  })

  function schedule() {
    if (!working && (pending || visible.size)) {
      working = true
      requestAnimationFrame(run)
    }
  }

  async function run() {
    const revision = version
    const tile = visible.entries().next().value
    const item = current?.item ?? tile?.[1]
    pending = false
    if (tile) visible.delete(tile[0])
    try {
      if (!item) return
      const firstTile = !studio && !current && item.level === 'piece'
      const result: Answer = firstTile
        ? { house: await make(await exhibit(item), defaults()) }
        : await new Promise<Answer>((resolve, reject) => {
            worker.onmessage = (event) => resolve(event.data)
            worker.onerror = (event) => reject(new Error(event.message))
            worker.postMessage({ item, settings: current ? settings : defaults() })
          })
      if (version !== revision) return
      if ('reason' in result) throw new Error(result.reason)
      studio ??= new Studio(canvas)
      if (current) {
        const labels = studio.show(result.house, item.level, result.other)
        const titles = item.level === 'older' ? ['Older type', 'Piece'] : ['Piece', 'Older type']
        size.replaceChildren(
          ...labels.map((text, index) => {
            const line = document.createElement('span')
            line.textContent = (result.other ? titles[index] + ' · ' : '') + text
            return line
          }),
        )
        captions.hidden = !result.other
        captions.replaceChildren(
          ...titles.map((title) => {
            const label = document.createElement('span')
            label.textContent = title
            return label
          }),
        )
        studio.setGrid(get<HTMLInputElement>('#grid').checked)
      } else if (tile?.[0].isConnected) {
        const url = studio.picture(result.house, item.level)
        pictures.set(item, url)
        picture(tile[0], url)
      }
    } catch (error) {
      if (version === revision) {
        if (current) {
          reason.textContent = reasonOf(error) + (size.textContent ? ' Showing the last valid model.' : '')
          reason.hidden = false
        } else if (tile) tile[0].textContent = reasonOf(error)
      }
    } finally {
      if (version === revision) {
        loading.hidden = true
        detail.setAttribute('aria-busy', 'false')
      }
      working = false
      schedule()
    }
  }

  function picture(box: Element, url: string) {
    observer.unobserve(box)
    const image = new Image()
    image.alt = ''
    image.src = url
    box.replaceChildren(image)
  }

  function tileOf(item: Item) {
    const link = document.createElement('a')
    link.className = 'tile'
    link.href = address(item)
    const box = document.createElement('div')
    box.className = 'picture'
    const url = pictures.get(item)
    if (url) picture(box, url)
    else {
      entries.set(box, item)
      observer.observe(box)
    }
    const title = document.createElement('div')
    title.className = 'title'
    const name = document.createElement('strong')
    name.textContent = item.name
    const level = document.createElement('small')
    level.textContent = names[item.level]
    title.append(name, level)
    const about = document.createElement('p')
    about.textContent = item.about
    link.append(box, title, about)
    return link
  }

  function filter() {
    version++
    observer.disconnect()
    visible.clear()
    const found = items.filter((one) => matches(one, { query: search.value, role: role.value, tag: tag.value }))
    const shown = kind ? found.filter((one) => one.level === kind) : found
    const links = [undefined, ...(Object.keys(kinds) as Kind[])].map((level) => {
      const link = document.createElement('a')
      link.href = '#' + (level ?? 'all')
      link.textContent = level ? kinds[level] : 'All'
      if (level === kind) link.setAttribute('aria-current', 'page')
      const count = document.createElement('span')
      count.textContent = String(level ? found.filter((one) => one.level === level).length : found.length)
      link.append(count)
      return link
    })
    get('#kinds').replaceChildren(...links)
    tiles.replaceChildren(...shown.map(tileOf))
    get('#empty').hidden = !!shown.length
  }

  for (const [select, key] of [
    [role, 'roles'],
    [tag, 'tags'],
  ] as const) {
    const options = new Set(items.flatMap((item) => item[key]))
    for (const name of [...options].sort()) select.add(new Option(name, name))
    select.onchange = filter
  }
  search.oninput = filter
  get('#reset').onclick = () => {
    role.value = tag.value = search.value = ''
    filter()
    search.focus()
  }

  function update() {
    if (!current) return
    version++
    const { item } = current
    const hash = address(item, settings)
    if (hash !== location.hash) history.replaceState(null, '', hash)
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
    const target = destination(location.hash)
    const item = target.item
    const revision = ++version
    pending = false
    observer.disconnect()
    visible.clear()
    studio?.clear()
    const last = current?.item
    current = undefined
    if (item && !overview.hidden) scroll = window.scrollY
    overview.hidden = !!item
    detail.hidden = !item
    document.title = item ? item.name + ' · Gallery · formhouse' : 'Gallery · formhouse'
    if (!item) {
      kind = target.kind
      filter()
      window.scrollTo(0, last ? scroll : 0)
      if (last) get<HTMLAnchorElement>('#tiles a[href="' + address(last) + '"]')?.focus({ preventScroll: true })
      return
    }
    window.scrollTo(0, 0)
    back.href = '#' + (kind ?? 'all')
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
