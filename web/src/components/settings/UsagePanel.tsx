import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { formatMoney } from '../../services/api/balance.js'
import {
  clearUsage,
  localDay,
  readHourBuckets,
  readLedger,
  sumDays,
  type DayUsage,
} from '../../services/usageLedger.js'
import styles from './UsagePanel.module.css'

type Range = 'today' | 'week' | 'month'

const RANGES: { id: Range; days: number }[] = [
  { id: 'today', days: 1 },
  { id: 'week', days: 7 },
  { id: 'month', days: 30 },
]

/** 取最近 n 天的账本（含今天） */
const tail = (ledger: DayUsage[], days: number): DayUsage[] => {
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - days + 1)
  const limit = localDay(cutoff)
  return ledger.filter((day) => day.day >= limit)
}

/** 分时柱状图：把 24 小时费用归一化到最大高度 */
const HourChart = ({ hours }: { hours: { hour: number; cost: number }[] }) => {
  const max = Math.max(...hours.map((item) => item.cost), 0)
  const t = useTranslate()
  if (max <= 0) {
    return <p className={styles.note}>{t('settingsUsageEmpty')}</p>
  }
  return (
    <div className={styles.chart}>
      {hours.map((item) => (
        <div key={item.hour} className={styles.barSlot} title={formatMoney(item.cost)}>
          <div
            className={styles.bar}
            style={{ height: `${Math.max(item.cost > 0 ? 4 : 0, (item.cost / max) * 100)}%` }}
          />
        </div>
      ))}
      <div className={styles.chartAxis}>
        <span>0</span>
        <span>6</span>
        <span>12</span>
        <span>18</span>
        <span>24</span>
      </div>
    </div>
  )
}

/** 用量与费用面板：嵌在设置页，不放独立路由 */
export const UsagePanel = () => {
  const t = useTranslate()
  const [range, setRange] = useState<Range>('today')
  const [ledger, setLedger] = useState<DayUsage[]>(() => readLedger())
  const [confirming, setConfirming] = useState(false)

  const reload = useCallback(() => setLedger(readLedger()), [])
  useEffect(reload, [reload])

  const days = RANGES.find((item) => item.id === range)?.days ?? 1
  const selected = useMemo(() => tail(ledger, days), [ledger, days])
  const total = useMemo(() => sumDays(selected), [selected])
  const hours = useMemo(() => readHourBuckets(), [ledger])

  return (
    <div className={styles.panel}>
      <div className={styles.tabs} role="tablist">
        {RANGES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={range === item.id}
            className={styles.tab}
            data-active={range === item.id ? '' : undefined}
            onClick={() => setRange(item.id)}
          >
            {t(
              item.id === 'today'
                ? 'settingsUsageToday'
                : item.id === 'week'
                  ? 'settingsUsage7Days'
                  : 'settingsUsage30Days'
            )}
          </button>
        ))}
      </div>

      <div className={styles.cards}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>{t('settingsUsageChat')}</span>
          <span className={styles.metricValue} data-kind="chat">
            {formatMoney(total.chat)}
          </span>
          <span className={styles.metricSub}>
            {total.requests} {t('settingsUsageRequests')}
          </span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>{t('settingsUsageSpeech')}</span>
          <span className={styles.metricValue} data-kind="speech">
            {formatMoney(total.speech)}
          </span>
          <span className={styles.metricSub}>
            {Math.round(total.asrSeconds)}s · {total.ttsCharacters}
          </span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>{t('settingsUsageTotal')}</span>
          <span className={styles.metricValue}>{formatMoney(total.total)}</span>
          <span className={styles.metricSub} />
        </div>
      </div>

      <div className={styles.breakdown}>
        <div className={styles.breakdownRow}>
          <span>{t('settingsUsageInput')}</span>
          <span>{total.input.toLocaleString()}</span>
        </div>
        <div className={styles.breakdownRow}>
          <span>{t('settingsUsageCacheHit')}</span>
          <span>{total.cacheHit.toLocaleString()}</span>
        </div>
        <div className={styles.breakdownRow}>
          <span>{t('settingsUsageOutput')}</span>
          <span>{total.output.toLocaleString()}</span>
        </div>
      </div>

      <h3 className={styles.sectionTitle}>{t('settingsUsageHourly')}</h3>
      <HourChart hours={hours} />

      <p className={styles.note}>{t('settingsUsageNote')}</p>

      <button
        type="button"
        className={styles.clearButton}
        onClick={() => {
          if (!confirming) {
            setConfirming(true)
            return
          }
          clearUsage()
          setConfirming(false)
          reload()
        }}
        onBlur={() => setConfirming(false)}
      >
        {confirming ? t('settingsUsageClearConfirm') : t('settingsUsageClear')}
      </button>
    </div>
  )
}