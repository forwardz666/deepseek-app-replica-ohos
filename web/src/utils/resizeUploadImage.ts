import { throwIfAborted } from './abort.js'

// 上传图片的长边上限，单位为像素。
export const MAX_UPLOAD_IMAGE_EDGE = 4096

const readUploadImage = async (blob: Blob) => {
  const image = new Image()
  const url = URL.createObjectURL(blob)
  try {
    // 通过临时 URL 解码本地文件，从 naturalWidth 和 naturalHeight 读取图片本身的尺寸。
    image.src = url
    await image.decode()
    return { image, longestEdge: Math.max(image.naturalWidth, image.naturalHeight) }
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** 复用旧 file_id 前，用本地原件检查当时上传的图片是否超限。 */
export const isUploadImageOversized = async (blob: Blob): Promise<boolean> =>
  (await readUploadImage(blob)).longestEdge > MAX_UPLOAD_IMAGE_EDGE

/** 图片在尺寸上限内时返回原文件，超限时生成按比例缩小的上传副本。 */
export const resizeUploadImage = async (file: File, signal?: AbortSignal): Promise<File> => {
  throwIfAborted(signal)
  const { image, longestEdge } = await readUploadImage(file)
  throwIfAborted(signal)
  if (longestEdge <= MAX_UPLOAD_IMAGE_EDGE) {
    return file
  }

  const scale = MAX_UPLOAD_IMAGE_EDGE / longestEdge
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  try {
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('Cannot resize image')
    }
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const type = file.type === 'image/jpeg' || file.type === 'image/webp' ? file.type : 'image/png'
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error('Cannot encode image'))),
        type,
        1
      )
    })
    throwIfAborted(signal)
    const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type.slice('image/'.length)
    const name = file.name.replace(/\.[^.]*$/, '') + '.' + extension
    return new File([blob], name, { type: blob.type, lastModified: file.lastModified })
  } finally {
    canvas.width = canvas.height = 0
  }
}
