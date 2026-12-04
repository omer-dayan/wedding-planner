const MAX_EDGE = 720
const MAX_CHARS = 170_000

/** Shrink a photo so it can be stored on a document and shown beside the card. */
export async function compressImageFile(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas')
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return compressCanvas(canvas)
}

/** A canvas as a JPEG data URL small enough to store, lowering the quality until it fits. */
export function compressCanvas(canvas: HTMLCanvasElement): string {
  let quality = 0.72
  let data = canvas.toDataURL('image/jpeg', quality)
  while (data.length > MAX_CHARS && quality > 0.4) {
    quality -= 0.1
    data = canvas.toDataURL('image/jpeg', quality)
  }
  if (data.length > MAX_CHARS) throw new Error('too-large')
  return data
}
