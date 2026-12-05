import { useEffect, useLayoutEffect, useRef } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { IconCloseOutline16 } from '../base/icons.js'
import { useFilePreview } from './filePreviewState.js'
import styles from './PdfViewer.module.css'

/** 应用内 PDF 查看器：不打开新页面，关闭后仍停留在原聊天界面。 */
export const PdfViewer = () => {
  const t = useTranslate()
  const file = useFilePreview((state) => state.file)
  const close = useFilePreview((state) => state.close)
  const dialog = useRef<HTMLDialogElement>(null)

  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) {
      return
    }
    if (!element.open) {
      element.showModal()
    }
    return () => {
      if (element.open) {
        element.close()
      }
    }
  }, [file])

  useEffect(() => {
    if (!file) {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [close, file])

  if (!file) {
    return null
  }

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      role="dialog"
      aria-modal="true"
      aria-label={`${file.name} PDF`}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <div className={styles.shell}>
        <header className={styles.header}>
          <button type="button" className={styles.close} aria-label={t('close')} onClick={close}>
            <IconCloseOutline16 />
          </button>
          <span className={styles.title}>{file.name}</span>
        </header>
        <div className={styles.body}>
          <iframe src={file.url} title={file.name} />
        </div>
      </div>
    </dialog>
  )
}
