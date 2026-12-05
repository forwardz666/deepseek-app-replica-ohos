import { create } from 'zustand'

export type FilePreview = { url: string; name: string }

type FilePreviewState = {
  file: FilePreview | null
  open: (file: FilePreview) => void
  close: () => void
}

export const useFilePreview = create<FilePreviewState>((set) => ({
  file: null,
  open: (file) => set({ file }),
  close: () => set({ file: null }),
}))

export const openFilePreview = (file: FilePreview) => useFilePreview.getState().open(file)
