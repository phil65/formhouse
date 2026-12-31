/** 2D image bounding-box localization (`box`) brick: returns validated normalized regions in `[0, 1]`. */
import { isRecord } from '../../house/shapes.js'
import { assetOf } from '../repair/diagnose.js'
import type { Decide, PlaceAnswer, RawBox, Stop } from '../sentence/answers.js'
import type { BoxQuestion } from '../sentence/asked.js'

const isShare = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1

const round4 = (value: number) => Math.round(value * 10000) / 10000

/** Validated normalized bounding box in image space (`[0, 1]`, origin at top-left). */
export interface LocatedBox extends RawBox {
  /** Normalized `[x1, y1, x2, y2]` (`[left, top, right, bottom]`) in `[0, 1]`. */
  rect: [number, number, number, number]
  /** Normalized center `[x, y]` in `[0, 1]`. */
  center: [number, number]
  width: number
  height: number
  /** Normalized area (`width * height`) in `(0, 1]`. */
  area: number
}

/** Validate a raw `{ top, bottom, left, right }` box in `[0, 1]` and compute rect, center, size, and area. */
export function boxMetrics(raw: unknown): LocatedBox | undefined {
  if (!isRecord(raw)) return undefined
  const { top, bottom, left, right } = raw
  if (!isShare(top) || !isShare(bottom) || !isShare(left) || !isShare(right)) return undefined
  if (left >= right || top >= bottom) return undefined
  const width = round4(right - left)
  const height = round4(bottom - top)
  if (width <= 0 || height <= 0) return undefined
  const t = round4(top)
  const b = round4(bottom)
  const l = round4(left)
  const r = round4(right)
  return {
    top: t,
    bottom: b,
    left: l,
    right: r,
    rect: [l, t, r, b],
    center: [round4((left + right) / 2), round4((top + bottom) / 2)],
    width,
    height,
    area: round4(width * height),
  }
}

export interface LocateOptions {
  /** Rendered image (data URL or bare base64 PNG) attached as `assets.view`. Required for `box` questions. */
  image: string
  /** Optional text context sent alongside the image. Defaults to `'Locate the requested region in the image view.'`. */
  state?: string
  /** What region or object to localize in the image (e.g. `'The emptiest floor area in the room.'`). */
  instructions: string
  decide: Decide<BoxQuestion>
  signal?: Stop
}

export interface LocateResult {
  /** Primary validated box, or undefined when missing/refused/malformed. */
  box?: LocatedBox
  /** All validated boxes (`[box]` for standard `BoxAnswer`, empty when missing). */
  boxes: LocatedBox[]
  confidence?: number
  missing?: boolean
}

/**
 * Ask a vision-capable decision model (such as `~typesafe/jev-latest`) one `box` question on an image asset.
 * Validates normalized `[0, 1]` bounds and non-degenerate geometry, returning `{ box, boxes }` with center/area.
 */
export async function locate({
  image,
  state = 'Locate the requested region in the image view.',
  instructions,
  decide,
  signal,
}: LocateOptions): Promise<LocateResult> {
  if (!image.trim()) throw new RangeError('locate requires a non-empty image (data URL or base64)')
  signal?.throwIfAborted()
  const question: BoxQuestion = { type: 'box', instructions }
  const { answers } = await decide(
    {
      state,
      questions: { region: question },
      assets: { view: assetOf(image) },
    },
    { signal },
  )
  signal?.throwIfAborted()

  const raw = answers?.region as PlaceAnswer | undefined
  if (!raw || raw.type === 'refusal' || (raw.type !== undefined && raw.type !== 'box')) {
    return { boxes: [], missing: true }
  }
  if (raw.confidence !== undefined && !isShare(raw.confidence)) {
    return { boxes: [], missing: true }
  }

  const boxes: LocatedBox[] = []
  if (raw.boxes !== undefined) {
    if (!Array.isArray(raw.boxes) || !raw.boxes.length) return { boxes: [], missing: true }
    for (const item of raw.boxes) {
      const parsed = boxMetrics(item)
      if (!parsed) return { boxes: [], missing: true }
      boxes.push(parsed)
    }
  } else if (raw.box !== undefined) {
    const parsed = boxMetrics(raw.box)
    if (!parsed) return { boxes: [], missing: true }
    boxes.push(parsed)
  } else {
    return { boxes: [], missing: true }
  }

  return {
    box: boxes[0],
    boxes,
    ...(raw.confidence !== undefined && { confidence: round4(raw.confidence) }),
  }
}
