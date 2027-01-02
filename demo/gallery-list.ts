import { address, type Item, items, type Kind, byName, kinds, matches, names } from './gallery-stock'

export function catalogue(schedule: () => void) {
  let kind: Kind | undefined
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
  const tiles = get('#tiles')
  const search = get<HTMLInputElement>('#search')
  const role = get<HTMLSelectElement>('#role')
  const tag = get<HTMLSelectElement>('#tag')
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

  function picture(box: Element, item: Item, url: string) {
    pictures.set(item, url)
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
    if (url) picture(box, item, url)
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
    stop()
    const query = search.value
    const found = byName(
      items.filter((one) => matches(one, { query, role: role.value, tag: tag.value })),
      query,
    )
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
    const restore = get('#kinds').contains(document.activeElement)
    get('#kinds').replaceChildren(...links)
    if (restore) get('#kinds [aria-current]').focus({ preventScroll: true })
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

  function stop() {
    observer.disconnect()
    visible.clear()
  }

  return {
    stop,
    picture,
    get kind() {
      return kind
    },
    get waiting() {
      return visible.size > 0
    },
    next() {
      const tile = visible.entries().next().value
      if (tile) visible.delete(tile[0])
      return tile
    },
    open(level: Kind | undefined) {
      kind = level
      filter()
    },
  }
}
