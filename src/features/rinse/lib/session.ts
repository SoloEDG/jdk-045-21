import type { Dip, ExposedSheet, LiftRecord, RinseSnapshot } from '../../../shared/document'
import { paperSize } from '../../../shared/paper'
import {
  cloneRinseState, createRinseState, decodeGrid, encodeGrid, rinseMetrics, stepRinse, thumbnailOf, thumbnailUrl,
  type RinseParams, type RinseState,
} from '../model/wash'

/** 一次提拉操作的现场快照（含缩略图与湿边）。 */
export function liftRecord(state: RinseState, dip: Dip, depth: number, order: number, seconds: number, kind: LiftRecord['kind']): LiftRecord {
  const metrics = rinseMetrics(state)
  return {
    id: crypto.randomUUID(),
    order,
    seconds,
    kind,
    dip,
    depth: Math.max(0, Math.min(1, depth)),
    washed: metrics.mean,
    wet: metrics.wet,
    thumbnail: thumbnailUrl(thumbnailOf(state)),
  }
}

/** 把现场压进收藏。水量按 capacity 归一化成 0–1 再存。 */
export function snapshotRinse(state: RinseState, params: RinseParams, dip: Dip, seconds: number): RinseSnapshot {
  const { cols, rows, width, height, capacity } = state
  return {
    lifts: [],
    washed: encodeGrid(state.washed, 255),
    water: encodeGrid(state.water, 255 / Math.max(1e-6, capacity)),
    cols, rows, width, height,
    capacity,
    capillary: params.capillary,
    seconds,
    dip,
  }
}

/** 从收藏里取回现场；数据不完整时返回 null。 */
export function restoreRinse(snapshot: RinseSnapshot, sheet: ExposedSheet) {
  const count = snapshot.cols * snapshot.rows
  // 收藏里的是 4px 一格；旧存档可能对应别的纸样，尺寸对不上就不接。
  if (count !== Math.ceil(sheet.width / 4) * Math.ceil(sheet.height / 4)) return null
  if (snapshot.width !== sheet.width || snapshot.height !== sheet.height) return null
  const washed = decodeGrid(snapshot.washed, count, 255)
  const water = decodeGrid(snapshot.water, count, 255 / Math.max(1e-6, snapshot.capacity))
  if (!washed || !water) return null
  const state: RinseState = {
    cols: snapshot.cols, rows: snapshot.rows, cell: 4,
    width: snapshot.width, height: snapshot.height,
    washed, water, capacity: snapshot.capacity,
    drawn: 0, spent: 0, ticks: 0,
  }
  const params: RinseParams = { capacity: snapshot.capacity, capillary: snapshot.capillary }
  return { state, params, dip: snapshot.dip, seconds: snapshot.seconds }
}

/**
 * 把一张新曝光的纸接进冲洗台：若尺寸与旧现场一致就沿用，否则重建。
 * 提纸、转纸、拖动都只改 Dip，纸面的 washed/water 原样保留。
 */
export function beginRinse(sheet: ExposedSheet, params: RinseParams): RinseState {
  return createRinseState(sheet, params)
}

/** 一帧：按当前姿态推进；传 null 表示纸提出水面。 */
export function rinseTick(state: RinseState, params: RinseParams, dip: Dip | null, paperW: number, paperH: number) {
  return stepRinse(state, params, dip, paperW, paperH)
}

/** 深拷贝，供 React 状态更新与回放使用。 */
export function copyRinse(state: RinseState) {
  return cloneRinseState(state)
}

/** 纸面尺寸（与纸张方向联动）。 */
export function sheetExtent(sheet: ExposedSheet) {
  return paperSize(sheet.plate.format)
}
