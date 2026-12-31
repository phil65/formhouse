/**
 * Typed value extraction, estimation, and forecasting bricks (`extract_*`, `multi_extract_*`, `extract_estimate`,
 * `extract_forecast`). Requires a value-capable decision model such as `liquid/d1.2`.
 */
import { isRecord } from '../../house/shapes.js'
import { assetOf } from '../repair/diagnose.js'
import type { Decide, DecisionAsset, DecisionDistribution, PlaceAnswer, Stop } from '../sentence/answers.js'
import type {
  EstimateQuestion,
  EstimateSettings,
  ExtractNumberQuestion,
  ExtractQuestion,
  ForecastQuestion,
  ForecastSettings,
  MultiExtractNumberQuestion,
  MultiExtractQuestion,
  NumberSettings,
  ValueSettings,
} from '../sentence/asked.js'

const isShare = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const round4 = (value: number) => Math.round(value * 10000) / 10000

function everyDense<T>(value: unknown, pred: (item: unknown) => item is T): value is T[] {
  if (!Array.isArray(value)) return false
  for (let i = 0; i < value.length; i++) {
    if (!(i in value) || !pred(value[i])) return false
  }
  return true
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value)
}

function isIsoTime(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/i.test(value)
  )
}

function isIsoDateTime(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = /^(\d{4}-\d{2}-\d{2})[T ](.+)$/.exec(value)
  return Boolean(match && isIsoDate(match[1]) && isIsoTime(match[2]))
}

const isValidValueFor = (type: ExtractType | MultiExtractType): ((v: unknown) => boolean) => {
  switch (type) {
    case 'extract_number':
    case 'extract_duration':
    case 'multi_extract_number':
      return isFiniteNumber
    case 'extract_date':
    case 'multi_extract_date':
      return isIsoDate
    case 'extract_time':
      return isIsoTime
    case 'extract_datetime':
      return isIsoDateTime
    case 'extract_text':
    case 'multi_extract_text':
      return (v): v is string => typeof v === 'string'
  }
}

const assetsOf = (image?: string, asset?: DecisionAsset): Record<string, DecisionAsset> | undefined =>
  asset ? { view: asset } : image ? { view: assetOf(image) } : undefined

function validateBaseMeta(
  raw: PlaceAnswer,
): { ok: true; p_null?: number; confidence?: number; source?: 'state' | 'image' | 'document' } | { ok: false } {
  if (raw.p_null !== undefined && !isShare(raw.p_null)) return { ok: false }
  if (raw.confidence !== undefined && !isShare(raw.confidence)) return { ok: false }
  if (raw.source !== undefined && raw.source !== 'state' && raw.source !== 'image' && raw.source !== 'document')
    return { ok: false }
  return {
    ok: true,
    ...(raw.p_null !== undefined && { p_null: round4(raw.p_null) }),
    ...(raw.confidence !== undefined && { confidence: round4(raw.confidence) }),
    ...(raw.source !== undefined && { source: raw.source }),
  }
}

export type ExtractTextType = ExtractQuestion['type']
export type ExtractNumberType = ExtractNumberQuestion['type']
export type ExtractType = ExtractTextType | ExtractNumberType
export type ExtractedValueOf<T extends ExtractType> = T extends ExtractNumberType ? number : string
export type ExtractSettingsOf<T extends ExtractType> = T extends ExtractNumberType ? NumberSettings : ValueSettings
export type ExtractQuestionOf<T extends ExtractType> = T extends ExtractNumberType
  ? ExtractNumberQuestion
  : ExtractQuestion

export interface ExtractOptions<T extends ExtractType> {
  type: T
  state: string
  instructions?: string
  criteria?: ExtractSettingsOf<T>
  image?: string
  asset?: DecisionAsset
  reference_date?: string
  decide: Decide<ExtractQuestionOf<T>>
  signal?: Stop
}

