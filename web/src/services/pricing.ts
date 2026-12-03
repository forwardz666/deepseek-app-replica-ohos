/**
 * DeepSeek 官方定价与峰谷时段规则。
 *
 * 价格来源：https://api-docs.deepseek.com/zh-cn/quick_start/pricing
 * 规则：北京时间周一至周五（不含中国法定节假日）9:00-12:00、14:00-18:00 为高峰时段，
 * 其余时段（含周末与法定节假日全天）为空闲时段；空闲价 = 高峰价的一半。
 *
 * 价格可能调整，这里内置的是 2026-11-23 抓取的数值。数字只用于本地估算，
 * 与实际扣费可能有差异（官方账单为准）。
 */

/** 模型定价（元 / 百万 tokens） */
export type ModelPrice = {
  /** 输入，未命中缓存 */
  input: number
  /** 输入，命中缓存 */
  cacheHit: number
  /** 输出 */
  output: number
}

type ModelPrices = { peak: ModelPrice; offPeak: ModelPrice }

/** 按模型名前缀匹配价格。官方旧名与新名同价，按同一档计。 */
const MODEL_PRICES: { match: RegExp; prices: ModelPrices }[] = [
  {
    // deepseek-v4-pro / claude-opus*（Anthropic 映射）
    match: /(?:^|[/:])*(?:deepseek-)?v4-pro|opus/i,
    prices: {
      peak: { input: 9, cacheHit: 0.3, output: 27 },
      offPeak: { input: 4.5, cacheHit: 0.15, output: 13.5 },
    },
  },
  {
    // deepseek-flash / v4-flash / claude-haiku|sonnet（Anthropic 映射）
    match: /flash|haiku|sonnet/i,
    prices: {
      peak: { input: 2, cacheHit: 0.04, output: 8 },
      offPeak: { input: 1, cacheHit: 0.02, output: 4 },
    },
  },
]

/** 无法识别的模型按 Flash 计价（官方旧模型名的默认映射） */
const FALLBACK_PRICES: ModelPrices = MODEL_PRICES[1].prices

/** 独立工具的价格 */
export const TOOL_PRICES = {
  /** 语音合成：元 / 万字符。限时折扣价 1.5 */
  ttsPerKChar: 1.5,
  /** 语音识别：元 / 小时音频。限时折扣价 0.39 */
  asrPerHour: 0.39,
} as const

export const modelPrices = (model: string): ModelPrices => {
  for (const { match, prices } of MODEL_PRICES) {
    if (match.test(model)) {
      return prices
    }
  }
  return FALLBACK_PRICES
}

/**
 * 法定节假日（北京时间按自然日整天算空闲）。
 * 来源：国务院办公厅关于 2026 年部分节假日安排的通知。
 * 注意：调休上班的周六/日本来就不是高峰时段，因此不需要单独记录调休。
 * 次年安排通常 11 月公布，跨年前需要补录，否则 1 月 1 日会被误判为高峰。
 */
const HOLIDAYS = new Set([
  // 2026 元旦
  '2026-01-01',
  '2026-01-02',
  '2026-01-03',
  // 2026 春节
  '2026-02-15',
  '2026-02-16',
  '2026-02-17',
  '2026-02-18',
  '2026-02-19',
  '2026-02-20',
  '2026-02-21',
  '2026-02-22',
  '2026-02-23',
  // 2026 清明
  '2026-04-04',
  '2026-04-05',
  '2026-04-06',
  // 2026 劳动节
  '2026-05-01',
  '2026-05-02',
  '2026-05-03',
  '2026-05-04',
  '2026-05-05',
  // 2026 端午
  '2026-06-19',
  '2026-06-20',
  '2026-06-21',
  // 2026 中秋
  '2026-09-25',
  '2026-09-26',
  '2026-09-27',
  // 2026 国庆
  '2026-10-01',
  '2026-10-02',
  '2026-10-03',
  '2026-10-04',
  '2026-10-05',
  '2026-10-06',
  '2026-10-07',
])

/** 已收录的节假日年份；不在其中说明数据过期，调用方应提示价格可能不准 */
export const HOLIDAY_YEARS = [2026] as const

const pad = (value: number) => String(value).padStart(2, '0')

/** 判断某个时间点是否在高峰时段。传入本地时间即可：中国不实行夏令时，设备时区为 UTC+8 时与北京时间一致。 */
export const isPeakTime = (date: Date): boolean => {
  // 用 UTC+8 的日历字段，避免设备时区不是东八区时判错
  const beijing = new Date(date.getTime() + (date.getTimezoneOffset() + 480) * 60_000)
  const day = beijing.getDay()
  // 周六、周日全天空闲
  if (day === 0 || day === 6) {
    return false
  }
  const key = `${beijing.getFullYear()}-${pad(beijing.getMonth() + 1)}-${pad(beijing.getDate())}`
  if (HOLIDAYS.has(key)) {
    return false
  }
  const hour = beijing.getHours()
  return (hour >= 9 && hour < 12) || (hour >= 14 && hour < 18)
}

/** 节假日数据是否覆盖了该时间点的年份 */
export const hasHolidayData = (date: Date): boolean =>
  (HOLIDAY_YEARS as readonly number[]).includes(date.getFullYear())

type PriceInput = {
  /** 未命中缓存的输入 tokens */
  input: number
  /** 命中缓存的输入 tokens */
  cacheHit: number
  output: number
}

/** 按 token 用量算一次请求的费用（元） */
export const tokenCost = (model: string, peak: boolean, usage: PriceInput): number => {
  const price = peak ? modelPrices(model).peak : modelPrices(model).offPeak
  return (
    (usage.input * price.input + usage.cacheHit * price.cacheHit + usage.output * price.output) /
    1_000_000
  )
}

/** 语音合成费用（元）：按字符数计 */
export const ttsCost = (characters: number): number =>
  (characters / 10_000) * TOOL_PRICES.ttsPerKChar

/** 语音识别费用（元）：按音频秒数计 */
export const asrCost = (seconds: number): number =>
  (seconds / 3600) * TOOL_PRICES.asrPerHour