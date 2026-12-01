import type { ExposedSheet } from '../../../shared/document'
import type { RinseState } from '../model/wash'

/** 未洗到的纸：泡在显影液里的黄绿色。 */
const latent = [126, 122, 74]
/** 水线压出的湿边：比纸面更深、更绿。 */
const damp = [88, 92, 52]
/** 洗透的成品蓝。 */
const blue = [8, 42, 87]
/** 洗透前最后一层寡淡的纸色。 */
const paper = [240, 236, 214]

const scratch = document.createElement('canvas')
const depthCache = new WeakMap<ExposedSheet, Float32Array>()

/** 每个模拟格上的曝光剂量（取格心的剂量）。 */
export function cellDepths(sheet: ExposedSheet, cols: number, rows: number) {
  const cached = depthCache.get(sheet)
  if (cached && cached.length === cols * rows) return cached
  const depths = new Float32Array(cols * rows)
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = Math.min(sheet.width - 1, Math.floor((col + 0.5) * sheet.width / cols))
      const y = Math.min(sheet.height - 1, Math.floor((row + 0.5) * sheet.height / rows))
      depths[row * cols + col] = sheet.dose[y * sheet.width + x]
    }
  }
  depthCache.set(sheet, depths)
  return depths
}

/**
 * 把冲洗状态画到 canvas：每格按已洗程度在「显影液湿纸 → 成品蓝」之间取色，
 * 再让湿边压一层深色。小图放大时开平滑，于是看得见一条连续的湿边。
 */
export function renderRinse(state: RinseState, canvas: HTMLCanvasElement, sheet?: ExposedSheet) {
  const context = canvas.getContext('2d')
  if (!context) return
  const { cols, rows, capacity } = state
  const depths = sheet && sheet.width === state.width && sheet.height === state.height
    ? cellDepths(sheet, cols, rows)
    : null
  scratch.width = cols
  scratch.height = rows
  const small = scratch.getContext('2d')!
  const image = small.createImageData(cols, rows)
  const data = image.data

  for (let p = 0; p < cols * rows; p++) {
    const washed = state.washed[p]
    const wetness = Math.min(1, state.water[p] / Math.max(1e-6, capacity * 0.6))
    const exposure = depths ? depths[p] : 1
    const density = 1 - Math.exp(-exposure / 5.7)
    const grain = (Math.imul(p + 513, 1597334677) >>> 25) % 9 - 4
    const i = p * 4
    for (let channel = 0; channel < 3; channel++) {
      const finished = paper[channel] + (blue[channel] - paper[channel]) * density + grain
      const developing = latent[channel] - density * 22 + grain
      const base = developing + (finished - developing) * washed
      const soaked = damp[channel] - density * 24 + grain
      data[i + channel] = base + (soaked - base) * wetness * 0.62
    }
    data[i + 3] = 255
  }

  small.putImageData(image, 0, 0)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.drawImage(scratch, 0, 0, canvas.width, canvas.height)
}

/** 成品图：当作整张都洗透了。下载与收藏封面用它。 */
export function renderFinished(sheet: ExposedSheet, canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')!
  const image = context.createImageData(sheet.width, sheet.height)
  for (let p = 0; p < sheet.width * sheet.height; p++) {
    const density = 1 - Math.exp(-sheet.dose[p] / 5.7)
    const grain = (Math.imul(p + 513, 1597334677) >>> 25) % 11 - 5
    for (let channel = 0; channel < 3; channel++) {
      image.data[p * 4 + channel] = paper[channel] + (blue[channel] - paper[channel]) * density + grain
    }
    image.data[p * 4 + 3] = 255
  }
  context.putImageData(image, 0, 0)
}
