import { useEffect, useRef } from 'react'
import type { ExposedSheet } from '../../../shared/document'
import { renderFinished, renderRinse } from '../lib/develop'
import type { RinseState } from '../model/wash'

interface Props {
  sheet: ExposedSheet
  state: RinseState | null
  finished: boolean
}

/** 冲洗结果预览：带水时照样画湿边，方便和成品对照。 */
export function DevelopedCanvas({ sheet, state, finished }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    if (state && !finished) renderRinse(state, canvas, sheet)
    else renderFinished(sheet, canvas)
  }, [sheet, state, finished])
  return <canvas ref={ref} width={sheet.width} height={sheet.height} className="paper-art" aria-label={finished ? '蓝晒成品' : '冲洗中的纸样'} />
}
