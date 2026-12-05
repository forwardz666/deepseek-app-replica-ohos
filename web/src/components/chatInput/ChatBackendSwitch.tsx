import { useEffect, useRef } from 'react'
import { android } from '../../app/android.js'
import {
  availableChatTargets,
  formatChatTarget,
  isExternalApiConfigured,
  nextChatTarget,
  resolveChatTarget,
  resolveMessageTarget,
  resolveNewChatTarget,
} from '../../services/api/chatConfig.js'
import {
  setSessionChatTarget,
  targetForSessionId,
  useChatStore,
} from '../../services/chat/store.js'
import { useSettings } from '../../services/settings.js'
import { createId } from '../../utils/id.js'
import { showToast } from '../base/toastState.js'
import { openSettings } from '../settings/settingsDialogState.js'
import styles from './ChatBackendSwitch.module.css'

type TargetSelectedDetail = {
  requestId?: string
  providerId?: string
  modelId?: string
}

/**
 * 始终存在的单一 Provider + Model 按钮。
 *
 * v1.0.54 起点击优先打开 ArkUI 原生模型选择面板，支持任意数量的
 * Provider/Model；原生桥不可用时才退回原来的循环切换。选择器本身
 * 不使用任何 Web 浮层，避免 ArkWeb 动态 DOM 事件问题。
 */
export const ChatBackendSwitch = ({ sessionId }: { sessionId: string | null }) => {
  const locale = useSettings((state) => state.locale)
  const catalog = useSettings((state) => state.chatCatalog)
  const defaultTargetMode = useSettings((state) => state.defaultTargetMode)
  const fixedTarget = useSettings((state) => state.fixedTarget)
  const lastUsedTarget = useSettings((state) => state.lastUsedTarget)
  const draftTarget = useSettings((state) => state.draftTarget)
  const sessionProvider = useChatStore((state) =>
    sessionId ? state.sessionCache[sessionId]?.providerId : undefined
  )
  const sessionModel = useChatStore((state) =>
    sessionId ? state.sessionCache[sessionId]?.modelId : undefined
  )
  const busy = useChatStore(
    (state) =>
      state.importingHistory ||
      (sessionId !== null && Object.hasOwn(state.streaming, sessionId))
  )
  const tr = (chinese: string, english: string) => (locale === 'zh-CN' ? chinese : english)
  const menuRequest = useRef('')
  const currentSessionId = useRef(sessionId)
  currentSessionId.current = sessionId

  useEffect(() => {
    const onSelected = (event: Event) => {
      try {
        // 原生 dispatchJsonEvent 直接传对象 detail；兼容未来/旧的字符串 detail。
        const payload = (event as CustomEvent<unknown>).detail
        const detail = (
          typeof payload === 'string' ? JSON.parse(payload) : payload
        ) as TargetSelectedDetail
        if (!detail.requestId || detail.requestId !== menuRequest.current) {
          return
        }
        if (!detail.providerId || !detail.modelId) {
          return
        }
        menuRequest.current = ''
        const target = { providerId: detail.providerId, modelId: detail.modelId }
        if (!setSessionChatTarget(currentSessionId.current, target)) {
          openSettings('externalApi')
          showToast(tr('模型配置不可用', 'The model configuration is unavailable'))
          return
        }
        const selected = availableChatTargets(
          useSettings.getState().chatCatalog
        ).find(
          (item) =>
            item.providerId === target.providerId && item.modelId === target.modelId
        )
        if (selected) {
          showToast(
            tr(
              `已切换到 ${formatChatTarget(selected)}`,
              `Switched to ${formatChatTarget(selected)}`
            )
          )
        }
      } catch {
        // 非本组件协议或无效 JSON 忽略。
      }
    }
    window.addEventListener('android-chat-target-selected', onSelected)
    return () => window.removeEventListener('android-chat-target-selected', onSelected)
  }, [])

  const current =
    sessionId === null
      ? resolveNewChatTarget(
          catalog,
          defaultTargetMode,
          fixedTarget,
          lastUsedTarget,
          draftTarget
        )
      : (sessionProvider
          ? resolveMessageTarget(catalog, sessionProvider, sessionModel, undefined)
          : resolveChatTarget(catalog, { providerId: 'deepseek', modelId: 'deepseek-flash' })) ??
        targetForSessionId(sessionId)

  const label = formatChatTarget(current)
  const available = availableChatTargets(catalog)
  const next = nextChatTarget(catalog, current)
  const hasOtherTarget = available.some(
    (target) => target.providerId !== current.providerId || target.modelId !== current.modelId
  )

  const showFallbackMessage = () => {
    if (!isExternalApiConfigured(current.apiConfig) && catalog.providers.length === 0) {
      openSettings('externalApi')
      showToast(tr('请先配置外部 API', 'Configure the external API first'))
    } else {
      showToast(tr('没有其他可用模型', 'No other model is available'))
    }
  }

  const cycleTarget = () => {
    if (!next || !hasOtherTarget) {
      showFallbackMessage()
      return
    }
    if (!setSessionChatTarget(sessionId, next.target)) {
      openSettings('externalApi')
      showToast(tr('模型配置不可用', 'The model configuration is unavailable'))
      return
    }
    showToast(tr(`已切换到 ${formatChatTarget(next)}`, `Switched to ${formatChatTarget(next)}`))
  }

  const chooseTarget = () => {
    if (busy) {
      return
    }
    if (current.providerKind === 'external' && !current.ready) {
      openSettings('externalApi')
      showToast(tr('当前外部模型配置不可用', 'The current external model is unavailable'))
      return
    }
    if (available.length <= 1) {
      showFallbackMessage()
      return
    }
    if (!android?.showChatTargetMenu) {
      cycleTarget()
      return
    }
    const requestId = createId()
    const payload = {
      requestId,
      items: available.map((target) => ({
        providerId: target.providerId,
        modelId: target.modelId,
        providerName: target.providerName,
        modelName: target.modelName,
        selected:
          target.providerId === current.providerId && target.modelId === current.modelId,
      })),
    }
    menuRequest.current = requestId
    if (!android.showChatTargetMenu(JSON.stringify(payload))) {
      menuRequest.current = ''
      cycleTarget()
    }
  }

  return (
    <div className={styles.switch} data-drawer-gesture-ignore="">
      <button
        type="button"
        className={styles.single}
        title={`${label} · ${tr('点击选择模型', 'Click to choose a model')}`}
        aria-label={`${label} · ${tr('打开模型选择器', 'Open model selector')}`}
        aria-haspopup="menu"
        disabled={busy}
        onClick={chooseTarget}
      >
        <span className={styles.provider}>{current.providerName}</span>{' '}
        <span className={styles.model}>{current.modelName}</span>
      </button>
    </div>
  )
}
