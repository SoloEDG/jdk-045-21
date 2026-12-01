/**
 * 局部冲洗的纸面水分模型（纯计算，不依赖 DOM）。
 *
 * 纸被切成 cellSize 像素见方的格子。每格只记两样属于「纸」的东西：
 *  - washed：纸纤维被水洗到的程度（0 = 仍带显影液，1 = 洗透成蓝）。只增不减，
 *    提纸、转纸、拖动都跟着纸走。
 *  - water：这一格能向旁边送出去的水。它同样属于纸，不属于水线。
 *
 * 每帧只做三件事：
 *  1. 入水：仅槽中水线以下的纸格补水，每格最多蓄到 capacity；
 *     贴近水线的几行吸得更快，形成能被带出水面的湿边。
 *  2. 毛细：相邻格按水量差交换水，供水方扣多少，受水方就加多少——
 *     供出去的水必须从原湿区扣除，纸内部与已有湿边都不会凭空变湿。
 *  3. 冲洗：有水的地方把纤维洗深，并按比例消耗掉一部分水。
 * 纸提出水面后不再补水，但纸里的水还能继续往旁边走一段，直到被洗掉或摊平。
 */
import type { Dip, ExposedSheet, PaperFormat } from '../../../shared/document'
import { paperSize } from '../../../shared/paper'

/** 模拟网格的边长（纸面像素）。 */
export const cellSize = 4

/** 槽的内径（槽内像素）。纸可在槽中拖动、转动，也可整个提出水面。 */
export const traySize = { width: 540, height: 1040, margin: 18, waterY: 520 } as const

export interface RinseParams {
  /** 单位面积（一格）最多蓄的水量。 */
  capacity: number
  /** 毛细速度：每帧做几次毛细交换（1 慢 – 4 快）。 */
  capillary: number
}

export const paramsRange = {
  capacity: { min: 0.4, max: 1.8, step: 0.05 },
  capillary: { min: 1, max: 4, step: 1 },
} as const

export const defaultParams: RinseParams = { capacity: 1, capillary: 3 }

export interface RinseState {
  cols: number
  rows: number
  cell: number
  width: number
  height: number
  washed: Float32Array
  water: Float32Array
  capacity: number
  /** 迄今补进纸里的水。 */
  drawn: number
  /** 迄今被纸纤维耗掉的水。 */
  spent: number
  /** 处理过的帧数。 */
  ticks: number
}

export interface RinseMetrics {
  /** 洗透（washed ≥ 0.9）的格子占比。 */
  coverage: number
  /** 平均已洗程度：0 = 全张仍是显影液，1 = 全张洗透。 */
  mean: number
  /** 仍看得出湿边（water ≥ 12% capacity）的格子占比。 */
  wet: number
}

/** 每帧向水中纸格补水的速度（占 capacity 的比例）。 */
const depositRate = 0.2
/** 紧贴水线的湿边比水下部分多吸多少水。 */
const rimBoost = 0.35
/** 距水线多深（纸面像素）算作湿边。 */
const rimDepth = 26
/** 洗深速度。 */
const washRate = 0.4
/** 纤维从 0 洗到 1 需要的浸泡秒数（水一直充足时）。 */
const fullWashSeconds = 5
/** 每洗掉一层纤维要消耗的水（占 capacity 的比例）。 */
const consumePerWash = 1.6
/** 低于这个水量（占 capacity 的比例）只剩潮气，不再明显显影。 */
export const soakThreshold = 0.12
/** 每次毛细交换的系数：显式差分的稳定上限。 */
const exchangeFactor = 0.055
/** 一帧的时长（秒），与 useRinse 的计时一致。 */
export const tickSeconds = 0.064

export function createRinseState(sheet: ExposedSheet, params: RinseParams = defaultParams): RinseState {
  const cols = Math.ceil(sheet.width / cellSize)
  const rows = Math.ceil(sheet.height / cellSize)
  return {
    cols, rows, cell: cellSize, width: sheet.width, height: sheet.height,
    washed: new Float32Array(cols * rows),
    water: new Float32Array(cols * rows),
    capacity: params.capacity,
    drawn: 0, spent: 0, ticks: 0,
  }
}

