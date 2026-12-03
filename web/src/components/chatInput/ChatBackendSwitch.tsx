import clsx from 'clsx'
import { isExternalApiConfigured, isExternalApiReady } from '../../services/api/chatConfig.js'
import { useChatStore, setSessionChatBackend } from '../../services/chat/store.js'
import { useSettings, type ChatBackend } from '../../services/settings.js'
import { showToast } from '../base/toastState.js'
import { openSettings } from '../settings/settingsDialogState.js'
import styles from './ChatBackendSwitch.module.css'

/**
 * 始终渲染的两个固定按钮，不使用任何动态浮层。
 *
 * 之前 ArkWeb 对“点击后才出现的列表/浮层”事件传递不稳定，所以第一版
 * 只提供 DeepSeek / 外部接口两个固定入口；以后接口超过两个时再改用原生
 * ActionSheet，而不是重新在 WebView 里画选择器。
 */
export const ChatBackendSwitch = ({ sessionId }: { sessionId: string | null }) => {
  const locale = useSettings((state) => state.locale)
  const activeBackend = useSettings((state) => state.activeChatBackend)
  const config = useSettings((state) => state.chatConfig)
  const sessionProvider = useChatStore((state) =>
    sessionId ? state.sessionCache[sessionId]?.providerId : undefined
  )
  const busy = useChatStore(
    (state) =>
      state.importingHistory ||
      (sessionId !== null && Object.hasOwn(state.streaming, sessionId))
  )
  const tr = (chinese: string, english: string) => (locale === 'zh-CN' ? chinese : english)
  const current: ChatBackend =
    sessionId === null ? activeBackend : (sessionProvider ?? 'deepseek')
  const configured = isExternalApiConfigured(config)
  const externalLabel = configured
    ? config.name || config.model || tr('外部 API', 'External API')
    : tr('+ 外部 API', '+ External API')

  const switchTo = (backend: ChatBackend) => {
    if (backend === current) {
      return
    }
    if (backend === 'external' && !isExternalApiReady(config)) {
      openSettings('externalApi')
      showToast(tr('请先配置外部 API', 'Configure the external API first'))
      return
    }
    if (!setSessionChatBackend(sessionId, backend)) {
      openSettings('externalApi')
      showToast(tr('外部 API 配置不可用', 'The external API configuration is unavailable'))
      return
    }
    showToast(
      backend === 'external'
        ? tr(`已切换到 ${config.name || config.model}`, `Switched to ${config.name || config.model}`)
        : tr('已切换到 DeepSeek', 'Switched to DeepSeek')
    )
  }

  return (
    <div className={styles.switch} data-drawer-gesture-ignore="" role="group" aria-label={tr('聊天接口', 'Chat backend')}>
      <button
        type="button"
        className={clsx(styles.option, current === 'deepseek' && styles.active)}
        aria-pressed={current === 'deepseek'}
        disabled={busy}
        onClick={() => switchTo('deepseek')}
      >
        DeepSeek
      </button>
      <button
        type="button"
        className={clsx(
          styles.option,
          current === 'external' && styles.active,
          !configured && styles.unconfigured
        )}
        aria-pressed={current === 'external'}
        title={configured ? `${config.name} · ${config.model}` : undefined}
        disabled={busy}
        onClick={() => switchTo('external')}
      >
        <span className={styles.label}>{externalLabel}</span>
        {configured ? <span className={styles.model}>{config.model}</span> : null}
      </button>
    </div>
  )
}
