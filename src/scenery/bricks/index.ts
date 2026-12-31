/** Composable decision-model building-block helpers covering every OpenRouter / acp-web question type. */
export {
  classify,
  type ClassifyOptions,
  type ClassifyResult,
  multiClassify,
  type MultiClassifyOptions,
  type MultiClassifyResult,
} from './classify.js'
export { rate, type RateOptions, type RateResult } from './rate.js'
export { boxMetrics, locate, type LocatedBox, type LocateOptions, type LocateResult } from './locate.js'
export {
  estimate,
  type EstimateOptions,
  type EstimateResult,
  extract,
  type ExtractedValueOf,
  extractMany,
  type ExtractManyOptions,
  type ExtractManyResult,
  type ExtractNumberType,
  type ExtractOptions,
  type ExtractQuestionOf,
  type ExtractResult,
  type ExtractSettingsOf,
  type ExtractTextType,
  type ExtractType,
  forecast,
  type ForecastOptions,
  type ForecastResult,
  type MultiExtractedValueOf,
  type MultiExtractQuestionOf,
  type MultiExtractType,
} from './extract.js'
