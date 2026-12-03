import { asrCost, isPeakTime, tokenCost, ttsCost } from './pricing.js'

/**
 * 本机用量账本：按「天」聚合本应用发出的请求，用于设置里的用量统计。
 *
 * 只统计本设备、本应用发起的调用 —— 官方没有公开的用量/账单接口，无法取回
 * 其他设备或其他软件的消耗。数据存在 localStorage，随清除站点数据一并清空。
 *
 * 金额在记账时按当时价格算好并存下来，之后官方调价不会让历史金额漂移；
 * token 数同时保留，便于按新价试算。
 */

export type TokenUsage = {
  /** 未命中缓存的输入 */
  input: number
  /** 命中缓存的输入 */
  cacheHit: number
  output: number
  /** 请求次数 */
  requests: number
  /** 已发生的费用（元），记账时按当时价格结算 */
  cost: number
}

export type ModelUsage = { peak: TokenUsage; offPeak: TokenUsage }

export type DayUsage = {
  /** 本地日期 YYYY-MM-DD */
  day: string
  /** 按模型分组；键是请求时使用的模型名 */
  models: Record<string, ModelUsage>
  /** 语音合成：累计字符数与费用 */
  ttsCharacters: number
  ttsCost: number
  /** 语音识别：累计音频秒数与费用 */
  asrSeconds: number
  asrCost: number
}

/** 当日按小时分布，用于看一天里什么时候花得多 */
export type HourBucket = {
  hour: number
  /** 该小时的费用（元） */
  cost: number
  /** 该小时的输入（含缓存）+ 输出 token */
  tokens: number
}

const STORAGE_KEY = 'replica:usage-ledger'
/** 保留天数：够看月度趋势，又不会让 localStorage 无限增长 */
const KEEP_DAYS = 90

const emptyTokens = (): TokenUsage => ({
  input: 0,
  cacheHit: 0,
  output: 0,
  requests: 0,
  cost: 0,
})

/** 数值兜底：NaN / undefined / 字符串都会污染后续求和，一律折成 0 */
const num = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0

const emptyDay = (day: string): DayUsage => ({
  day,
  models: {},
  ttsCharacters: 0,
  ttsCost: 0,
  asrSeconds: 0,
  asrCost: 0,
})

const emptyHours = (): HourBucket[] =>
  Array.from({ length: 24 }, (_, hour) => ({ hour, cost: 0, tokens: 0 }))

/** 本地日期（不是 UTC）：账本按用户所在时区的自然日切分 */
export const localDay = (date = new Date()): string => {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

type Ledger = {
  days: Record<string, DayUsage>
  hours: Record<string, HourBucket[]>
}

let cache: Ledger | null = null

const load = (): Ledger => {
  if (cache) {
    return cache
  }
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Ledger> | null
    const days: Record<string, DayUsage> = {}
    for (const [key, value] of Object.entries(parsed?.days ?? {})) {
      const raw = value as Partial<DayUsage> | undefined
      if (!raw || typeof raw !== 'object') {
        continue
      }
      const day = emptyDay(raw.day ?? key)
      for (const [model, usage] of Object.entries(raw.models ?? {})) {
        const entry = usage as Partial<ModelUsage> | undefined
        const bucket = (source: Partial<TokenUsage> | undefined): TokenUsage => ({
          input: num(source?.input),
          cacheHit: num(source?.cacheHit),
          output: num(source?.output),
          requests: num(source?.requests),
          cost: num(source?.cost),
        })
        day.models[model] = { peak: bucket(entry?.peak), offPeak: bucket(entry?.offPeak) }
      }
      day.ttsCharacters = num(raw.ttsCharacters)
      day.ttsCost = num(raw.ttsCost)
      day.asrSeconds = num(raw.asrSeconds)
      day.asrCost = num(raw.asrCost)
      days[key] = day
    }
    const hours: Record<string, HourBucket[]> = {}
    for (const [key, value] of Object.entries(parsed?.hours ?? {})) {
      if (!Array.isArray(value)) {
        continue
      }
      const slots = emptyHours()
      for (const item of value) {
        const slot = item as Partial<HourBucket> | undefined
        const hour = num(slot?.hour)
        if (hour >= 0 && hour < 24) {
          slots[hour] = { hour, cost: num(slot?.cost), tokens: num(slot?.tokens) }
        }
      }
      hours[key] = slots
    }
    cache = { days, hours }
  } catch {
    cache = { days: {}, hours: {} }
  }
  return cache
}

const save = (ledger: Ledger) => {
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - KEEP_DAYS)
  const limit = localDay(cutoff)
  for (const day of Object.keys(ledger.days)) {
    if (day < limit) {
      delete ledger.days[day]
    }
  }
  for (const day of Object.keys(ledger.hours)) {
    if (day < limit) {
      delete ledger.hours[day]
    }
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ledger))
  } catch {
    // 配额满时放弃写入，统计缺失不影响主流程
  }
}

