import { android } from '../../app/android.js'

export const DEFAULT_CHAT_MODEL = 'deepseek-flash'

export const CHAT_API_FORMATS = {
  messages: 'Anthropic Messages',
  chat: 'OpenAI Chat Completions',
  responses: 'OpenAI Responses',
} as const

export type ChatApiFormat = keyof typeof CHAT_API_FORMATS
/** endpoint 保存实际请求地址，供网页与 Android 共用。 */
export type ChatConfig = { model: string; endpoint: string; format: ChatApiFormat; apiKey: string }

export const CHAT_API_PATHS: Record<ChatApiFormat, string> = {
  messages: '/messages',
  chat: '/chat/completions',
  responses: '/responses',
}

/** 与 settings.ts 中 KEYS.chatConfig 保持一致 */
const CHAT_CONFIG_KEY = 'replica:chat-config'

export const DEFAULT_CHAT_CONFIG: ChatConfig = {
  model: '',
  endpoint: '',
  format: 'messages',
  apiKey: '',
}

const parseChatEndpoint = (value: string) => {
  if (!/^https?:\/\//i.test(value)) {
    return null
  }
  try {
    const url = new URL(value)
    if (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      !url.username &&
      !url.password &&
      !url.href.includes('#')
    ) {
      return url.href
    }
  } catch {
    // 无效地址由设置表单提示。
  }
  return null
}

export const chatBaseUrl = (value: string, format: ChatApiFormat) => {
  const endpoint = parseChatEndpoint(value.trim())
  if (!endpoint) {
    return null
  }
  const url = new URL(endpoint)
  const path = url.pathname.replace(/\/+$/, '')
  const suffix = CHAT_API_PATHS[format]
  url.pathname = path.endsWith(suffix) ? path.slice(0, -suffix.length) : path
  return url.href
}

export const resolveChatEndpoint = (
  value: string,
  format: ChatApiFormat,
  previous = DEFAULT_CHAT_CONFIG
) => {
  if (!value.trim()) {
    return ''
  }
  const base = chatBaseUrl(value, format)
  if (!base) {
    return null
  }
  // 原来保存的是完整地址。编辑其他设置时沿用该地址，兼容网关的自定义路由。
  if (format === previous.format && base === chatBaseUrl(previous.endpoint, format)) {
    return previous.endpoint
  }
  const url = new URL(base)
  const path = url.pathname.replace(/\/+$/, '')
  const version = format === 'messages' && !path.endsWith('/v1') ? '/v1' : ''
  url.pathname = path + version + CHAT_API_PATHS[format]
  return url.href
}

/**
 * 校验并丢弃历史遗留的「高级设置」配置。
 *
 * 早期版本提供过「高级设置」让用户填自定义端点与模型名，该入口现已移除 ——
 * 用户再也无法查看或修改这份配置。留着它只会造成看不见的故障：
 * - endpoint 非空 → 深度思考/智能搜索被判定为"不支持"而整组隐藏
 * - model 非空   → 请求带上第三方模型名（如 LongCat-2.5），
 *                  DeepSeek 官方直接拒绝：「The supported API model names are…」
 *
 * 这里**每次都校验**而不是靠一次性标记：用户的存储可能由原生 preferences 与
 * localStorage 两处提供，清理未必都能落盘，靠标记会导致旧值反复生效。
 * 判定足够便宜，直接算即可 —— 只要不符合官方要求就当作没有配置。
 */
const isLegacyConfig = (config: ChatConfig) =>
  config.endpoint !== '' ||
  // 官方只接受 deepseek 前缀的模型名，其余一律视为历史遗留
  (config.model !== '' && !config.model.toLowerCase().startsWith('deepseek'))

/** 清理成功后写回存储，避免下次启动再把旧值读出来（尽力而为） */
const persistReset = (clean: ChatConfig) => {
  try {
    localStorage.setItem(CHAT_CONFIG_KEY, JSON.stringify(clean))
  } catch {
    // 存储不可用时忽略
  }
  try {
    // 原生侧另有一份 preferences，一并覆盖，否则下次仍读到旧值
    android?.writeChatConfig?.(JSON.stringify(clean))
  } catch {
    // 桥不可用时忽略
  }
}

export const readChatConfig = (stored: string | null): ChatConfig => {
  try {
    const value = JSON.parse(stored ?? 'null') as Partial<ChatConfig> | null
    const model = typeof value?.model === 'string' ? value.model.trim() : ''
    const endpoint = typeof value?.endpoint === 'string' ? parseChatEndpoint(value.endpoint) : null
    const format = value?.format
    if (format === 'messages' || format === 'chat' || format === 'responses') {
      const config: ChatConfig = {
        model,
        endpoint: endpoint ?? '',
        format,
        apiKey: endpoint && typeof value?.apiKey === 'string' ? value.apiKey : '',
      }
      if (isLegacyConfig(config)) {
        // 历史配置：整体作废并把干净值写回，避免下次启动又读到
        persistReset(DEFAULT_CHAT_CONFIG)
        return DEFAULT_CHAT_CONFIG
      }
      return config
    }
    // format 非法时也按未配置处理，但同样要把存储修正掉
    if (model !== '') {
      persistReset(DEFAULT_CHAT_CONFIG)
    }
    return DEFAULT_CHAT_CONFIG
  } catch {
    return DEFAULT_CHAT_CONFIG
  }
}
