import { create } from 'zustand'
import type { TranslationMessage } from '../../i18n/index.js'
import { ApiError } from '../api/client.js'
import { classifyApiError } from '../api/errors.js'
import { synthesize, TTS_SAMPLE_RATE, type ApiTtsVoice } from '../api/speech.js'
import { formatAndroidCopyText } from '../markdown/copyText.js'
import { useSettings } from '../settings.js'
import { recordTtsUsage } from '../usageLedger.js'
import { android } from '../../app/android.js'
import { showToast } from '../../components/base/toastState.js'

/**
 * 朗读：同一时间只读一条回复。
 * 请求 TTS 的裸 PCM 流，边收边用 AudioContext 按顺序排程播放，首帧到达即出声。
 * 状态：loading（已请求、未出声）→ playing → 结束回到 idle。
 */
export type ReadAloudStatus = 'idle' | 'loading' | 'playing'

/** 设备没有可用的本地合成引擎（不是网络/额度问题，提示要指向设置） */
class LocalTtsUnavailableError extends Error {}
/** 选了 API 音色但没配 DeepSeek Key —— 提示去账户页配置，不是引擎问题 */
class TtsMissingKeyError extends Error {}

type ReadAloudState = {
  /** 正在朗读的回复 id */
  messageId: string | null
  status: ReadAloudStatus
}

export const useReadAloud = create<ReadAloudState>(() => ({ messageId: null, status: 'idle' }))

/** 首帧前多缓冲一点，减少网络抖动造成的断续 */
const START_DELAY = 0.1

let current: { controller: AbortController; context: AudioContext | null } | null = null

/**
 * stopNative 只在「主动停止」或「出错」时为 true。
 * 正常播完时引擎已经空闲，再调 localTtsStop() 属于多余动作；
 * 若原生侧提前判定结束（例如把合成完成当成播放完成），这一下会直接
 * 切断还在播的声音——表现为「只读了几个字」。
 */
const finish = (controller: AbortController, stopNative: boolean) => {
  if (current?.controller !== controller) {
    return
  }
  if (current.context) {
    void current.context.close()
  } else if (stopNative) {
    android?.localTtsStop?.()
  }
  current = null
  useReadAloud.setState({ messageId: null, status: 'idle' })
}

/** 停止当前朗读（发送、停止生成、切换会话等场景调用） */
export const stopReadAloud = () => {
  if (current) {
    const { controller } = current
    controller.abort()
    finish(controller, true)
  }
}

/** 16-bit 小端 PCM 转成 Float32；奇数字节留到下一段 */
const toFloat32 = (bytes: Uint8Array) => {
  const samples = new Float32Array(bytes.length >> 1)
  const view = new DataView(bytes.buffer, bytes.byteOffset, samples.length * 2)
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 0x8000
  }
  return samples
}

export const describeReadAloudError = (error: unknown): TranslationMessage | string => {
  // 正文清洗后为空（例如整条回复只有图片），没什么可念的
  if (error === 'empty') {
    return { key: 'ttsUnavailable' }
  }
  if (error instanceof LocalTtsUnavailableError) {
    return { key: 'ttsLocalUnavailable' }
  }
  if (error instanceof TtsMissingKeyError) {
    return { key: 'ttsNeedsKey' }
  }
  if (error instanceof ApiError && error.kind === 'protocol') {
    return error.message
  }
  // 400 表示这段正文服务端无法合成，与其余失败区分开
  if (error instanceof ApiError && error.status === 400) {
    return { key: 'ttsUnavailable' }
  }
  switch (classifyApiError(error)) {
    case 'unauthorized':
      return { key: 'apiKeyInvalidRetry' }
    case 'insufficientBalance':
      return { key: 'insufficientBalance' }
    case 'rateLimited':
      return { key: 'rateLimited' }
    default:
      return { key: 'ttsFailed' }
  }
}

/**
 * 系统本地合成：免费、离线、不消耗 API 额度。
 * 文案由原生引擎逐段播报，播完派发 android-local-tts=end。
 * 出于「用户主动选了免费」的预期，引擎不可用时直接报错，不静默改用付费 API。
 */