export interface ExtractResult<Value> {
  /** Extracted value, or `null` when the state does not contain it (or when `missing: true`). */
  value: Value | null
  guess?: Value
  p_null?: number
  confidence?: number
  unit?: string
  span?: [number, number]
  source?: 'state' | 'image' | 'document'
  missing?: boolean
}

/**
 * Extract one typed value (`extract_text`, `extract_date`, `extract_time`, `extract_datetime`, `extract_number`,
 * `extract_duration`). Distinguishes a valid `value: null` (`missing` undefined) from refusals/malformed answers
 * (`missing: true`).
 */
export async function extract<T extends ExtractType>({
  type,
  state,
  instructions,
  criteria,
  image,
  asset,
  reference_date,
  decide,
  signal,
}: ExtractOptions<T>): Promise<ExtractResult<ExtractedValueOf<T>>> {
  signal?.throwIfAborted()
  const question = {
    type,
    ...(instructions !== undefined && { instructions }),
    ...(criteria !== undefined && { criteria }),
  } as ExtractQuestionOf<T>
  const assets = assetsOf(image, asset)
  const { answers } = await decide(
    {
      state,
      questions: { item: question },
      ...(assets && { assets }),
      ...(reference_date !== undefined && { reference_date }),
    },
    { signal },
  )
  signal?.throwIfAborted()

  const raw = answers?.item as PlaceAnswer | undefined
  if (!raw || raw.type === 'refusal' || (raw.type !== undefined && raw.type !== type)) {
    return { value: null, missing: true }
  }
  const meta = validateBaseMeta(raw)
  if (!meta.ok) return { value: null, missing: true }

  const isVal = isValidValueFor(type) as (v: unknown) => v is ExtractedValueOf<T>
  if (raw.value === undefined || (raw.value !== null && !isVal(raw.value))) {
    return { value: null, missing: true }
  }
  if (raw.guess !== undefined && !isVal(raw.guess)) {
    return { value: null, missing: true }
  }
  let span: [number, number] | undefined
  if (raw.span !== undefined) {
    if (
      !everyDense(raw.span, (v): v is number => Number.isSafeInteger(v)) ||
      raw.span.length !== 2 ||
      raw.span[0]! < 0 ||
      raw.span[1]! < raw.span[0]!
    ) {
      return { value: null, missing: true }
    }
    span = [raw.span[0]!, raw.span[1]!]
  }

  return {
    value: raw.value as ExtractedValueOf<T> | null,
    ...(raw.guess !== undefined && { guess: raw.guess as ExtractedValueOf<T> }),
    ...(meta.p_null !== undefined && { p_null: meta.p_null }),
    ...(meta.confidence !== undefined && { confidence: meta.confidence }),
    ...(typeof raw.unit === 'string' && { unit: raw.unit }),
    ...(span && { span }),
    ...(meta.source !== undefined && { source: meta.source }),
  }
}

export type MultiExtractType = MultiExtractQuestion['type'] | MultiExtractNumberQuestion['type']
export type MultiExtractedValueOf<T extends MultiExtractType> = T extends 'multi_extract_number' ? number : string
export type MultiExtractQuestionOf<T extends MultiExtractType> = T extends 'multi_extract_number'
  ? MultiExtractNumberQuestion
  : MultiExtractQuestion

export interface ExtractManyOptions<T extends MultiExtractType> {
  type: T
  state: string
  instructions?: string
  criteria?: T extends 'multi_extract_number' ? NumberSettings : ValueSettings
  image?: string
  asset?: DecisionAsset
  reference_date?: string
  decide: Decide<MultiExtractQuestionOf<T>>
  signal?: Stop
}

export interface ExtractManyResult<Value> {
  value: Value[] | null
  guess?: Value[]
  p_null?: number
  confidence?: number
  confidences?: number[]
  source?: 'state' | 'image' | 'document'
  missing?: boolean
}