export function cloneRinseState(state: RinseState): RinseState {
  return { ...state, washed: state.washed.slice(), water: state.water.slice() }
}

/** 纸转 90° 后的外接宽高。 */
export function rotatedExtent(turn: number, paperW: number, paperH: number) {
  return turn % 2 === 0 ? { width: paperW, height: paperH } : { width: paperH, height: paperW }
}

/** 绕纸心顺时针转 turn × 90°。 */
export function rotatePoint(x: number, y: number, turn: number) {
  switch ((turn + 4) % 4) {
    case 1: return { x: -y, y: x }
    case 2: return { x: -x, y: -y }
    case 3: return { x: y, y: -x }
    default: return { x, y }
  }
}

/** 纸面像素坐标 → 槽内像素坐标。转纸时整张纸绕自己的中心旋转。 */
export function paperToTray(x: number, y: number, dip: Dip, paperW: number, paperH: number) {
  const p = rotatePoint(x - paperW / 2, y - paperH / 2, dip.turn)
  return { x: dip.cx + p.x, y: dip.cy + p.y }
}

/** 槽内像素坐标 → 纸面像素坐标（拖动、命中检测用）。 */
export function trayToPaper(x: number, y: number, dip: Dip, paperW: number, paperH: number) {
  const p = rotatePoint(x - dip.cx, y - dip.cy, (4 - dip.turn) % 4)
  return { x: p.x + paperW / 2, y: p.y + paperH / 2 }
}

/** 纸在槽中的外接框。 */
export function paperBounds(dip: Dip, paperW: number, paperH: number) {
  const ext = rotatedExtent(dip.turn, paperW, paperH)
  return {
    left: dip.cx - ext.width / 2, right: dip.cx + ext.width / 2,
    top: dip.cy - ext.height / 2, bottom: dip.cy + ext.height / 2,
  }
}

/** 入水深度：纸（转后）有多高比例越过水线，0–1。 */
export function dipDepth(dip: Dip, paperW: number, paperH: number) {
  const ext = rotatedExtent(dip.turn, paperW, paperH)
  const depth = (paperBounds(dip, paperW, paperH).bottom - dip.waterY) / ext.height
  return Math.max(0, Math.min(1, depth))
}

/** 纸是否整个提出水面。 */
export function isLifted(dip: Dip, paperW: number, paperH: number) {
  return paperBounds(dip, paperW, paperH).bottom < dip.waterY - 1
}

function clampCenterY(cy: number, extentHeight: number) {
  const low = extentHeight / 2
  const high = traySize.height - traySize.margin - 4 - extentHeight / 2
  return Math.max(low, Math.min(high, cy))
}

function clampCenterX(cx: number, extentWidth: number) {
  const low = traySize.margin + 6 + extentWidth / 2
  const high = traySize.width - traySize.margin - 6 - extentWidth / 2
  return Math.max(low, Math.min(high, cx))
}

/** 按入水深度摆纸，保持纸的中心横坐标不动。 */
export function setDepth(dip: Dip, depth: number, paperW: number, paperH: number): Dip {
  const ext = rotatedExtent(dip.turn, paperW, paperH)
  const bottom = dip.waterY + Math.max(0, Math.min(1, depth)) * ext.height
  return { ...dip, cy: clampCenterY(bottom - ext.height / 2, ext.height) }
}

/** 把纸整个提出水面（湿边留在纸上）。 */
export function liftPaper(dip: Dip, paperW: number, paperH: number): Dip {
  const ext = rotatedExtent(dip.turn, paperW, paperH)
  return { ...dip, cy: clampCenterY(dip.waterY - 26 - ext.height / 2, ext.height) }
}

/** 拖动纸：限制在槽内可见区域。 */
export function moveDip(dip: Dip, cx: number, cy: number, paperW: number, paperH: number): Dip {
  const ext = rotatedExtent(dip.turn, paperW, paperH)
  return { ...dip, cx: clampCenterX(cx, ext.width), cy: clampCenterY(cy, ext.height) }
}

