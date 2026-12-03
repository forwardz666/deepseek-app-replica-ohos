import { useCallback, useEffect, useRef, useState } from 'react'
import type { TranslationMessage } from '../../i18n/index.js'
import { transcribe } from '../../services/api/speech.js'
import { startRecording, type Recording } from '../../services/speech/recorder.js'
import { useSettings } from '../../services/settings.js'
import { recordAsrUsage } from '../../services/usageLedger.js'
import { android } from '../../app/android.js'
import { showToast } from '../base/toastState.js'

export type VoiceInputStatus = 'idle' | 'recording' | 'transcribing'

/**
 * 录音依赖 getUserMedia，只在安全上下文可用（HTTPS、localhost、file://）。
 * 普通 HTTP 页面上直接禁用入口，避免点击后必然失败。
 */
const AVAILABLE = typeof window === 'undefined' || window.isSecureContext

const describeRecordingError = (error: unknown): TranslationMessage => {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return { key: android ? 'androidMicPermissionDenied' : 'voiceInputPermissionDenied' }
    }
    if (error.name === 'NotFoundError') {
      return { key: 'voiceInputNoDevice' }
    }
  }
  return { key: 'voiceInputFailed' }
}

/**
 * 设备是否真的能做端侧识别：桥方法存在只说明原生注册了，还要问一句有没有引擎。
 * 旧版原生没有 localAsrStart，此时返回 false，让上层提示改用官方 API。
 */
const localAsrUsable = (): boolean =>
  android?.localAsrStart !== undefined && android?.localAsrAvailable?.() !== false

/**
 * WAV 时长（秒）：从 44 字节头之后的数据长度按 16kHz / 单声道 / 16bit 反推。
 * 只用于估算 ASR 费用，解析失败时按 0 处理（不计费）。
 */
const wavSeconds = (audio: Blob): number => {
  // 16kHz × 16bit × 单声道 = 32000 字节/秒
  return Math.max(0, (audio.size - 44) / 32000)
}

/**
 * 语音输入（oneshot）：点击开始录音，再次点击结束并转写，结果交给 onText 填入输入框。
 * 转写中再次点击取消。录满 120 秒自动结束。
 *
 * 两条链路：
 *   - 官方 API：Web 侧 getUserMedia 录 WAV，上传 /v1/tools/asr
 *   - 本地免费：引擎在原生侧自己采集麦克风做实时识别，Web 只发起/停止并接收文本
 */
