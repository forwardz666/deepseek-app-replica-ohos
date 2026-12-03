import { API_ORIGIN, request } from './client.js'
import { useSettings } from '../settings.js'

/** 余额条目：账户可能是人民币也可能是美元 */
export type BalanceInfo = {
  currency: string
  /** 总可用余额（含赠金） */
  total: number
  /** 未过期的赠金 */
  granted: number
  /** 充值余额 */
  toppedUp: number
}

export type Balance = {
  /** 账户余额是否还够调用 */
  available: boolean
  infos: BalanceInfo[]
}

type RawBalance = {
  is_available?: unknown
  balance_infos?: unknown
}

const num = (value: unknown) => {
  const parsed = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : NaN
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * GET /user/balance 查询账户余额。接口本身免费，不消耗额度。
 *
 * 余额属于 DeepSeek 账户，与"对话用哪个端点"无关：
 * 只要配了 DeepSeek Key 就应该能查。
 */
export const fetchBalance = async (signal?: AbortSignal): Promise<Balance | null> => {
  const { apiKey } = useSettings.getState()
  if (!apiKey) {
    return null
  }
  const response = await request(`${API_ORIGIN}/user/balance`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    credentials: 'omit',
    signal,
  })
  const body = (await response.json()) as RawBalance
  const infos = Array.isArray(body.balance_infos) ? body.balance_infos : []
  return {
    available: body.is_available === true,
    infos: infos.flatMap((item): BalanceInfo[] => {
      if (typeof item !== 'object' || item === null) {
        return []
      }
      const info = item as Record<string, unknown>
      return [
        {
          currency: typeof info.currency === 'string' ? info.currency : 'CNY',
          total: num(info.total_balance),
          granted: num(info.granted_balance),
          toppedUp: num(info.topped_up_balance),
        },
      ]
    }),
  }
}

/** 金额格式化：人民币两位小数，其余币种按符号区分 */
export const formatMoney = (value: number, currency = 'CNY'): string => {
  const symbol = currency === 'USD' ? '$' : '¥'
  if (value > 0 && value < 0.01) {
    return `<${symbol}0.01`
  }
  return `${symbol}${value.toFixed(2)}`
}