/** 转纸 90°：保持原来的入水深度（或保持提出状态），绕纸心旋转。 */
export function turnDip(dip: Dip, paperW: number, paperH: number): Dip {
  const turn = ((dip.turn + 1) % 4) as Dip['turn']
  const depth = dipDepth(dip, paperW, paperH)
  const lifted = isLifted(dip, paperW, paperH)
  const turned: Dip = { ...dip, turn }
  return lifted ? liftPaper(turned, paperW, paperH) : setDepth(turned, depth, paperW, paperH)
}

/** 默认姿态：纸居中、45% 没入水中。 */
export function defaultDip(format: PaperFormat): Dip {
  const { width, height } = paperSize(format)
  const base: Dip = { cx: traySize.width / 2, cy: traySize.height / 2, turn: 0, waterY: traySize.waterY }
  return setDepth(base, 0.45, width, height)
}

/** 水线以下、且在槽范围内的纸格。返回 null 表示此刻没有纸在水里。 */
export function submergedMask(state: RinseState, dip: Dip, paperW: number, paperH: number): Uint8Array | null {
  const half = state.cell / 2
  const mask = new Uint8Array(state.cols * state.rows)
  let any = 0
  for (let row = 0; row < state.rows; row++) {
    for (let col = 0; col < state.cols; col++) {
      const point = paperToTray(
        Math.min(state.width, col * state.cell + half),
        Math.min(state.height, row * state.cell + half),
        dip, paperW, paperH,
      )
      if (point.y > dip.waterY && point.y <= traySize.height - traySize.margin &&
          point.x > traySize.margin && point.x < traySize.width - traySize.margin) {
        mask[row * state.cols + col] = 1
        any++
      }
    }
  }
  return any ? mask : null
}

/** 每格的水量上限（随 capacity 参数走）。 */
export function rinseMetrics(state: RinseState): RinseMetrics {
  let coverage = 0
  let mean = 0
  let wet = 0
  const soak = soakThreshold * state.capacity
  for (let p = 0; p < state.washed.length; p++) {
    const washed = state.washed[p]
    mean += washed
    if (washed >= 0.9) coverage++
    if (state.water[p] >= soak) wet++
  }
  const total = state.washed.length
  return { coverage: coverage / total, mean: mean / total, wet: wet / total }
}

/** 一对邻格之间能流多少水：一格的减恒等于另一格的加。 */
function pairFlux(a: number, b: number, capacity: number, factor: number) {
  const difference = a - b
  if (difference > 0) return Math.min(a, capacity - b, factor * difference)
  if (difference < 0) return -Math.min(b, capacity - a, -factor * difference)
  return 0
}

/** 一趟毛细交换：就地结算，供水方与受水方分摊的永远是同一笔水。 */
function capillaryPass(water: Float32Array, cols: number, rows: number, capacity: number, factor: number, reverse: boolean) {
  const rowStep = reverse ? -1 : 1
  const colStep = reverse ? -1 : 1
  for (let y = reverse ? rows - 1 : 0; y >= 0 && y < rows; y += rowStep) {
    for (let x = reverse ? cols - 1 : 0; x >= 0 && x < cols; x += colStep) {
      const p = y * cols + x
      if (x + colStep >= 0 && x + colStep < cols) {
        const q = p + colStep
        const flux = pairFlux(water[p], water[q], capacity, factor)
        water[p] -= flux
        water[q] += flux
      }
      if (y + rowStep >= 0 && y + rowStep < rows) {
        const q = p + rowStep * cols
        const flux = pairFlux(water[p], water[q], capacity, factor)
        water[p] -= flux
        water[q] += flux
      }
    }
  }
}

/**
 * 一帧：入水 → 毛细 → 冲洗。
 * dip 为 null 表示纸被提出水面：不再补水，纸里的水仍会继续向旁边走。
 */