const dayOf = (ledger: Ledger, day: string): DayUsage => {
  ledger.days[day] ??= emptyDay(day)
  return ledger.days[day]
}

/** 模型名归一：去掉网关前缀与大小写差异，便于同档模型合并统计 */
const modelKey = (model: string): string => {
  const name = model.trim().toLowerCase()
  if (/pro|opus/.test(name)) {
    return 'deepseek-v4-pro'
  }
  return 'deepseek-flash'
}

/**
 * 记一次对话请求的用量。
 * at 以请求**结束时**的时间为准，与官方按结算时间计费一致。
 */
export const recordChatUsage = (
  model: string,
  usage: { input: number; cacheHit: number; output: number } | undefined,
  at = new Date()
) => {
  if (!usage || (usage.input <= 0 && usage.cacheHit <= 0 && usage.output <= 0)) {
    return
  }
  const ledger = load()
  const key = localDay(at)
  const day = dayOf(ledger, key)
  const peak = isPeakTime(at)
  const slot = modelKey(model)
  const models = (day.models[slot] ??= { peak: emptyTokens(), offPeak: emptyTokens() })
  const bucket = peak ? models.peak : models.offPeak
  bucket.input += usage.input
  bucket.cacheHit += usage.cacheHit
  bucket.output += usage.output
  bucket.requests += 1
  const cost = tokenCost(slot, peak, usage)
  bucket.cost += cost

  const hours = (ledger.hours[key] ??= emptyHours())
  const hour = hours[at.getHours()]
  if (hour) {
    hour.cost += cost
    hour.tokens += usage.input + usage.cacheHit + usage.output
  }
  save(ledger)
}

/** 记一次语音合成：按字符数计费 */
export const recordTtsUsage = (characters: number, at = new Date()) => {
  if (characters <= 0) {
    return
  }
  const ledger = load()
  const day = dayOf(ledger, localDay(at))
  const cost = ttsCost(characters)
  day.ttsCharacters += characters
  day.ttsCost += cost
  const hours = (ledger.hours[localDay(at)] ??= emptyHours())
  const hour = hours[at.getHours()]
  if (hour) {
    hour.cost += cost
  }
  save(ledger)
}

/** 记一次语音识别：按音频秒数计费 */
export const recordAsrUsage = (seconds: number, at = new Date()) => {
  if (seconds <= 0) {
    return
  }
  const ledger = load()
  const day = dayOf(ledger, localDay(at))
  const cost = asrCost(seconds)
  day.asrSeconds += seconds
  day.asrCost += cost
  const hours = (ledger.hours[localDay(at)] ??= emptyHours())
  const hour = hours[at.getHours()]
  if (hour) {
    hour.cost += cost
  }
  save(ledger)
}

/** 读全部账本（按日期升序） */
export const readLedger = (): DayUsage[] => {
  const ledger = load()
  return Object.values(ledger.days).sort((a, b) => (a.day < b.day ? -1 : 1))
}

/** 读某一天的小时分布 */
export const readHourBuckets = (day = localDay()): HourBucket[] =>
  load().hours[day] ?? emptyHours()

/** 一天的汇总：对话费用与语音费用分开 */
export const dayCost = (day: DayUsage) => {
  let chat = 0
  let input = 0
  let cacheHit = 0
  let output = 0
  let requests = 0
  for (const usage of Object.values(day.models)) {
    for (const bucket of [usage.peak, usage.offPeak]) {
      chat += bucket.cost
      input += bucket.input
      cacheHit += bucket.cacheHit
      output += bucket.output
      requests += bucket.requests
    }
  }
  return {
    chat,
    speech: day.ttsCost + day.asrCost,
    total: chat + day.ttsCost + day.asrCost,
    input,
    cacheHit,
    output,
    requests,
  }
}

/** 汇总多天 */
export const sumDays = (days: DayUsage[]) => {
  const sum = {
    chat: 0,
    speech: 0,
    total: 0,
    input: 0,
    cacheHit: 0,
    output: 0,
    requests: 0,
    ttsCharacters: 0,
    asrSeconds: 0,
    ttsCost: 0,
    asrCost: 0,
  }
  for (const day of days) {
    const cost = dayCost(day)
    sum.chat += cost.chat
    sum.speech += cost.speech
    sum.total += cost.total
    sum.input += cost.input
    sum.cacheHit += cost.cacheHit
    sum.output += cost.output
    sum.requests += cost.requests
    sum.ttsCharacters += day.ttsCharacters
    sum.asrSeconds += day.asrSeconds
    sum.ttsCost += day.ttsCost
    sum.asrCost += day.asrCost
  }
  return sum
}

/** 账本里是否有数据 */
export const hasUsage = (): boolean => Object.keys(load().days).length > 0

/** 清空账本 */
export const clearUsage = () => {
  cache = { days: {}, hours: {} }
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // 忽略
  }
}