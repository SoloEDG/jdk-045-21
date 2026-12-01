import { useEffect, useMemo, useRef, useState } from 'react'
import type { Dip, ExposedSheet, LiftRecord, RinseSnapshot } from '../../../shared/document'
import {
  defaultDip, defaultParams, dipDepth, isLifted, liftPaper, moveDip, rinseMetrics, setDepth, turnDip,
  type RinseParams, type RinseState,
} from '../model/wash'
import { beginRinse, liftRecord, restoreRinse, rinseTick, snapshotRinse } from '../lib/session'

const frameMs = 64

/**
 * 冲洗台的状态机。
 *
 * 纸面的 washed/water 与姿态 dip 分开保存：提纸、转纸、拖动只改 dip，
 * 纸面从不重置，湿边因此跟着纸走。只要在运行，就按 64ms 一帧
 * 补水 → 毛细 → 显影；纸被提出水面后仍继续走水（不再补水）。
 */
export function useRinse(sheet: ExposedSheet | null, resume: RinseSnapshot | null = null) {
  const [state, setState] = useState<RinseState | null>(null)
  const [dip, setDip] = useState<Dip>(() => defaultDip('portrait'))
  const [params, setParams] = useState<RinseParams>(defaultParams)
  const [seconds, setSeconds] = useState(0)
  const [lifts, setLifts] = useState<LiftRecord[]>([])
  const [running, setRunning] = useState(false)
  const dipRef = useRef(dip)
  const paramsRef = useRef(params)
  const secondsRef = useRef(seconds)
  const liftsRef = useRef(lifts)
  dipRef.current = dip
  paramsRef.current = params
  secondsRef.current = seconds
  liftsRef.current = lifts

  // 换了一张纸就从干净状态开始；若带着收藏里的现场，就接着那份现场冲。
  useEffect(() => {
    if (!sheet) {
      setState(null)
      setLifts([])
      setSeconds(0)
      setRunning(false)
      return
    }
    const restored = resume ? restoreRinse(resume, sheet) : null
    if (restored) {
      setState(restored.state)
      setParams(restored.params)
      paramsRef.current = restored.params
      setDip(restored.dip)
      dipRef.current = restored.dip
      setLifts(resume?.lifts ?? [])
      liftsRef.current = resume?.lifts ?? []
      setSeconds(restored.seconds)
      setRunning(false)
      return
    }
    setState(beginRinse(sheet, paramsRef.current))
    // 新纸先提在水面上，等冲洗师自己放进去。
    const lifted = liftPaper(defaultDip(sheet.plate.format), sheet.width, sheet.height)
    setDip(lifted)
    dipRef.current = lifted
    setLifts([])
    liftsRef.current = []
    setSeconds(0)
    setRunning(false)
  }, [sheet, resume])

  // 计时循环：纸在水里也好、提起来也好，都继续走水。
  const usable = Boolean(sheet) && Boolean(state)
  useEffect(() => {
    if (!running || !sheet) return
    const interval = window.setInterval(() => {
      setState(current => current ? rinseTick(current, paramsRef.current, dipRef.current, sheet.width, sheet.height) : current)
      setSeconds(value => value + frameMs / 1000)
    }, frameMs)
    return () => window.clearInterval(interval)
  }, [running, sheet])

  const extent = sheet ? { width: sheet.width, height: sheet.height } : { width: 0, height: 0 }
  const depth = sheet ? dipDepth(dip, extent.width, extent.height) : 0
  const lifted = sheet ? isLifted(dip, extent.width, extent.height) : true

  /** 记一笔提拉：记下此刻的纸面与姿态。 */
  function remember(kind: LiftRecord['kind'], nextDip: Dip, nextDepth: number) {
    const active = state
    if (!active) return
    const record = liftRecord(active, nextDip, kind === 'lift' ? 0 : nextDepth, liftsRef.current.length + 1, secondsRef.current, kind)
    const next = [...liftsRef.current, record].slice(-40)
    liftsRef.current = next
    setLifts(next)
  }

  function placeDip(next: Dip, kind?: LiftRecord['kind']) {
    setDip(next)
    dipRef.current = next
    if (!kind || !sheet) return
    const nextDepth = dipDepth(next, extent.width, extent.height)
    // 转纸/拖动时纸可能本来就在水面上，记录要照实写成「提纸」。
    const actual: LiftRecord['kind'] = nextDepth > 0 ? kind : 'lift'
    remember(actual, next, actual === 'lift' ? 0 : nextDepth)
  }

  return {
    state, dip, params, seconds, lifts, running, depth, lifted,
    metrics: state ? rinseMetrics(state) : { coverage: 0, mean: 0, wet: 0 },
    progress: state ? rinseMetrics(state).mean : 0,
    setParams: (next: RinseParams) => { paramsRef.current = next; setParams(next) },
    /** 纸放进槽里（可指定深度），开始计时。 */
    dipIn: (target?: number) => {
      if (!sheet) return
      const goal = typeof target === 'number' && Number.isFinite(target) ? target : Math.max(0.45, depth)
      const next = setDepth(dipRef.current, Math.max(goal, lifted ? 0 : depth), extent.width, extent.height)
      setRunning(true)
      placeDip(next, 'dip')
    },
    /** 把纸提离水面；纸、湿边与已洗程度一起走。 */
    liftOut: () => {
      if (!sheet) return
      placeDip(liftPaper(dipRef.current, extent.width, extent.height), 'lift')
    },
    /** 改变入水深度：纸随水深上下移动，已洗程度和湿边原样跟着纸。 */
    setDepth: (depth: number) => {
      if (!sheet) return
      placeDip(setDepth(dipRef.current, depth, extent.width, extent.height))
    },
    /** 提纸后再按回同一处：只补新的水线，旧湿边接着发展。 */
    putBack: () => {
      if (!sheet) return
      placeDip(setDepth(dipRef.current, 0.5, extent.width, extent.height), 'dip')
    },
    /** 转纸 90°：绕纸心转，入水深度不变；新旧水线接上后旧湿边会接着发展。 */
    turn: () => {
      if (!sheet) return
      placeDip(turnDip(dipRef.current, extent.width, extent.height), 'dip')
    },
    /** 拖动纸：换一处入槽。松手时才记一笔，免得拖动过程塞满记录。 */
    drag: (cx: number, cy: number) => {
      if (!sheet) return
      placeDip(moveDip(dipRef.current, cx, cy, extent.width, extent.height))
    },
    endDrag: () => {
      if (!sheet || lifted) return
      remember('dip', dipRef.current, depth)
    },
    pause: () => setRunning(false),
    continueRinse: () => setRunning(true),
    reset: () => {
      if (!sheet) return
      setRunning(false)
      setState(beginRinse(sheet, paramsRef.current))
      setDip(defaultDip(sheet.plate.format))
      setLifts([])
      setSeconds(0)
    },
    /** 收藏用：把当前纸面与记录打包。 */
    snapshot: () => state && sheet ? { ...snapshotRinse(state, params, dip, seconds), lifts } : null,
    usable,
  }
}
