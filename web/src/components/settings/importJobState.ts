import { create } from 'zustand'
import type { LinkedMessage } from '../../i18n/index.js'
import type { ArchiveProgress } from '../../services/chat/history/importArchive.js'

type ImportJobState = {
  running: boolean
  status: LinkedMessage | null
  progress: ArchiveProgress
  start: () => void
  update: (status: LinkedMessage, progress?: ArchiveProgress) => void
  finish: (status: LinkedMessage) => void
}

/**
 * 导入任务独立于设置面板生命周期：关闭设置再打开时，
 * 进度和结果仍然可见；任务本身不会因为面板卸载而中断。
 */
export const useImportJob = create<ImportJobState>((set) => ({
  running: false,
  status: null,
  progress: null,
  start: () =>
    set({
      running: true,
      status: { key: 'historyImporting' },
      progress: null,
    }),
  update: (status, progress) => set({ running: true, status, progress: progress ?? null }),
  finish: (status) => set({ running: false, status, progress: null }),
}))
