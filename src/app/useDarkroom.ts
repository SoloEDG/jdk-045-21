import { useEffect, useMemo, useState } from 'react'
import type { ExposedSheet, ExposureRecipe, MaterialId, PaperFormat, PlacedObject, PrintRecord } from '../shared/document'
import { placeObject, startingPlate } from '../features/layout'
import { illuminate, useExposure } from '../features/exposure'
import { printImage, stateImage, useRinse } from '../features/rinse'
import { useCollection } from '../features/collection'

export function useDarkroom() {
  const [plate, setPlate] = useState(startingPlate)
  const [selected, select] = useState<string | null>(null)
  const [seconds, setSeconds] = useState(12)
  const [intensity, setIntensity] = useState(0.8)
  const [sheet, setSheet] = useState<ExposedSheet | null>(null)
  const [showPrint, setShowPrint] = useState(false)
  const [resume, setResume] = useState<PrintRecord['rinse'] | null>(null)
  const exposure = useExposure()
  const rinse = useRinse(sheet, resume)
  const collection = useCollection()
  const locked = exposure.timer.phase === 'running' || exposure.timer.phase === 'paused'

  useEffect(() => {
    if (exposure.timer.phase !== 'complete') return
    setSheet(illuminate({ plate, seconds: exposure.timer.target, intensity }))
    setShowPrint(true)
  }, [exposure.timer.phase, exposure.timer.target])

  function add(material: MaterialId) {
    const offset = (plate.objects.length % 5) * 0.055
    const item = placeObject(material, 0.46 + offset, 0.45 + offset)
    setPlate(current => ({ ...current, objects: [...current.objects, item] }))
    select(item.id)
    setShowPrint(false)
  }

  function edit(id: string, patch: Partial<PlacedObject>) {
    setPlate(current => ({ ...current, objects: current.objects.map(item => item.id === id ? { ...item, ...patch } : item) }))
  }

  function reorder(id: string, front: boolean) {
    setPlate(current => {
      const item = current.objects.find(object => object.id === id)
      if (!item) return current
      const rest = current.objects.filter(object => object.id !== id)
      return { ...current, objects: front ? [...rest, item] : [item, ...rest] }
    })
  }

  function restore(recipe: ExposureRecipe, snapshot?: PrintRecord['rinse']) {
    exposure.reset()
    setPlate(recipe.plate)
    setSeconds(recipe.seconds)
    setIntensity(recipe.intensity)
    select(null)
    setShowPrint(oriented(recipe.plate.format))
    // 先摆好收藏里的纸样，再让冲洗台沿用它记下的现场（含提拉记录）。
    setResume(snapshot ?? null)
    setSheet(illuminate(recipe))
  }

  return {
    plate, selected, select, add, edit, reorder,
    remove: (id: string) => {
      setPlate(current => ({ ...current, objects: current.objects.filter(item => item.id !== id) }))
      select(null)
    },
    format: (format: PaperFormat) => setPlate(current => ({ ...current, format })),
    restore, sheet, showPrint, setShowPrint, seconds, setSeconds, intensity, setIntensity, locked, exposure, rinse, collection,
    active: locked,
    expose: () => {
      setSheet(null)
      setResume(null)
      setShowPrint(false)
      exposure.start(seconds)
    },
    /** 收藏：存下停手时的纸面样子（不是理想成品），以及能接着冲的现场。 */
    save: (title: string) => {
      if (!sheet || !rinse.state) return false
      const { plate, seconds, intensity } = sheet
      return collection.save({ plate, seconds, intensity }, stateImage(sheet, rinse.state), title, rinse.snapshot() ?? undefined)
    },
    /** 同一块版、同一曝光下的全浸成品，用来核对最终蓝度。 */
    reference: () => sheet ? printImage(sheet) : null,
  }
}

function oriented(format: PaperFormat) {
  return format === 'portrait'
}
