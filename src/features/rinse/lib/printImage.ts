import type { ExposedSheet } from '../../../shared/document'
import type { RinseState } from '../model/wash'
import { renderFinished, renderRinse } from './develop'

/** 整张洗透的成品图。 */
export function printImage(sheet: ExposedSheet) {
  const canvas = document.createElement('canvas')
  canvas.width = sheet.width
  canvas.height = sheet.height
  renderFinished(sheet, canvas)
  return canvas.toDataURL('image/png')
}

/** 停手时的纸面：已洗到哪、湿边在哪，都照实画下来。 */
export function stateImage(sheet: ExposedSheet, state: RinseState) {
  const canvas = document.createElement('canvas')
  canvas.width = sheet.width
  canvas.height = sheet.height
  renderRinse(state, canvas, sheet)
  return canvas.toDataURL('image/png')
}