/** Extract every matching text, date, or number value from a state (`multi_extract_*`). */
export async function extractMany<T extends MultiExtractType>({
  type,
  state,
  instructions,
  criteria,
  image,
  asset,
  reference_date,
  decide,
  signal,
}: ExtractManyOptions<T>): Promise<ExtractManyResult<MultiExtractedValueOf<T>>> {
  signal?.throwIfAborted()
  const question = {
    type,
    ...(instructions !== undefined && { instructions }),
    ...(criteria !== undefined && { criteria }),
  } as MultiExtractQuestionOf<T>
  const assets = assetsOf(image, asset)
  const { answers } = await decide(
    {
      state,
      questions: { items: question },
      ...(assets && { assets }),
      ...(reference_date !== undefined && { reference_date }),
    },
    { signal },
  )
  signal?.throwIfAborted()

  const raw = answers?.items as PlaceAnswer | undefined
  if (!raw || raw.type === 'refusal' || (raw.type !== undefined && raw.type !== type)) {
    return { value: null, missing: true }
  }
  const meta = validateBaseMeta(raw)
  if (!meta.ok) return { value: null, missing: true }

  const isEl = isValidValueFor(type) as (v: unknown) => v is MultiExtractedValueOf<T>
  const isList = (v: unknown): v is MultiExtractedValueOf<T>[] => everyDense(v, isEl)

  if (raw.value === undefined || (raw.value !== null && !isList(raw.value))) {
    return { value: null, missing: true }
  }
  if (raw.guess !== undefined && !isList(raw.guess)) {
    return { value: null, missing: true }
  }
  if (raw.confidences !== undefined && !everyDense(raw.confidences, isShare)) {
    return { value: null, missing: true }
  }

  return {
    value: raw.value === null ? null : [...(raw.value as MultiExtractedValueOf<T>[])],
    ...(raw.guess !== undefined && { guess: [...(raw.guess as MultiExtractedValueOf<T>[])] }),
    ...(meta.p_null !== undefined && { p_null: meta.p_null }),
    ...(meta.confidence !== undefined && { confidence: meta.confidence }),
    ...(raw.confidences !== undefined && { confidences: raw.confidences.map(round4) }),
    ...(meta.source !== undefined && { source: meta.source }),
  }
}

function validateEstimateBounds(criteria: EstimateSettings, who: string): boolean {
  const numeric = typeof criteria.min === 'number'
  if (numeric) {
    if (!isFiniteNumber(criteria.min) || !isFiniteNumber(criteria.max) || criteria.min >= criteria.max) {
      throw new RangeError(`${who} requires finite numeric min < max`)
    }
    return true
  }
  if (!isIsoDate(criteria.min) || !isIsoDate(criteria.max) || criteria.min >= criteria.max) {
    throw new RangeError(`${who} requires matching finite numeric or ISO-date (YYYY-MM-DD) min < max`)
  }
  return false
}

function orderedQuantiles(
  p10: number | string | undefined,
  median: number | string | undefined,
  p90: number | string | undefined,
): boolean {
  if (p10 !== undefined && median !== undefined && p10 > median) return false
  if (median !== undefined && p90 !== undefined && median > p90) return false
  if (p10 !== undefined && p90 !== undefined && p10 > p90) return false
  return true
}