const speakLocally = (messageId: string, text: string, onError: (error: unknown) => void) => {
  const device = android
  const controller = new AbortController()
  current = { controller, context: null }
  useReadAloud.setState({ messageId, status: 'loading' })

  const settle = (failed: boolean, reason?: unknown) => {
    window.removeEventListener('android-local-tts', onChange)
    if (controller.signal.aborted) {
      return
    }
    // 正常播完不停引擎；出错时才停，避免残留播放
    finish(controller, failed)
    if (failed) {
      onError(reason ?? new Error('local tts failed'))
    }
  }
  const onChange = (event: Event) => {
    const status = (event as CustomEvent<string>).detail
    if (status === 'start') {
      if (useReadAloud.getState().status === 'loading') {
        useReadAloud.setState({ status: 'playing' })
      }
      return
    }
    settle(status !== 'end', status)
  }
  window.addEventListener('android-local-tts', onChange)
  controller.signal.addEventListener('abort', () => {
    window.removeEventListener('android-local-tts', onChange)
  })

  let started = false
  try {
    // 语速固定 1.0：本地引擎不支持按音色区分，统一用自然语速
    started = device?.localTtsSpeak?.(text, 1) === true
  } catch (error) {
    started = false
  }
  if (!started) {
    settle(true, new LocalTtsUnavailableError('local tts unavailable'))
  }
}

/**
 * 开始朗读一条回复的正文；同一条正在朗读时调用等于停止。
 * 必须在点击事件中同步调用：AudioContext 需要用户手势才能出声。
 */
export const toggleReadAloud = (
  messageId: string,
  text: string,
  onError: (error: unknown) => void
) => {
  const reading = useReadAloud.getState().messageId
  stopReadAloud()
  if (reading === messageId) {
    return
  }
  // 音色在开始朗读时读取，设置中切换后下一次朗读生效
  const { apiKey, ttsVoice } = useSettings.getState()

  if (ttsVoice === 'local') {
    // 官方 API 由服务端过滤 markdown；本地引擎会照字面念出 ** 和 #，必须先转纯文本
    const spoken = formatAndroidCopyText(text).trim()
    if (!spoken) {
      onError('empty')
      return
    }
    speakLocally(messageId, spoken, onError)
    return
  }

  // 选了 API 音色却没有 Key：直接提示，不发注定失败的请求
  if (!apiKey) {
    onError(new TtsMissingKeyError('no deepseek api key'))
    return
  }

  const controller = new AbortController()
  const context = new AudioContext({ sampleRate: TTS_SAMPLE_RATE })
  current = { controller, context }
  useReadAloud.setState({ messageId, status: 'loading' })

  void (async () => {
    let nextTime = 0
    let lastSource: AudioBufferSourceNode | null = null
    let rest = new Uint8Array(0)
    try {
      const stream = await synthesize(
        apiKey ?? '',
        text,
        ttsVoice as ApiTtsVoice,
        controller.signal
      )
      // 官方 TTS 按字符数计费，响应不带用量，按提交的正文长度记账。
      // 服务端会先过滤代码块与公式，实际计费字符可能更少，这里按上限估。
      recordTtsUsage(Array.from(text).length)
      const reader = stream.getReader()
      controller.signal.addEventListener('abort', () => void reader.cancel().catch(() => {}))
      for (;;) {
        const { done, value } = await reader.read()
        if (done) {
          break
        }
        const bytes = new Uint8Array(rest.length + value.length)
        bytes.set(rest)
        bytes.set(value, rest.length)
        const samples = toFloat32(bytes)
        rest = bytes.slice(samples.length * 2)
        if (samples.length === 0) {
          continue
        }
        const buffer = context.createBuffer(1, samples.length, TTS_SAMPLE_RATE)
        buffer.copyToChannel(samples, 0)
        const source = context.createBufferSource()
        source.buffer = buffer
        source.connect(context.destination)
        // 网络慢于播放时从当前时间续上，不补播过去的时间
        nextTime = Math.max(nextTime, context.currentTime + (lastSource ? 0 : START_DELAY))
        source.start(nextTime)
        nextTime += buffer.duration
        lastSource = source
        if (useReadAloud.getState().status === 'loading') {
          useReadAloud.setState({ status: 'playing' })
          if (android?.getMusicVolume?.() === 0) {
            showToast({ key: 'readAloudLowVolume' }, 1900)
          }
        }
      }
      if (lastSource) {
        lastSource.onended = () => finish(controller, false)
      } else {
        finish(controller, false)
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        finish(controller, false)
        onError(error)
      }
    }
  })()
}