export function stepRinse(
  state: RinseState,
  params: RinseParams,
  dip: Dip | null,
  paperW: number,
  paperH: number,
): RinseState {
  const next = cloneRinseState(state)
  const { cols, rows, water, washed } = next
  const size = cols * rows
  const capacity = params.capacity
  const mask = dip ? submergedMask(next, dip, paperW, paperH) : null

  // —— 1. 入水：只有水中的格子补水，每格不超过单位面积蓄水量。
  let drawn = 0
  if (mask) {
    const add = depositRate * capacity
    const rim = Math.max(1, Math.round(rimDepth / state.cell))
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const p = row * cols + col
        if (!mask[p] || water[p] >= capacity) continue
        // 上方几格露出水面的，就是水线压出的湿边，吸得更快。
        const nearRim = row + rim < rows && !mask[p + rim * cols]
        const give = Math.min(add * (nearRim ? 1 + rimBoost : 1), capacity - water[p])
        water[p] += give
        drawn += give
      }
    }
  }
  for (let p = 0; p < size; p++) if (water[p] > capacity) water[p] = capacity

  // —— 2. 毛细：只交换、不增减总量。正反交替扫描，避免方向偏置。
  const passes = Math.max(1, Math.min(4, Math.round(params.capillary)))
  for (let pass = 0; pass < passes; pass++) {
    capillaryPass(water, cols, rows, capacity, exchangeFactor, pass % 2 === 1)
  }

  // —— 3. 冲洗：水把纤维洗深，并按比例消耗。
  let spent = 0
  const soak = soakThreshold * capacity
  for (let p = 0; p < size; p++) {
    if (washed[p] >= 1 || water[p] < soak) continue
    const flow = washRate * (water[p] / capacity)
    const gain = Math.min(1 - washed[p], flow) * tickSeconds / fullWashSeconds
    if (gain <= 1e-6) continue
    const used = Math.min(water[p], gain * consumePerWash * capacity)
    washed[p] = Math.min(1, washed[p] + gain)
    water[p] = Math.max(0, water[p] - used)
    spent += used
  }

  next.drawn = state.drawn + drawn
  next.spent = state.spent + spent
  next.ticks = state.ticks + 1
  next.capacity = capacity
  return next
}

// —— 回看与收藏用的辅助 ——

function toBase64(bytes: Uint8Array) {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

function fromBase64(text: string) {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** 把一组 0–1 的格点压成 base64 字节。 */
export function encodeGrid(values: Float32Array, scale = 255) {
  const bytes = new Uint8Array(values.length)
  for (let i = 0; i < values.length; i++) bytes[i] = Math.max(0, Math.min(255, Math.round(values[i] * scale)))
  return toBase64(bytes)
}

/** 从 base64 字节还原格点；长度不符时返回 null。 */
export function decodeGrid(text: string, count: number, scale = 255) {
  const bytes = fromBase64(text)
  if (bytes.length !== count) return null
  const values = new Float32Array(count)
  for (let i = 0; i < count; i++) values[i] = bytes[i] / scale
  return values
}

/**
 * 把纸面缩成一张小缩略图（RGBA）：显影液的黄绿、洗到的蓝、湿边的深色都留着，
 * 提拉记录里一眼能认出「当时湿边在哪」。
 */
export function thumbnailOf(state: RinseState, width = 36) {
  const height = Math.max(1, Math.round(width * state.rows / state.cols))
  const rgba = new Uint8ClampedArray(width * height * 4)
  const latent = [126, 122, 74]
  const blue = [18, 58, 104]
  const damp = [92, 96, 58]
  for (let y = 0; y < height; y++) {
    const row = Math.min(state.rows - 1, Math.floor(y * state.rows / height))
    for (let x = 0; x < width; x++) {
      const col = Math.min(state.cols - 1, Math.floor(x * state.cols / width))
      const p = row * state.cols + col
      const washed = state.washed[p]
      const water = Math.min(1, state.water[p] / Math.max(1e-6, state.capacity * 0.6))
      const i = (y * width + x) * 4
      for (let c = 0; c < 3; c++) {
        const base = latent[c] + (blue[c] - latent[c]) * washed
        rgba[i + c] = base + (damp[c] - base) * water * 0.6
      }
      rgba[i + 3] = 255
    }
  }
  return { width, height, rgba }
}

/** 把缩略图转成 PNG data URL（尺寸很小）。 */
export function thumbnailUrl(thumb: ReturnType<typeof thumbnailOf>) {
  const canvas = document.createElement('canvas')
  canvas.width = thumb.width
  canvas.height = thumb.height
  const context = canvas.getContext('2d')!
  const image = context.createImageData(thumb.width, thumb.height)
  image.data.set(thumb.rgba)
  context.putImageData(image, 0, 0)
  return canvas.toDataURL('image/png')
}
