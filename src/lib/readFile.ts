/** Reads positioned words from an image or PDF, entirely on this device. */
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import ocrCore from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'
import ocrWorker from 'tesseract.js/dist/worker.min.js?url'
import { NATIVE } from '../install'
import { dayOf, type Word } from './timetable'

export const MAX_BYTES = 15 * 1024 * 1024
const MAX_PAGES = 4

type Progress = (message: string) => void

/** Small screenshots read far better when enlarged. */
async function imageToCanvas(file: Blob) {
  const bitmap = await createImageBitmap(file)
  const longest = Math.max(bitmap.width, bitmap.height)
  // Portal screenshots have small text, so enlarge towards 3500 px, at most 3x.
  const scale = Math.min(3, 3500 / longest)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.filter = 'grayscale(1) contrast(1.2)'
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  context.filter = 'none'
  bitmap.close()
  lightenDark(canvas)
  // Kept before the lines are erased, because a selected tab is often underlined.
  const original = context.getImageData(0, 0, canvas.width, canvas.height)
  eraseRules(canvas)
  return { canvas, original }
}

/** The text reader expects dark writing on a light page, so turn dark screens over. */
function lightenDark(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')!
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  const px = image.data
  let total = 0
  for (let i = 0; i < px.length; i += 64) total += px[i]
  if (total / Math.ceil(px.length / 64) > 110) return
  for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = 255 - px[i]
  context.putImageData(image, 0, 0)
}

/**
 * How much a word stands out: an underline beneath it counts most, otherwise the
 * strength of its ink, since unselected tabs are usually faded.
 */
function emphasis(image: ImageData, word: Word) {
  const { width, height, data } = image
  const x0 = Math.max(0, Math.floor(word.x0))
  const x1 = Math.min(width, Math.ceil(word.x1))
  const size = word.y1 - word.y0
  const grey = (x: number, y: number) => data[(y * width + x) * 4]

  const ink: number[] = []
  for (let y = Math.max(0, Math.floor(word.y0)); y < Math.min(height, word.y1); y++) for (let x = x0; x < x1; x++) ink.push(grey(x, y))
  ink.sort((a, b) => a - b)
  const strength = 255 - (ink[Math.floor(ink.length * 0.08)] ?? 255)

  for (let y = Math.ceil(word.y1 + size * 0.5); y < Math.min(height, word.y1 + size * 3.5); y++) {
    let dark = 0
    for (let x = x0; x < x1; x++) if (grey(x, y) < 110) dark++
    if (dark > (x1 - x0) * 0.8) return 1000 + strength
  }
  return strength
}

/**
 * Paints out table borders, which make the text reader skip whole cells. A rule
 * is a long dark run that is thin, so filled cells and letters are left alone.
 */
function eraseRules(canvas: HTMLCanvasElement) {
  const { width, height } = canvas
  const context = canvas.getContext('2d')!
  const image = context.getImageData(0, 0, width, height)
  const px = image.data
  const dark = new Uint8Array(width * height)
  for (let i = 0; i < dark.length; i++) dark[i] = px[i * 4] < 185 ? 1 : 0

  const minRun = 90
  const reach = 7
  const erase: number[] = []
  // First pass scans rows (horizontal rules), second scans columns.
  for (const [lines, length, step, across] of [
    [height, width, 1, width],
    [width, height, width, 1],
  ]) {
    for (let line = 0; line < lines; line++) {
      const origin = line * across
      let run = 0
      for (let i = 0; i <= length; i++) {
        if (i < length && dark[origin + i * step]) {
          run++
          continue
        }
        if (run >= minRun) {
          for (let j = i - run; j < i; j++) {
            const at = origin + j * step
            const thin = !(dark[at - reach * across] && dark[at + reach * across])
            if (thin) erase.push(at)
          }
        }
        run = 0
      }
    }
  }
  for (const at of erase) px[at * 4] = px[at * 4 + 1] = px[at * 4 + 2] = 255
  context.putImageData(image, 0, 0)
}

/** Adds the words from a second reading that cover ground the first one missed. */
function mergeWords(first: Word[], second: Word[]) {
  const overlaps = (a: Word, b: Word) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
  return [...first, ...second.filter((w) => !first.some((f) => overlaps(f, w)))]
}

