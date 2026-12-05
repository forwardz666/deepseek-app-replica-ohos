import { useTranslate } from '../../i18n/index.js'
import clsx from 'clsx'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { android } from '../../app/android.js'
import {
  IconCopyOutline16,
  IconPlayMediaOutline16,
  IconRefreshOutline16,
  IconSelectTextOutline16,
  IconWarningOutline16,
} from '../base/icons.js'
import { describeReply } from '../../services/chat/describe.js'
import { canContinueReply } from '../../services/chat/reply.js'
import { continueReply, regenerateReply } from '../../services/chat/store.js'
import {
  describeReadAloudError,
  stopReadAloud,
  toggleReadAloud,
} from '../../services/speech/readAloud.js'
import { useSettings } from '../../services/settings.js'
import { showToast } from '../base/toastState.js'
import type { AssistantMessage as AssistantMessageType } from '../../services/chat/types.js'
import { openSettings } from '../settings/settingsDialogState.js'
import { copyText as copyToClipboard } from '../../utils/clipboard.js'
import { IconButton } from '../base/IconButton.js'
import { Button } from '../base/Button.js'
import { Menu } from '../base/Menu.js'
import { Markdown } from '../markdown/Markdown.js'
import { formatAndroidCopyText } from '../../services/markdown/copyText.js'
import { SiteThumbnails } from '../search/SiteLogo.js'
import { toggleSearchPanel, useSearchPanel } from '../search/searchPanelState.js'
import { AndroidTextSelection } from './AndroidTextSelection.js'
import { ReadAloudButton } from './ReadAloudButton.js'
import { CopyButton } from './CopyButton.js'
import { ReplyArea } from './ReplyArea.js'
import { useReplyView } from './useReplyView.js'
import type { Source } from '../../services/chat/view.js'
import {
  BranchSwitcher,
  type MessageVersions,
  type SelectMessageVersion,
} from './BranchSwitcher.js'
import styles from './AssistantMessage.module.css'
import { isDeepSeekProvider } from '../../services/api/chatConfig.js'

const TOP_UP_URL = 'https://platform.deepseek.com/top_up'