function parseDistribution(raw: unknown, numeric: boolean): DecisionDistribution | undefined {
  if (!isRecord(raw)) return undefined
  const isScalar = (v: unknown): v is number | string => (numeric ? isFiniteNumber(v) : isIsoDate(v))
  if (raw.value === undefined || (raw.value !== null && !isScalar(raw.value))) return undefined
  for (const key of ['mean', 'median', 'p10', 'p90'] as const) {
    if (raw[key] !== undefined && !isScalar(raw[key])) return undefined
  }
  if (
    !orderedQuantiles(
      raw.p10 as number | string | undefined,
      raw.median as number | string | undefined,
      raw.p90 as number | string | undefined,
    )
  )
    return undefined
  if (raw.p_below !== undefined && !isShare(raw.p_below)) return undefined
  if (raw.p_above !== undefined && !isShare(raw.p_above)) return undefined
  if (((raw.p_below as number | undefined) ?? 0) + ((raw.p_above as number | undefined) ?? 0) > 1 + 1e-9)
    return undefined
  if (raw.quantiles !== undefined && !everyDense(raw.quantiles, isScalar)) return undefined
  return {
    value: raw.value as number | string | null,
    ...(raw.mean !== undefined && { mean: raw.mean as number | string }),
    ...(raw.median !== undefined && { median: raw.median as number | string }),
    ...(raw.p10 !== undefined && { p10: raw.p10 as number | string }),
    ...(raw.p90 !== undefined && { p90: raw.p90 as number | string }),
    ...(raw.p_below !== undefined && { p_below: round4(raw.p_below as number) }),
    ...(raw.p_above !== undefined && { p_above: round4(raw.p_above as number) }),
    ...(raw.quantiles !== undefined && { quantiles: [...(raw.quantiles as (number | string)[])] }),
  }
}

export interface EstimateOptions {
  state: string
  instructions?: string
  criteria: EstimateSettings
  image?: string
  asset?: DecisionAsset
  reference_date?: string
  decide: Decide<EstimateQuestion>
  signal?: Stop
}

export interface EstimateResult extends DecisionDistribution {
  guess?: number | string
  p_null?: number
  confidence?: number
  source?: 'state' | 'image' | 'document'
  missing?: boolean
}

/** Estimate a numeric or ISO-date distribution (`extract_estimate`) with validated `value`, `p10`, `p90`, and `p_null`. */
export async function estimate({
  state,
  instructions,
  criteria,
  image,
  asset,
  reference_date,
  decide,
  signal,
}: EstimateOptions): Promise<EstimateResult> {
  const numeric = validateEstimateBounds(criteria, 'estimate')
  signal?.throwIfAborted()
  const question: EstimateQuestion = {
    type: 'extract_estimate',
    ...(instructions !== undefined && { instructions }),
    criteria,
  }
  const assets = assetsOf(image, asset)
  const { answers } = await decide(
    {
      state,
      questions: { est: question },
      ...(assets && { assets }),
      ...(reference_date !== undefined && { reference_date }),
    },
    { signal },
  )
  signal?.throwIfAborted()

  const raw = answers?.est as PlaceAnswer | undefined
  if (!raw || raw.type === 'refusal' || (raw.type !== undefined && raw.type !== 'extract_estimate')) {
    return { value: null, missing: true }
  }
  const meta = validateBaseMeta(raw)
  if (!meta.ok) return { value: null, missing: true }
  const dist = parseDistribution(raw, numeric)
  if (!dist) return { value: null, missing: true }
  const isScalar = (v: unknown): v is number | string => (numeric ? isFiniteNumber(v) : isIsoDate(v))
  if (raw.guess !== undefined && !isScalar(raw.guess)) return { value: null, missing: true }

  return {
    ...dist,
    ...(raw.guess !== undefined && { guess: raw.guess as number | string }),
    ...(meta.p_null !== undefined && { p_null: meta.p_null }),
    ...(meta.confidence !== undefined && { confidence: meta.confidence }),
    ...(meta.source !== undefined && { source: meta.source }),
  }
}

export interface ForecastOptions {
  state: string
  instructions?: string
  criteria: ForecastSettings
  image?: string
  asset?: DecisionAsset
  reference_date?: string
  decide: Decide<ForecastQuestion>
  signal?: Stop
}

export interface ForecastResult {
  value: (number | string)[] | null
  guess?: (number | string)[]
  mean?: (number | string)[]
  median?: (number | string)[]
  p10?: (number | string)[]
  p90?: (number | string)[]
  steps?: DecisionDistribution[]
  p_null?: number
  confidence?: number
  source?: 'state' | 'image' | 'document'
  missing?: boolean
}