/** Where the app is published. */
const SITE = 'https://kushalb420.github.io/InBit/'

async function recognise(pages: HTMLCanvasElement[], progress: Progress, originals: ImageData[] = []): Promise<Word[][]> {
  // The Android app leaves the reader's large files out and takes them from the site.
  if (NATIVE && !navigator.onLine) {
    throw new Error('Reading a picture needs the internet in this app. Connect and try again, or paste your registration page instead.')
  }
  progress('Starting the text reader')
  const { createWorker, PSM } = await import('tesseract.js')
  const base = new URL(import.meta.env.BASE_URL, location.href)
  let page = 0
  let pass = 0
  const worker = await createWorker('eng', 1, {
    workerPath: new URL(ocrWorker, base).href,
    corePath: NATIVE ? `${SITE}ocr/core.wasm.js` : new URL(ocrCore, base).href,
    langPath: NATIVE ? `${SITE}tessdata` : new URL('tessdata', base).href,
    logger: (m) => {
      if (m.status === 'recognizing text') {
        progress(`Reading page ${page + 1} of ${pages.length}, pass ${pass + 1} of 3, ${Math.round(m.progress * 100)}%`)
      }
    },
  })
  try {
    // Each layout mode skips some table cells that others find, so combine them.
    const modes = [PSM.SPARSE_TEXT, PSM.SINGLE_BLOCK, PSM.AUTO]
    const out: Word[][] = []
    for (; page < pages.length; page++) {
      let found: Word[] = []
      for (pass = 0; pass < modes.length; pass++) {
        await worker.setParameters({ tessedit_pageseg_mode: modes[pass] })
        const { data } = await worker.recognize(pages[page], {}, { blocks: true })
        const words = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)))
        // Faint scores are kept: correct slot codes often score very low.
        const usable = words.filter((w) => w.confidence > 10 && /[\p{L}\p{N}–—-]/u.test(w.text))
        found = mergeWords(found, usable.map((w) => ({ text: w.text, ...w.bbox })))
      }
      const original = originals[page]
      out.push(original ? found.map((w) => (dayOf(w.text) >= 0 ? { ...w, emphasis: emphasis(original, w) } : w)) : found)
    }
    return out
  } finally {
    await worker.terminate()
  }
}

async function readPdf(file: File, progress: Progress) {
  progress('Opening the PDF')
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() })
  try {
    const doc = await task.promise
    const count = Math.min(doc.numPages, MAX_PAGES)
    const text: Word[][] = []
    const scans: HTMLCanvasElement[] = []

    for (let n = 1; n <= count; n++) {
      const page = await doc.getPage(n)
      const viewport = page.getViewport({ scale: 1 })
      const content = await page.getTextContent()
      const words: Word[] = content.items.flatMap((item) => {
        if (!('str' in item) || !item.str.trim()) return []
        const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5])
        const height = item.height || 10
        // One item can hold several words; estimate where each one sits.
        const perChar = item.width / item.str.length
        return [...item.str.matchAll(/\S+/g)].map((m) => ({
          text: m[0],
          x0: x + m.index * perChar,
          x1: x + (m.index + m[0].length) * perChar,
          y0: y - height,
          y1: y,
        }))
      })

      if (words.length > 5) text.push(words)
      else {
        // A scanned page has no text layer, so render it and read the picture.
        const big = page.getViewport({ scale: 2200 / Math.max(viewport.width, viewport.height) })
        const canvas = document.createElement('canvas')
        canvas.width = big.width
        canvas.height = big.height
        await page.render({ canvas, viewport: big }).promise
        scans.push(canvas)
      }
    }
    return scans.length ? [...text, ...(await recognise(scans, progress))] : text
  } finally {
    await task.destroy()
  }
}

export const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

export async function readWords(file: File, progress: Progress): Promise<Word[][]> {
  if (file.size > MAX_BYTES) throw new Error('That file is over 15 MB. Try a smaller screenshot or export.')
  if (isPdf(file)) return readPdf(file, progress)
  if (!file.type.startsWith('image/')) throw new Error('Choose a PNG, JPG, WebP or PDF file.')
  const { canvas, original } = await imageToCanvas(file)
  return recognise([canvas], progress, [original])
}
