import { create } from 'zustand'
import { android } from '../app/android.js'
import {
  availableChatTargets,
  DEFAULT_CHAT_CATALOG,
  DEEPSEEK_DEFAULT_TARGET,
  normalizeChatCatalog,
  readChatCatalog,
  resolveChatTarget,
  resolveNewChatTarget,
  type ChatCatalog,
  type ChatTarget,
  type ResolvedChatTarget,
} from './api/chatConfig.js'
import type { TtsVoice } from './api/speech.js'
import { normalizeLocation, type UserLocation } from './location.js'

export type Locale = 'zh-CN' | 'en-US'
export type LocalePreference = Locale | 'system'

/** 主题偏好；默认跟随系统 */
export type ThemePreference = 'light' | 'dark' | 'system'

/** 语音识别方式：官方 API 转写，或系统本地离线识别（免费，不上传音频） */
export type AsrMode = 'api' | 'local'

/** 新会话默认目标：固定目标，或继承最后一次手动选择。 */
export type DefaultTargetMode = 'fixed' | 'last-used'

type AccountProfile = {
  username: string
  avatar: string | null
}

/** 本机设置，Android 上的 API Key 和账号资料交给原生层存储。 */
type Settings = {
  apiKey: string | null
  chatCatalog: ChatCatalog
  lastUsedTarget: ChatTarget
  fixedTarget: ChatTarget
  defaultTargetMode: DefaultTargetMode
  /** 当前尚未发送的新会话临时选择；为空时按默认模式解析。 */
  draftTarget: ChatTarget | null
  accountProfile: AccountProfile
  locale: Locale
  localePreference: LocalePreference
  themePreference: ThemePreference
  location: UserLocation | null
  ttsVoice: TtsVoice
  asrMode: AsrMode
  autoRead: boolean
  thinking: boolean
  search: boolean
  siderCollapsed: boolean
  fontSize: number | null
  foldThinking: boolean
  pinnedSessions: string[]
}

const KEYS = {
  apiKey: 'chat-demo:api-key',
  chatConfig: 'replica:chat-config',
  legacyActiveChatBackend: 'replica:active-chat-backend',
  lastUsedTarget: 'replica:last-used-target',
  fixedTarget: 'replica:fixed-target',
  defaultTargetMode: 'replica:default-target-mode',
  accountProfile: 'replica:account-profile',
  locale: 'chat-demo:locale',
  location: 'chat-demo:location',
  themePreference: 'chat-demo:theme-preference',
  ttsVoice: 'chat-demo:tts-voice',
  asrMode: 'chat-demo:asr-mode',
  autoRead: 'replica:auto-read',
  thinking: 'chat-demo:thinking',
  search: 'chat-demo:search',
  siderCollapsed: 'chat-demo:sider-collapsed',
  fontSize: 'replica:font-size',
  foldThinking: 'replica:fold-thinking',
  pinnedSessions: 'replica:pinned-sessions',
} as const

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const write = (key: string, value: string | null) => {
  try {
    if (value === null) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, value)
    }
    return true
  } catch {
    return false
  }
}

const initialAccountProfile = (): AccountProfile => {
  try {
    const value = android ? android.readAccountProfile() : read(KEYS.accountProfile)
    const profile = JSON.parse(value ?? 'null') as Partial<AccountProfile> | null
    return {
      username: typeof profile?.username === 'string' ? profile.username : '',
      avatar:
        typeof profile?.avatar === 'string' &&
        /^data:image\/(webp|png);base64,/.test(profile.avatar)
          ? profile.avatar
          : null,
    }
  } catch {
    return { username: '', avatar: null }
  }
}

/** 位置选择模式跟随浏览器语言，与应用内选择的界面语言无关。 */
export const isChineseBrowser = (): boolean =>
  (typeof navigator === 'undefined' ? 'zh' : navigator.language).toLowerCase().startsWith('zh')

const initialLocalePreference = (): LocalePreference => {
  const saved = read(KEYS.locale)
  if (saved === 'zh-CN' || saved === 'en-US') {
    return saved
  }
  return 'system'
}

const resolveLocale = (preference: LocalePreference): Locale =>
  preference === 'system' ? (isChineseBrowser() ? 'zh-CN' : 'en-US') : preference

const initialFontSize = () => {
  const saved = read(KEYS.fontSize)
  if (saved === null || saved === 'system') {
    return null
  }
  return /^[0-6]$/.test(saved) ? Number(saved) : 2
}

