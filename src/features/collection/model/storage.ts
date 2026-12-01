import type { LiftRecord, PlacedObject, PrintRecord, RinseSnapshot } from '../../../shared/document'
import { materialFor } from '../../materials'

const key = 'cyanotype-atelier-prints'
export const printLimit = 12

function validObject(item: PlacedObject) {
  return item && typeof item.id === 'string' && Boolean(materialFor(item.material)) &&
    [item.x, item.y, item.angle, item.scale, item.transmission].every(Number.isFinite) &&
    item.scale > 0 && item.transmission >= 0 && item.transmission <= 1
}

function validLift(lift: LiftRecord) {
  return lift && typeof lift.id === 'string' && typeof lift.order === 'number' &&
    (lift.kind === 'dip' || lift.kind === 'lift') &&
    typeof lift.thumbnail === 'string' && lift.thumbnail.startsWith('data:image/png;base64,') &&
    [lift.seconds, lift.depth, lift.washed, lift.wet].every(Number.isFinite) &&
    lift.dip && ['cx', 'cy', 'turn', 'waterY'].every(key => Number.isFinite(lift.dip[key as keyof typeof lift.dip]))
}

function validRinse(rinse?: RinseSnapshot) {
  if (!rinse) return true
  return Number.isFinite(rinse.cols) && Number.isFinite(rinse.rows) && rinse.cols > 0 && rinse.rows > 0 &&
    Number.isFinite(rinse.width) && Number.isFinite(rinse.height) &&
    Number.isFinite(rinse.capacity) && Number.isFinite(rinse.capillary) && Number.isFinite(rinse.seconds) &&
    typeof rinse.washed === 'string' && typeof rinse.water === 'string' &&
    Array.isArray(rinse.lifts) && rinse.lifts.every(validLift) &&
    Boolean(rinse.dip)
}

function validRecord(record: PrintRecord) {
  const plate = record?.recipe?.plate
  return typeof record?.id === 'string' && typeof record.title === 'string' &&
    typeof record.date === 'string' && typeof record.image === 'string' && record.image.startsWith('data:image/png;base64,') &&
    Number.isFinite(record.recipe?.seconds) && Number.isFinite(record.recipe?.intensity) &&
    (plate?.format === 'portrait' || plate?.format === 'landscape') &&
    Array.isArray(plate.objects) && plate.objects.every(validObject) &&
    validRinse(record.rinse)
}

export function loadPrints(): PrintRecord[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(saved) ? saved.filter(validRecord).slice(0, printLimit) : []
  } catch {
    return []
  }
}

export function writePrints(records: PrintRecord[]) {
  localStorage.setItem(key, JSON.stringify(records))
}