/** Forecast a numeric or ISO-date series over `criteria.horizon` steps (`extract_forecast`). */
export async function forecast({
  state,
  instructions,
  criteria,
  image,
  asset,
  reference_date,
  decide,
  signal,
}: ForecastOptions): Promise<ForecastResult> {
  const numeric = validateEstimateBounds(criteria, 'forecast')
  if (!Number.isSafeInteger(criteria.horizon) || criteria.horizon < 1) {
    throw new RangeError(`forecast requires a positive integer horizon, got ${criteria.horizon}`)
  }
  signal?.throwIfAborted()
  const question: ForecastQuestion = {
    type: 'extract_forecast',
    ...(instructions !== undefined && { instructions }),
    criteria,
  }
  const assets = assetsOf(image, asset)
  const { answers } = await decide(
    {
      state,
      questions: { fc: question },
      ...(assets && { assets }),
      ...(reference_date !== undefined && { reference_date }),
    },
    { signal },
  )
  signal?.throwIfAborted()

  const raw = answers?.fc as PlaceAnswer | undefined
  if (!raw || raw.type === 'refusal' || (raw.type !== undefined && raw.type !== 'extract_forecast')) {
    return { value: null, missing: true }
  }
  const meta = validateBaseMeta(raw)
  if (!meta.ok) return { value: null, missing: true }

  const isScalar = (v: unknown): v is number | string => (numeric ? isFiniteNumber(v) : isIsoDate(v))
  const isSeries = (v: unknown): v is (number | string)[] => everyDense(v, isScalar) && v.length === criteria.horizon

  if (raw.value === undefined || (raw.value !== null && !isSeries(raw.value))) {
    return { value: null, missing: true }
  }
  for (const key of ['guess', 'mean', 'median', 'p10', 'p90'] as const) {
    if (raw[key] !== undefined && !isSeries(raw[key])) return { value: null, missing: true }
  }
  for (let i = 0; i < criteria.horizon; i++) {
    const p10 = Array.isArray(raw.p10) ? (raw.p10[i] as number | string) : undefined
    const median = Array.isArray(raw.median) ? (raw.median[i] as number | string) : undefined
    const p90 = Array.isArray(raw.p90) ? (raw.p90[i] as number | string) : undefined
    if (!orderedQuantiles(p10, median, p90)) return { value: null, missing: true }
  }
  let steps: DecisionDistribution[] | undefined
  if (raw.steps !== undefined) {
    if (!Array.isArray(raw.steps) || raw.steps.length !== criteria.horizon) return { value: null, missing: true }
    steps = []
    for (let i = 0; i < raw.steps.length; i++) {
      if (!(i in raw.steps)) return { value: null, missing: true }
      const parsed = parseDistribution(raw.steps[i], numeric)
      if (!parsed) return { value: null, missing: true }
      steps.push(parsed)
    }
  }

  return {
    value: raw.value === null ? null : [...(raw.value as (number | string)[])],
    ...(raw.guess !== undefined && { guess: [...(raw.guess as (number | string)[])] }),
    ...(raw.mean !== undefined && { mean: [...(raw.mean as (number | string)[])] }),
    ...(raw.median !== undefined && { median: [...(raw.median as (number | string)[])] }),
    ...(raw.p10 !== undefined && { p10: [...(raw.p10 as (number | string)[])] }),
    ...(raw.p90 !== undefined && { p90: [...(raw.p90 as (number | string)[])] }),
    ...(steps && { steps }),
    ...(meta.p_null !== undefined && { p_null: meta.p_null }),
    ...(meta.confidence !== undefined && { confidence: meta.confidence }),
    ...(meta.source !== undefined && { source: meta.source }),
  }
}