const initialPinnedSessions = (): string[] => {
  try {
    const value: unknown = JSON.parse(read(KEYS.pinnedSessions) ?? '[]')
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

const initialLocation = (): UserLocation | null => {
  try {
    const location = normalizeLocation(JSON.parse(read(KEYS.location) ?? 'null'))
    if (!location) {
      return null
    }
    return isChineseBrowser()
      ? location.region === 'CN' && location.province
        ? location
        : null
      : { region: location.region }
  } catch {
    return null
  }
}

/** 未保存过时跟随系统 */
const initialThemePreference = (): ThemePreference => {
  const saved = read(KEYS.themePreference)
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

/**
 * 未保存过时用**本地离线合成**。
 * 新装用户不填任何 API Key 也能朗读，不产生费用；想用官方音色可在设置里切换。
 */
const initialTtsVoice = (): TtsVoice => {
  const saved = read(KEYS.ttsVoice)
  return saved === 'tide' || saved === 'stella' ? saved : 'local'
}

/** 未保存过时用**本地离线识别**：免费、不上传音频，与 TTS 默认保持一致 */
const initialAsrMode = (): AsrMode => (read(KEYS.asrMode) === 'api' ? 'api' : 'local')

const initialChatCatalog = (): ChatCatalog =>
  readChatCatalog(android ? (android.readChatConfig?.() ?? null) : read(KEYS.chatConfig))

const initialChatCatalogValue = initialChatCatalog()

const readStoredTarget = (key: string): ChatTarget | null => {
  try {
    const value = JSON.parse(read(key) ?? 'null') as Partial<ChatTarget> | null
    if (typeof value?.providerId === 'string' && typeof value?.modelId === 'string') {
      return { providerId: value.providerId, modelId: value.modelId }
    }
  } catch {
    // 无效目标按未保存处理。
  }
  return null
}

const fallbackTarget = (catalog: ChatCatalog): ChatTarget =>
  availableChatTargets(catalog)[0]?.target ?? { ...DEEPSEEK_DEFAULT_TARGET }

const readyTargetOrFallback = (catalog: ChatCatalog, target?: ChatTarget | null): ChatTarget => {
  if (!target) {
    return fallbackTarget(catalog)
  }
  const resolved = resolveChatTarget(catalog, target)
  return resolved?.ready ? resolved.target : fallbackTarget(catalog)
}

const firstLegacyExternalTarget = (catalog: ChatCatalog): ChatTarget | null => {
  const model = catalog.models.find((item) => item.enabled)
  if (!model) {
    return null
  }
  return { providerId: model.providerId, modelId: model.id }
}

const initialLastUsedTargetValue = (): ChatTarget => {
  const saved = readStoredTarget(KEYS.lastUsedTarget)
  if (saved) {
    return readyTargetOrFallback(initialChatCatalogValue, saved)
  }
  if (read(KEYS.legacyActiveChatBackend) === 'external') {
    return readyTargetOrFallback(initialChatCatalogValue, firstLegacyExternalTarget(initialChatCatalogValue))
  }
  return fallbackTarget(initialChatCatalogValue)
}

const initialFixedTargetValue = (): ChatTarget =>
  readyTargetOrFallback(initialChatCatalogValue, readStoredTarget(KEYS.fixedTarget))

const initialDefaultTargetMode = (): DefaultTargetMode =>
  read(KEYS.defaultTargetMode) === 'fixed' ? 'fixed' : 'last-used'

const initialLastUsedTarget = initialLastUsedTargetValue()
const initialFixedTarget = initialFixedTargetValue()
const initialDefaultTargetModeValue = initialDefaultTargetMode()

export const useSettings = create<Settings>(() => ({
  apiKey: android ? android.readApiKey() : read(KEYS.apiKey),
  chatCatalog: initialChatCatalogValue,
  lastUsedTarget: initialLastUsedTarget,
  fixedTarget: initialFixedTarget,
  defaultTargetMode: initialDefaultTargetModeValue,
  draftTarget: null,
  accountProfile: initialAccountProfile(),
  locale: resolveLocale(initialLocalePreference()),
  localePreference: initialLocalePreference(),
  location: initialLocation(),
  themePreference: initialThemePreference(),
  ttsVoice: initialTtsVoice(),
  asrMode: initialAsrMode(),
  autoRead: read(KEYS.autoRead) === 'true',
  thinking: read(KEYS.thinking) === 'true',
  search: (read(KEYS.search) ?? (android ? 'true' : 'false')) === 'true',
  siderCollapsed: read(KEYS.siderCollapsed) === 'true',
  fontSize: initialFontSize(),
  foldThinking: read(KEYS.foldThinking) !== 'false',
  pinnedSessions: initialPinnedSessions(),
}))

export const setAccountProfile = (accountProfile: AccountProfile) => {
  const { username, avatar } = accountProfile
  const value = username || avatar ? JSON.stringify(accountProfile) : null
  const persisted = android ? android.writeAccountProfile(value) : write(KEYS.accountProfile, value)
  if (!persisted) {
    return false
  }
  useSettings.setState({ accountProfile })
  return true
}

export const setPinnedSessions = (pinnedSessions: string[]) => {
  write(KEYS.pinnedSessions, JSON.stringify(pinnedSessions))
  useSettings.setState({ pinnedSessions })
}
export const setLocale = (localePreference: LocalePreference) => {
  write(KEYS.locale, localePreference)
  useSettings.setState({ localePreference, locale: resolveLocale(localePreference) })
}

export const setFontSize = (fontSize: number | null) => {
  write(KEYS.fontSize, fontSize?.toString() ?? 'system')
  useSettings.setState({ fontSize })
}

export const setFoldThinking = (foldThinking: boolean) => {
  write(KEYS.foldThinking, String(foldThinking))
  useSettings.setState({ foldThinking })
}
export const setLocation = (value: UserLocation | null) => {
  const location = normalizeLocation(value)
  write(KEYS.location, location ? JSON.stringify(location) : null)
  useSettings.setState({ location })
}

export const setThemePreference = (themePreference: ThemePreference) => {
  write(KEYS.themePreference, themePreference)
  useSettings.setState({ themePreference })
}

export const setTtsVoice = (ttsVoice: TtsVoice) => {
  write(KEYS.ttsVoice, ttsVoice)
  useSettings.setState({ ttsVoice })
}

export const setAsrMode = (asrMode: AsrMode) => {
  write(KEYS.asrMode, asrMode)
  useSettings.setState({ asrMode })
}

export const setAutoRead = (autoRead: boolean) => {
  write(KEYS.autoRead, String(autoRead))
  useSettings.setState({ autoRead })
}

export const setApiKey = (apiKey: string | null) => {
  if (android) {
    if (!android.writeApiKey(apiKey)) {
      return false
    }
  } else {
    write(KEYS.apiKey, apiKey)
  }
  useSettings.setState({ apiKey })
  return true
}

const writeStoredTarget = (key: string, target: ChatTarget) => {
  write(key, JSON.stringify(target))
}

export const setChatCatalog = (chatCatalog: ChatCatalog | null) => {
  const next = chatCatalog ? normalizeChatCatalog(chatCatalog) : DEFAULT_CHAT_CATALOG
  // 即使外部服务商为空，也要保存 DeepSeek 模型的启用状态。
  const value = chatCatalog ? JSON.stringify(next) : null
  const persisted = android ? android.writeChatConfig(value) : write(KEYS.chatConfig, value)
  if (persisted) {
    const state = useSettings.getState()
    const lastUsedTarget = readyTargetOrFallback(next, state.lastUsedTarget)
    const fixedTarget = readyTargetOrFallback(next, state.fixedTarget)
    useSettings.setState({
      chatCatalog: next,
      lastUsedTarget,
      fixedTarget,
      draftTarget: state.draftTarget
        ? readyTargetOrFallback(next, state.draftTarget)
        : null,
    })
  }
  return persisted
}

export const setLastUsedTarget = (target: ChatTarget) => {
  const next = readyTargetOrFallback(useSettings.getState().chatCatalog, target)
  writeStoredTarget(KEYS.lastUsedTarget, next)
  useSettings.setState({ lastUsedTarget: next })
}

export const setFixedTarget = (target: ChatTarget) => {
  const next = readyTargetOrFallback(useSettings.getState().chatCatalog, target)
  writeStoredTarget(KEYS.fixedTarget, next)
  useSettings.setState({ fixedTarget: next, draftTarget: null })
}

export const setDefaultTargetMode = (defaultTargetMode: DefaultTargetMode) => {
  write(KEYS.defaultTargetMode, defaultTargetMode)
  useSettings.setState({ defaultTargetMode, draftTarget: null })
}

export const setDraftTarget = (target: ChatTarget | null) => {
  const catalog = useSettings.getState().chatCatalog
  useSettings.setState({
    draftTarget: target ? readyTargetOrFallback(catalog, target) : null,
  })
}

/** 当前新建对话应使用的目标，按 draft → 固定/最后使用 → DeepSeek 回落。 */
export const resolveCurrentNewChatTarget = (): ResolvedChatTarget => {
  const state = useSettings.getState()
  return resolveNewChatTarget(
    state.chatCatalog,
    state.defaultTargetMode,
    state.fixedTarget,
    state.lastUsedTarget,
    state.draftTarget
  )
}

export const setThinking = (thinking: boolean) => {
  write(KEYS.thinking, String(thinking))
  useSettings.setState({ thinking })
}

export const setSearch = (search: boolean) => {
  write(KEYS.search, String(search))
  useSettings.setState({ search })
}

export const setSiderCollapsed = (siderCollapsed: boolean) => {
  write(KEYS.siderCollapsed, String(siderCollapsed))
  useSettings.setState({ siderCollapsed })
}
