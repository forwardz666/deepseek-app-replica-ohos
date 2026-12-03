import { useEffect, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { hasHolidayData, isPeakTime } from '../../services/pricing.js'
import { useSettings } from '../../services/settings.js'
import styles from './PeakHint.module.css'

/** 每分钟检查一次：跨入/跨出高峰时段时自动切换提示 */
const TICK = 60_000

/**
 * 输入框下方的峰谷时段提示。
 *
 * 官方规则（北京时间）：周一至周五 9:00-12:00、14:00-18:00 为高峰时段，
 * 其余时段含周末与法定节假日全天空闲；空闲价是高峰价的一半。
 * 只在官方端点下显示——自定义网关的计费与官方峰谷无关，提示会误导。
 */
export const PeakHint = ({ providerId }: { providerId?: 'deepseek' | 'external' } = {}) => {
  const t = useTranslate()
  const activeBackend = useSettings((state) => state.activeChatBackend)
  const customEndpoint = (providerId ?? activeBackend) === 'external'
  const [peak, setPeak] = useState(() => isPeakTime(new Date()))
  const [stale, setStale] = useState(() => !hasHolidayData(new Date()))

  useEffect(() => {
    const update = () => {
      const now = new Date()
      setPeak(isPeakTime(now))
      setStale(!hasHolidayData(now))
    }
    update()
    const timer = setInterval(update, TICK)
    return () => clearInterval(timer)
  }, [])

  if (customEndpoint) {
    return null
  }

  // 节假日数据没覆盖今年时会误判（元旦、春节等会被当成工作日高峰），必须说明
  const text = stale
    ? t('peakHintStale')
    : peak
      ? t('peakHintPeak')
      : t('peakHintOffPeak')

  return (
    <div className={styles.hint} data-peak={peak && !stale ? '' : undefined}>
      <span className={styles.dot} aria-hidden="true" />
      <span className={styles.text}>{text}</span>
    </div>
  )
}