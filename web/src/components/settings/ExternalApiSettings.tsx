import { useState } from 'react'
import { android } from '../../app/android.js'
import {
  externalModelsEndpoint,
  isExternalApiConfigured,
  LONG_CAT_TEMPLATE,
  normalizeExternalApiConfig,
  type ChatApiFormat,
} from '../../services/api/chatConfig.js'
import {
  setActiveChatBackend,
  setChatConfig,
  useSettings,
} from '../../services/settings.js'
import { showToast } from '../base/toastState.js'
import styles from './ExternalApiSettings.module.css'

type TestEvent = {
  id: string
  ok: boolean
  status?: number
  message?: string
  body?: string
}

type TestResult = { status: number; models: string[] }

const parseModels = (body: string): string[] => {
  try {
    const value = JSON.parse(body) as { data?: Array<{ id?: unknown }> }
    if (!Array.isArray(value.data)) {
      return []
    }
    return value.data
      .map((item) => (typeof item.id === 'string' ? item.id : ''))
      .filter((id) => id !== '')
  } catch {
    return []
  }
}

const testDirect = async (url: string, apiKey: string): Promise<TestResult> => {
  const response = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    credentials: 'omit',
    redirect: 'error',
  })
  const body = await response.text()
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}${body ? `: ${body.slice(0, 240)}` : ''}`)
  }
  return { status: response.status, models: parseModels(body) }
}

const testNative = (url: string, apiKey: string): Promise<TestResult> =>
  new Promise((resolve, reject) => {
    const device = android
    if (!device?.testExternalApi) {
      reject(new Error('native tester unavailable'))
      return
    }
    const id = device.testExternalApi(url, apiKey)
    if (!id) {
      reject(new Error('native tester unavailable'))
      return
    }
    const finish = (error?: Error, result?: TestResult) => {
      window.removeEventListener('android-external-api-test', onResult)
      window.clearTimeout(timer)
      if (error) {
        reject(error)
      } else if (result) {
        resolve(result)
      }
    }
    const onResult = (event: Event) => {
      try {
        const detail = JSON.parse((event as CustomEvent<string>).detail) as TestEvent
        if (detail.id !== id) {
          return
        }
        if (!detail.ok) {
          finish(new Error(detail.message || `HTTP ${detail.status ?? 0}`))
          return
        }
        finish(undefined, {
          status: detail.status ?? 200,
          models: parseModels(detail.body ?? ''),
        })
      } catch (error) {
        finish(error instanceof Error ? error : new Error(String(error)))
      }
    }
    const timer = window.setTimeout(() => finish(new Error('timeout')), 25_000)
    window.addEventListener('android-external-api-test', onResult)
  })

export const ExternalApiSettings = () => {
  const locale = useSettings((state) => state.locale)
  const stored = useSettings((state) => state.chatConfig)
  const tr = (chinese: string, english: string) => (locale === 'zh-CN' ? chinese : english)
  const [name, setName] = useState(stored.name || LONG_CAT_TEMPLATE.name)
  const [model, setModel] = useState(stored.model || LONG_CAT_TEMPLATE.model)
  const [endpoint, setEndpoint] = useState(stored.endpoint || LONG_CAT_TEMPLATE.endpoint)
  const [format, setFormat] = useState<ChatApiFormat>(stored.format || LONG_CAT_TEMPLATE.format)
  const [apiKey, setApiKey] = useState(stored.apiKey || '')
  const [supportsThinking, setSupportsThinking] = useState(
    stored.supportsThinking || LONG_CAT_TEMPLATE.supportsThinking
  )
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null)

  const current = () =>
    normalizeExternalApiConfig({
      name,
      model,
      endpoint,
      format,
      apiKey,
      supportsThinking,
    })

  const save = (showMessage = true) => {
    const config = current()
    if (!config) {
      setStatus({
        error: true,
        text: tr('请填写名称、模型和合法的接口地址。', 'Enter a name, model and a valid endpoint.'),
      })
      return false
    }
    if (!config.apiKey) {
      setStatus({
        error: true,
        text: tr('请填写 API Key。', 'Enter an API key.'),
      })
      return false
    }
    if (!setChatConfig(config)) {
      setStatus({
        error: true,
        text: tr('保存失败，请稍后重试。', 'Could not save. Try again.'),
      })
      return false
    }
    if (!useSettings.getState().apiKey) {
      // 没有 DeepSeek Key 的用户把外部接口保存后即可直接进入聊天，不必被首次引导卡住。
      setActiveChatBackend('external')
    }
    setStatus({
      error: false,
      text: tr('已保存外部接口配置。', 'External API configuration saved.'),
    })
    if (showMessage) {
      showToast(tr('外部接口已保存', 'External API saved'))
    }
    return true
  }

  const test = async () => {
    const config = current()
    if (!config) {
      setStatus({
        error: true,
        text: tr('请先填写完整的接口信息。', 'Fill in the endpoint details first.'),
      })
      return
    }
    if (!config.apiKey) {
      setStatus({
        error: true,
        text: tr('请先填写 API Key。', 'Enter an API key first.'),
      })
      return
    }
    const modelsUrl = externalModelsEndpoint(config.endpoint)
    if (!modelsUrl) {
      setStatus({ error: true, text: tr('接口地址无效。', 'Invalid endpoint URL.') })
      return
    }
    setBusy(true)
    setStatus({ error: false, text: tr('正在测试连接…', 'Testing connection…') })
    try {
      const result = android?.testExternalApi
        ? await testNative(modelsUrl, config.apiKey)
        : await testDirect(modelsUrl, config.apiKey)
      const count = result.models.length
      setStatus({
        error: false,
        text:
          count > 0
            ? tr(
                `连接成功（HTTP ${result.status}），找到 ${count} 个模型。`,
                `Connected (HTTP ${result.status}); found ${count} model(s).`
              )
            : tr(
                `连接成功（HTTP ${result.status}）。`,
                `Connected (HTTP ${result.status}).`
              ),
      })
    } catch (error) {
      setStatus({
        error: true,
        text: tr(
          `连接失败：${error instanceof Error ? error.message : String(error)}`,
          `Connection failed: ${error instanceof Error ? error.message : String(error)}`
        ),
      })
    } finally {
      setBusy(false)
    }
  }

  const clear = () => {
    setChatConfig(null)
    setActiveChatBackend('deepseek')
    setName(LONG_CAT_TEMPLATE.name)
    setModel(LONG_CAT_TEMPLATE.model)
    setEndpoint(LONG_CAT_TEMPLATE.endpoint)
    setFormat(LONG_CAT_TEMPLATE.format)
    setApiKey('')
    setSupportsThinking(LONG_CAT_TEMPLATE.supportsThinking)
    setStatus({
      error: false,
      text: tr('外部接口配置已删除。', 'External API configuration removed.'),
    })
    showToast(tr('外部接口已删除', 'External API removed'))
  }

  return (
    <div className={styles.panel}>
      <p className={styles.hint}>
        {tr(
          '这里配置的是通用外部对话接口；LongCat 只是预填模板。DeepSeek 仍负责联网、语音、文档和余额。',
          'Configure any compatible external chat API here. LongCat is only a prefilled template. DeepSeek still handles search, speech, documents and balance.'
        )}
      </p>
      <p className={styles.hint} data-warning="">
        {tr(
          'LongCat 公开 API 没有内置联网搜索。开启搜索时，本应用会调用 DeepSeek Search API 获取网页结果，再交给 LongCat 回答；这需要 DeepSeek API Key，查询词会发送给 DeepSeek，并按成功搜索次数计费。',
          'The LongCat public API has no built-in web search. When enabled, this app calls the DeepSeek Search API and gives the results to LongCat. This requires a DeepSeek API key; the query is sent to DeepSeek and billed per successful search.'
        )}
      </p>
      <label className={styles.field}>
        <span>{tr('名称', 'Name')}</span>
        <input value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className={styles.field}>
        <span>{tr('接口地址', 'Endpoint')}</span>
        <input
          value={endpoint}
          inputMode="url"
          spellCheck={false}
          onChange={(event) => setEndpoint(event.target.value)}
        />
      </label>
      <label className={styles.field}>
        <span>{tr('模型名', 'Model')}</span>
        <input
          value={model}
          spellCheck={false}
          onChange={(event) => setModel(event.target.value)}
        />
      </label>
      <label className={styles.field}>
        <span>{tr('协议格式', 'Protocol')}</span>
        <select
          value={format}
          onChange={(event) => setFormat(event.target.value as ChatApiFormat)}
        >
          <option value="chat">OpenAI Chat Completions</option>
          <option value="responses">OpenAI Responses</option>
          <option value="messages">Anthropic Messages</option>
        </select>
      </label>
      <label className={styles.field}>
        <span>API Key</span>
        <input
          type="password"
          autoComplete="off"
          value={apiKey}
          onChange={(event) => setApiKey(event.target.value)}
        />
      </label>
      <label className={styles.checkbox}>
        <input
          type="checkbox"
          checked={supportsThinking}
          onChange={(event) => setSupportsThinking(event.target.checked)}
        />
        <span>{tr('该接口支持 thinking 参数', 'This endpoint supports the thinking parameter')}</span>
      </label>
      <div className={styles.actions}>
        <button type="button" className={styles.button} disabled={busy} onClick={() => void test()}>
          {busy ? tr('测试中…', 'Testing…') : tr('测试连接', 'Test connection')}
        </button>
        <button
          type="button"
          className={`${styles.button} ${styles.primary}`}
          disabled={busy}
          onClick={() => save()}
        >
          {tr('保存', 'Save')}
        </button>
      </div>
      {status ? (
        <p className={styles.status} data-error={status.error ? '' : undefined} role="status">
          {status.text}
        </p>
      ) : null}
      {isExternalApiConfigured(stored) ? (
        <button type="button" className={styles.danger} onClick={clear}>
          {tr('删除外部接口配置', 'Remove external API configuration')}
        </button>
      ) : null}
    </div>
  )
}
