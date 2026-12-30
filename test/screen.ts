/** A page with a graphics card that draws nothing, but knows what it was given and what was given back. */

const WORDS: Record<string, unknown> = {
  getContextAttributes: () => ({ alpha: true, antialias: true, depth: true, premultipliedAlpha: true }),
  getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
  getSupportedExtensions: () => [],
  getProgramInfoLog: () => '',
  getShaderInfoLog: () => '',
  checkFramebufferStatus: () => 0x8cd5,
}
/** What a card says of itself; all else is a number that is large enough. */
const FACTS: Record<string, unknown> = {
  VERSION: 'WebGL 2.0',
  SHADING_LANGUAGE_VERSION: 'WebGL GLSL ES 3.00',
  SCISSOR_BOX: [0, 0, 300, 150],
  VIEWPORT: [0, 0, 300, 150],
}

export class Card {
  /** What is on it: textures, framebuffers, buffers. */
  readonly held = new Map<string, Set<object>>()
  isLost = false
  readonly context: object

  constructor(canvas: object) {
    // Far enough from each other for TEXTURE0 + 5.
    const constants = new Map<string, number>()
    const names = new Map<unknown, string>()
    const own: Record<string, unknown> = {
      ...WORDS,
      canvas,
      drawingBufferColorSpace: 'srgb',
      getParameter: (name: number) => FACTS[names.get(name)!] ?? 32,
      getProgramParameter: (_: object, name: number) => (names.get(name) === 'LINK_STATUS' ? true : 0),
      getShaderParameter: () => true,
      isContextLost: () => this.isLost,
      getExtension: (name: string) =>
        name === 'WEBGL_lose_context' ? { loseContext: () => (this.isLost = true) } : /float|anisotropic/.test(name) ? {} : null, // prettier-ignore
    }
    this.context = new Proxy(own, {
      get: (_, name: string) => {
        if (name in own) return own[name]
        if (/^[A-Z][A-Z0-9_]*$/.test(name)) {
          if (!constants.has(name)) {
            constants.set(name, 1000 * (constants.size + 1))
            names.set(constants.get(name), name)
          }
          return constants.get(name)
        }
        const [, does, what] = /^(create|delete)(\w+)$/.exec(name) ?? []
        if (!does) return (own[name] = () => null)
        const held = this.held.get(what!) ?? new Set()
        this.held.set(what!, held)
        return (own[name] =
          does === 'create'
            ? () => {
                const one = {}
                held.add(one)
                return one
              }
            : (one: object) => void held.delete(one))
      },
    })
  }

  count(what: 'Texture' | 'Framebuffer' | 'Renderbuffer'): number {
    return this.held.get(what)?.size ?? 0
  }
}

/** Something of the page that is as large as it is told. */
export class Element extends EventTarget {
  clientWidth = 400
  clientHeight = 300
  width = 300
  height = 150
  style: Record<string, unknown> = { touchAction: '' }
  classList = { add: () => {}, remove: () => {}, toggle: () => {} }
  ownerDocument = { addEventListener: () => {}, removeEventListener: () => {} }
  children: unknown[] = []
  card: Card | undefined
  /** All that was painted on it. */
  painted = 0
  getContext(kind: string): object | null {
    if (kind.startsWith('webgl')) return (this.card ??= new Card(this)).context
    const painting = {
      measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    }
    return new Proxy(painting, {
      get: (own, name) => (name in own ? own[name as keyof typeof own] : () => void this.painted++),
      set: () => true,
    })
  }
  getRootNode = () => this
  getBoundingClientRect = () => ({ left: 0, top: 0, width: this.clientWidth, height: this.clientHeight })
  setAttribute(): void {}
  setPointerCapture(): void {}
  releasePointerCapture(): void {}
  focus(): void {}
  remove(): void {}
  append(...all: unknown[]): void {
    this.children.push(...all)
  }
  prepend(...all: unknown[]): void {
    this.children.unshift(...all)
  }
  toDataURL = () => 'data:,'
}

/** Runs something in such a page; `cards`: those of all renderers it makes. */
export async function onScreen<T>(
  work: (page: { cards: () => Card[]; tick: () => void }) => T | Promise<T>,
): Promise<T> {
  const made: Element[] = []
  const createElement = () => {
    const one = new Element()
    made.push(one)
    return one
  }
  let waiting: ((now: number) => void)[] = []
  const [later, timers] = [setTimeout, [] as ReturnType<typeof setTimeout>[]]
  const page = {
    document: { createElement, createElementNS: createElement, documentElement: { lang: 'en' } },
    devicePixelRatio: 1,
    screen: { width: 1200, height: 800 },
    ResizeObserver: class {
      observe(): void {}
      disconnect(): void {}
    },
    requestAnimationFrame: (next: (now: number) => void) => waiting.push(next),
    cancelAnimationFrame: () => {},
    // What waits when the page is closed would wake up in another test.
    setTimeout: (...said: Parameters<typeof setTimeout>) => {
      const timer = later(...said)
      timers.push(timer)
      return timer
    },
    getComputedStyle: () => ({ position: 'relative' }),
  }
  const before = Object.keys(page).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const)
  for (const [name, value] of Object.entries(page))
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  try {
    return await work({
      cards: () => made.flatMap(({ card }) => card ?? []),
      tick: () => {
        const now = waiting
        waiting = []
        for (const next of now) next(performance.now())
      },
    })
  } finally {
    for (const timer of timers) clearTimeout(timer)
    for (const [name, own] of before) {
      if (own) Object.defineProperty(globalThis, name, own)
      else Reflect.deleteProperty(globalThis, name)
    }
  }
}