export const useVoiceInput = (onText: (text: string) => void) => {
  const [status, setStatus] = useState<VoiceInputStatus>('idle')
  /** 本次录音已录秒数，只在录音中递增 */
  const [seconds, setSeconds] = useState(0)
  const recordingRef = useRef<Recording | null>(null)
  const controllerRef = useRef<AbortController | null>(null)
  const operationRef = useRef(0)
  /** 当前是端侧识别会话：录音由原生驱动，没有 Recording 对象 */
  const localRef = useRef(false)
  const onTextRef = useRef(onText)
  onTextRef.current = onText

  const cancelOperation = useCallback(() => {
    operationRef.current++
    recordingRef.current?.cancel()
    recordingRef.current = null
    controllerRef.current?.abort()
    controllerRef.current = null
  }, [])

  const cancel = useCallback(() => {
    if (localRef.current) {
      localRef.current = false
      operationRef.current++
      android?.localAsrCancel?.()
      setStatus('idle')
      return
    }
    cancelOperation()
    setStatus('idle')
  }, [cancelOperation])

  const finish = useCallback(async () => {
    if (localRef.current) {
      // 交给原生 finish，最终文本经 android-local-asr 的 end: 事件回来
      setStatus('transcribing')
      android?.localAsrStop?.()
      return
    }
    const recording = recordingRef.current
    if (!recording) {
      // 仍在等待麦克风授权时也允许取消；迟到的录音对象会立即释放。
      cancel()
      return
    }
    const operation = operationRef.current
    recordingRef.current = null
    let controller: AbortController | null = null
    try {
      let audio: Blob | null
      try {
        audio = await recording.stop()
      } finally {
        recording.cancel()
      }
      if (operationRef.current !== operation || !audio) {
        return
      }
      controller = new AbortController()
      controllerRef.current = controller
      setStatus('transcribing')
      const text = await transcribe(useSettings.getState().apiKey ?? '', audio, controller.signal)
      if (controller.signal.aborted || operationRef.current !== operation) {
        return
      }
      // 官方 ASR 按音频时长计费，响应不带用量，只能按 WAV 长度反推
      recordAsrUsage(wavSeconds(audio))
      if (text.trim()) {
        onTextRef.current(text.trim())
      } else {
        showToast({ key: android ? 'androidVoiceInputEmpty' : 'voiceInputEmpty' })
      }
    } catch {
      if (operationRef.current === operation && !controller?.signal.aborted) {
        showToast({ key: 'voiceInputFailed' })
      }
    } finally {
      if (operationRef.current === operation) {
        controllerRef.current = null
        setStatus('idle')
      }
    }
  }, [cancel])

  const start = useCallback(async () => {
    if (!AVAILABLE) {
      return
    }
    if (status !== 'idle') {
      return
    }
    if (android && useSettings.getState().asrMode === 'local') {
      if (!localAsrUsable()) {
        showToast({ key: 'asrLocalUnavailable' })
        return
      }
      if (android.localAsrStart?.() !== true) {
        showToast({ key: 'asrLocalUnavailable' })
        return
      }
      operationRef.current++
      localRef.current = true
      setStatus('recording')
      return
    }
    // 选了官方 API 识别却没有 Key：录完才报错等于白录，这里提前拦住
    if (!useSettings.getState().apiKey) {
      showToast({ key: 'asrNeedsKey' })
      return
    }
    const operation = ++operationRef.current
    setStatus('recording')
    try {
      const recording = await startRecording(() => {
        if (operationRef.current === operation) {
          showToast({ key: 'voiceInputLimitReached' })
          void finish()
        }
      })
      if (operationRef.current !== operation) {
        recording.cancel()
        return
      }
      recordingRef.current = recording
    } catch (error) {
      if (operationRef.current === operation) {
        setStatus('idle')
        showToast(describeRecordingError(error))
      }
    }
  }, [status, finish])

  const toggle = async () => {
    if (status === 'recording') {
      await finish()
    } else if (status === 'transcribing') {
      cancel()
    } else {
      await start()
    }
  }

  useEffect(() => {
    if (!android) {
      return
    }
    const onLocalAsr = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail ?? ''
      if (detail.startsWith('state:')) {
        return
      }
      if (!localRef.current) {
        // 不是本端发起（或已取消）的会话，迟到的事件直接丢弃
        return
      }
      if (detail.startsWith('error:')) {
        localRef.current = false
        setStatus('idle')
        const reason = detail.slice(6)
        showToast({
          key: reason === 'denied' ? 'androidMicPermissionDenied' : 'asrLocalUnavailable',
        })
        return
      }
      if (detail.startsWith('end:')) {
        localRef.current = false
        setStatus('idle')
        const text = detail.slice(4).trim()
        if (text) {
          onTextRef.current(text)
        } else {
          showToast({ key: android ? 'androidVoiceInputEmpty' : 'voiceInputEmpty' })
        }
      }
    }
    window.addEventListener('android-local-asr', onLocalAsr)
    return () => window.removeEventListener('android-local-asr', onLocalAsr)
  }, [])

  useEffect(() => {
    if (status !== 'recording') {
      return
    }
    const startedAt = Date.now()
    setSeconds(0)
    // 半秒刷新一次，让显示的秒数与实际录音时长保持一致
    const timer = setInterval(() => {
      setSeconds(Math.floor((Date.now() - startedAt) / 1000))
    }, 500)
    return () => clearInterval(timer)
  }, [status])

  useEffect(() => cancelOperation, [cancelOperation])
  useEffect(() => {
    if (!android) {
      return
    }
    window.addEventListener('android-recording-interrupted', cancel)
    return () => window.removeEventListener('android-recording-interrupted', cancel)
  }, [cancel])

  /** 当前录音的频谱分析节点，未录音时为 null */
  const getAnalyser = useCallback(() => recordingRef.current?.analyser ?? null, [])
  const getLevel = useCallback(() => recordingRef.current?.level?.() ?? 0, [])

  return {
    status,
    seconds,
    getAnalyser,
    getLevel,
    start,
    finish,
    toggle,
    cancel,
    available: AVAILABLE,
  }
}