export const AssistantMessage = memo(function AssistantMessage({
  sessionId,
  message,
  isLast,
  streaming,
  busy,
  versions,
  onSelectVersion,
}: {
  sessionId: string
  message: AssistantMessageType
  isLast: boolean
  streaming: boolean
  busy: boolean
  versions: MessageVersions
  onSelectVersion: SelectMessageVersion
}) {
  const t = useTranslate()
  const customEndpoint = message.providerKind
    ? message.providerKind === 'external'
    : !isDeepSeekProvider(message.providerId)
  const canReadAloud = useSettings(
    (state) => Boolean(state.apiKey) || state.ttsVoice === 'local'
  )
  const view = useReplyView(message, streaming)
  const panelEntry = useSearchPanel((state) => state.entry)
  const notice = streaming ? null : describeReply(message)
  // 安全拒绝：已下发的思考与正文按协议丢弃，只显示模板答复。
  const refused = message.stopReason === 'refusal'
  const answer = refused ? null : view.answer
  const responseText = [answer?.text, notice?.presentation === 'response' ? notice.text : null]
    .filter(Boolean)
    .join('\n\n')
  const copyText = useMemo(() => {
    if (!android) {
      return responseText || notice?.text
    }
    if (responseText) {
      return formatAndroidCopyText(responseText) || responseText
    }
    return notice?.text
  }, [notice?.text, responseText])
  const [selecting, setSelecting] = useState(false)
  const [selectionPoint, setSelectionPoint] = useState<{ x: number; y: number } | undefined>()
  const [menuOffset, setMenuOffset] = useState<{ x: number; y: number } | undefined>()
  const lastTouchRef = useRef<{ x: number; y: number } | undefined>(undefined)
  const selectableRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const menuTriggerRef = useRef<HTMLButtonElement>(null)
  const wasStreaming = useRef(streaming)

  const stopSelecting = useCallback(() => {
    setSelecting(false)
  }, [])

  const startSelecting = () => {
    setSelecting(true)
  }

  const copyAssistantText = () => {
    if (!copyText) {
      return
    }
    void copyToClipboard(copyText).then((copied) =>
      showToast({ key: copied ? 'copied' : 'copyFailed' }, copied ? 1990 : undefined)
    )
  }
  useEffect(() => {
    if (
      android &&
      wasStreaming.current &&
      !streaming &&
      !customEndpoint &&
      isLast &&
      responseText &&
      message.stopReason === 'end_turn' &&
      useSettings.getState().autoRead
    ) {
      toggleReadAloud(message.id, responseText, (error) => showToast(describeReadAloudError(error)))
    }
    wasStreaming.current = streaming
  }, [customEndpoint, isLast, message.id, message.stopReason, responseText, streaming])
  const waiting =
    streaming && view.steps.length === 0 && !view.answer && (android || !message.thinking)
  const searching = streaming && message.externalSearch?.status === 'searching'
  const pdfStatus = streaming ? message.pdfDocument?.status : undefined
  const pdfProcessing =
    pdfStatus === 'validating' || pdfStatus === 'parsing' || pdfStatus === 'extracting'
  const pdfStatusText =
    pdfStatus === 'validating'
      ? t('pdfValidating')
      : pdfStatus === 'parsing'
        ? t('pdfParsing')
        : pdfStatus === 'extracting'
          ? t('pdfExtracting')
          : ''
  const summaryEntry = `${message.id}-summary`
  const externalSummaryEntry = `${message.id}-external-summary`
  const externalSources = useMemo<Source[]>(() => {
    const results = message.externalSearch?.results ?? []
    return results.map((result, index) => {
      let siteName = result.siteName ?? ''
      if (!siteName) {
        try {
          siteName = new URL(result.url).hostname.replace(/^www\./, '')
        } catch {
          siteName = ''
        }
      }
      return {
        url: result.url,
        title: result.title,
        siteName,
        publishedAt: result.publishedAt,
        snippet: result.summary || result.snippet || null,
        siteIcon: result.siteIcon,
        index: index + 1,
      }
    })
  }, [message.externalSearch?.results])
  return (
    <div className={styles.message}>
      {refused ? null : (
        <ReplyArea
          message={message}
          view={view}
          streaming={streaming}
          hasResponse={!!responseText}
        />
      )}
      <div
        ref={selectableRef}
        className={styles.selectable}
        onPointerDown={(event) => {
          if (android) {
            lastTouchRef.current = { x: event.clientX, y: event.clientY }
          }
        }}
        onContextMenu={(event) => {
          if (!android || !responseText) {
            return
          }
          event.preventDefault()
          event.stopPropagation()
          stopSelecting()
          const point =
            event.clientX || event.clientY
              ? { x: event.clientX, y: event.clientY }
              : lastTouchRef.current
          setSelectionPoint(point)
          const rect = selectableRef.current?.getBoundingClientRect()
          if (point && rect) {
            setMenuOffset({
              x: Math.max(0, Math.min(rect.width, point.x - rect.left)),
              y: Math.max(0, Math.min(rect.height, point.y - rect.top)),
            })
          }
          requestAnimationFrame(() => menuTriggerRef.current?.click())
        }}
        onClickCapture={(event) => {
          if (selecting && contentRef.current?.contains(event.target as Node)) {
            event.preventDefault()
            event.stopPropagation()
            stopSelecting()
          }
        }}
      >
        {android && responseText ? (
          <span
            className={styles.menuAnchor}
            style={menuOffset ? { left: menuOffset.x, top: menuOffset.y } : undefined}
          >
            <Menu
              variant="assistantMessage"
              options={[
                {
                  key: 'copy',
                  label: t('copy'),
                  icon: <IconCopyOutline16 />,
                  onSelect: copyAssistantText,
                },
                {
                  key: 'selectText',
                  label: t('androidSelectText'),
                  icon: <IconSelectTextOutline16 />,
                  onSelect: startSelecting,
                },
                {
                  key: 'regenerate',
                  label: t('regenerate'),
                  icon: <IconRefreshOutline16 />,
                  onSelect: () => {
                    stopReadAloud()
                    regenerateReply(sessionId, message.id)
                  },
                },
                ...(!customEndpoint || canReadAloud
                  ? [
                      {
                        key: 'read',
                        label: t('ttsPlay'),
                        icon: <IconPlayMediaOutline16 />,
                        onSelect: () =>
                          toggleReadAloud(message.id, responseText, (error) =>
                            showToast(describeReadAloudError(error))
                          ),
                      },
                    ]
                  : []),
              ]}
            >
              {({ toggle }) => (
                <button
                  ref={menuTriggerRef}
                  className={styles.menuTrigger}
                  type="button"
                  aria-hidden="true"
                  tabIndex={-1}
                  onClick={(event) => {
                    event.stopPropagation()
                    toggle()
                  }}
                />
              )}
            </Menu>
          </span>
        ) : null}
        <div ref={contentRef} className={styles.selectableContent}>
          {answer ? (
            <Markdown
              className="ds-assistant-message-main-content"
              content={answer.markdown}
              loading={streaming}
              cacheKey={message.id}
              disableLink={false}
              sources={view.sources}
            />
          ) : null}
          {notice?.presentation === 'response' ? (
            <Markdown
              className="ds-assistant-message-main-content"
              content={notice.text}
              loading={false}
              cacheKey={`${message.id}-template`}
              disableLink={false}
            />
          ) : notice ? (
            <div className={styles.notice}>
              <IconWarningOutline16 />
              <span>
                {notice.text}
                {notice.action === 'apiKey' ? (
                  <>
                    {' '}
                    <button
                      type="button"
                      className={styles.noticeAction}
                      onClick={() => openSettings(customEndpoint ? 'externalApi' : 'data')}
                    >
                      {t('changeApiKey')}
                    </button>
                  </>
                ) : null}
                {notice.action === 'topUp' && !customEndpoint ? (
                  <>
                    {' '}
                    <a
                      className={styles.noticeAction}
                      href={TOP_UP_URL}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t('topUp')}
                    </a>
                  </>
                ) : null}
              </span>
            </div>
          ) : null}
        </div>
        {android ? (
          <AndroidTextSelection
            active={selecting}
            containerRef={selectableRef}
            contentRef={contentRef}
            initialMode="block"
            initialPoint={selectionPoint}
            fullCopyText={copyText}
            onExit={stopSelecting}
          />
        ) : null}
      </div>
      {pdfProcessing ? (
        <div className={styles.waiting} role="status">
          <span className={styles.searchingText}>
            {pdfStatusText}
            {message.pdfDocument?.fileName ? ` · ${message.pdfDocument.fileName}` : ''}
          </span>
          {[0, 1, 2].map((index) => (
            <span key={index} className={styles.waitingDot} />
          ))}
        </div>
      ) : searching ? (
        <div className={styles.waiting} role="status">
          <span className={styles.searchingText}>{t('messageSearching')}</span>
          {[0, 1, 2].map((index) => (
            <span key={index} className={styles.waitingDot} />
          ))}
        </div>
      ) : waiting ? (
        <div className={styles.waiting}>
          {[0, 1, 2].map((index) => (
            <span key={index} className={styles.waitingDot} />
          ))}
        </div>
      ) : null}
      {!streaming && !refused && view.searchResults.length > 0 ? (
        <div
          className={clsx(styles.summary, panelEntry === summaryEntry && styles.summaryActive)}
          role="button"
          tabIndex={0}
          aria-expanded={panelEntry === summaryEntry}
          onClick={() => toggleSearchPanel(summaryEntry, view.searchResults)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              toggleSearchPanel(summaryEntry, view.searchResults)
            }
          }}
        >
          <SiteThumbnails sources={view.searchResults} />
          <span>
            {t(
              view.searchResults.length === 1 ? 'messageSearchSummary' : 'messageSearchSummaries',
              { count: view.searchResults.length }
            )}
          </span>
        </div>
      ) : null}
      {!streaming && !refused && externalSources.length > 0 ? (
        <div
          className={clsx(
            styles.summary,
            panelEntry === externalSummaryEntry && styles.summaryActive
          )}
          role="button"
          tabIndex={0}
          aria-expanded={panelEntry === externalSummaryEntry}
          onClick={() => toggleSearchPanel(externalSummaryEntry, externalSources)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              toggleSearchPanel(externalSummaryEntry, externalSources)
            }
          }}
        >
          <SiteThumbnails sources={externalSources} />
          <span>
            {t(
              externalSources.length === 1 ? 'messageSearchResult' : 'messageSearchResults',
              { count: externalSources.length }
            )}
          </span>
        </div>
      ) : null}
      {!streaming && !refused && message.pdfDocument?.status === 'ready' ? (
        <div className={styles.pdfBadge} title={message.pdfDocument.fileName}>
          <span>{t('pdfReady')}</span>
          <span className={styles.pdfBadgeName}>{message.pdfDocument.fileName}</span>
          {message.pdfDocument.pageCount ? (
            <span>{t('pdfPageCount', { count: message.pdfDocument.pageCount })}</span>
          ) : null}
        </div>
      ) : null}
      {streaming ? null : (
        <div className={styles.bottom}>
          {!isDeepSeekProvider(message.providerId) && (message.providerName || message.modelName || message.model) ? (
            <span className={styles.modelTag}>
              {message.providerName && message.modelName
                ? `${message.providerName} ${message.modelName}`
                : message.model}
            </span>
          ) : null}
          <BranchSwitcher versions={versions} disabled={busy} onSelect={onSelectVersion} />
          <div className={clsx(styles.actions, isLast && styles.alwaysShow)}>
            {copyText ? (
              <CopyButton
                text={copyText}
                buttonProps={
                  android
                    ? {
                        tabIndex: -1,
                        onMouseDown: (event) => event.preventDefault(),
                      }
                    : undefined
                }
              />
            ) : null}
            {responseText && !refused && (!customEndpoint || canReadAloud) ? (
              <ReadAloudButton messageId={message.id} text={responseText} />
            ) : null}
            <IconButton
              className={styles.regenerate}
              icon={<IconRefreshOutline16 />}
              tooltip={t('regenerate')}
              tooltipPlacement="bottom"
              disabled={busy || refused}
              onClick={() => {
                stopReadAloud()
                regenerateReply(sessionId, message.id)
              }}
            />
          </div>
          {isLast && !customEndpoint && canContinueReply(message) ? (
            <Button
              variant="outlined"
              size="s"
              className={styles.continueButton}
              disabled={busy}
              onClick={() => {
                stopReadAloud()
                continueReply(sessionId, message.id)
              }}
            >
              {t('continueGenerating')}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  )
})
