export const DEFAULT_CHAT_MODEL = 'deepseek-flash'

export const CHAT_API_FORMATS = {
  messages: 'Anthropic Messages',
  chat: 'OpenAI Chat Completions',
  responses: 'OpenAI Responses',
} as const

export type ChatApiFormat = keyof typeof CHAT_API_FORMATS

/**
 * 外部 OpenAI/Anthropic 兼容接口配置。
 *
 * 这是通用配置，不包含任何 LongCat 专属分支；LongCat 只是下面的一份模板。
 * version 是故意保留的：旧版的「高级设置」也使用 replica:chat-config，
 * 那些历史数据没有版本标记，必须在读取时忽略，避免隐藏旧模型名再次生效。
 */
export type ExternalApiConfig = {
  version: 1
  name: string
  model: string
  endpoint: string
  format: ChatApiFormat
  apiKey: string
  supportsThinking: boolean
}

/** 兼容现有调用点的名字。语义上只表示外部接口配置。 */
export type ChatConfig = ExternalApiConfig

export const CHAT_API_PATHS: Record<ChatApiFormat, string> = {
  messages: '/messages',
  chat: '/chat/completions',
  responses: '/responses',
}

/** 官方的 DeepSeek 仍走 Anthropic Messages 兼容入口。 */
export const DEEPSEEK_CHAT_CONFIG: ChatConfig = {
  version: 1,
  name: 'DeepSeek',
  model: DEFAULT_CHAT_MODEL,
  endpoint: '',
  format: 'messages',
  apiKey: '',
  supportsThinking: true,
}

export const DEFAULT_CHAT_CONFIG: ChatConfig = {
  version: 1,
  name: '',
  model: '',
  endpoint: '',
  format: 'chat',
  apiKey: '',
  supportsThinking: false,
}

export const LONG_CAT_TEMPLATE: ExternalApiConfig = {
  version: 1,
  name: 'LongCat',
  model: 'LongCat-2.5',
  endpoint: 'https://api.longcat.chat/openai/v1/chat/completions',
  format: 'chat',
  apiKey: '',
  supportsThinking: true,
}

/** 只接受不含用户名、密码和 fragment 的 HTTP(S) 地址。 */
export const parseChatEndpoint = (value: string): string | null => {
  if (!/^https?:\/\//i.test(value.trim())) {
    return null
  }
  try {
    const url = new URL(value.trim())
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

export const isExternalApiConfigured = (config: ChatConfig): boolean =>
  config.version === 1 &&
  config.name.trim() !== '' &&
  config.model.trim() !== '' &&
  parseChatEndpoint(config.endpoint) !== null

export const isExternalApiReady = (config: ChatConfig): boolean =>
  isExternalApiConfigured(config) && config.apiKey.trim() !== ''

/** 从 Chat Completions / Responses / Messages 地址推导 GET /models 地址。 */
export const externalModelsEndpoint = (endpoint: string): string | null => {
  const normalized = parseChatEndpoint(endpoint)
  if (!normalized) {
    return null
  }
  const url = new URL(normalized)
  const path = url.pathname.replace(/\/+$/, '')
  if (!path.endsWith('/models')) {
    const base = path.replace(/\/(?:chat\/completions|responses|messages)$/i, '')
    url.pathname = `${base}/models`
  }
  url.search = ''
  return url.href
}

/**
 * 读取外部接口配置。没有 version:1 的一律视为旧版隐藏数据并忽略。
 * 注意不要在这里静默回写旧值：旧版曾因一次性清理标记造成永久故障，
 * 现在每次读取都只做校验，真正保存由用户点保存触发。
 */
export const readChatConfig = (stored: string | null): ChatConfig => {
  try {
    const value = JSON.parse(stored ?? 'null') as Partial<ExternalApiConfig> | null
    if (value?.version !== 1) {
      return DEFAULT_CHAT_CONFIG
    }
    const format = value.format
    if (format !== 'messages' && format !== 'chat' && format !== 'responses') {
      return DEFAULT_CHAT_CONFIG
    }
    const endpoint = typeof value.endpoint === 'string' ? parseChatEndpoint(value.endpoint) : null
    return {
      version: 1,
      name: typeof value.name === 'string' ? value.name.trim() : '',
      model: typeof value.model === 'string' ? value.model.trim() : '',
      endpoint: endpoint ?? '',
      format,
      apiKey: typeof value.apiKey === 'string' ? value.apiKey : '',
      supportsThinking: value.supportsThinking === true,
    }
  } catch {
    return DEFAULT_CHAT_CONFIG
  }
}

/** 持久化前的最后一道校验；失败返回 null，调用方负责提示用户。 */
export const normalizeExternalApiConfig = (
  config: Omit<ExternalApiConfig, 'version'>
): ExternalApiConfig | null => {
  const endpoint = parseChatEndpoint(config.endpoint)
  const name = config.name.trim()
  const model = config.model.trim()
  if (!endpoint || !name || !model) {
    return null
  }
  return {
    version: 1,
    name,
    model,
    endpoint,
    format: config.format,
    apiKey: config.apiKey.trim(),
    supportsThinking: config.supportsThinking,
  }
}
