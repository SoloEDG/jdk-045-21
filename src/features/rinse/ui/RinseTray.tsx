import { useEffect, useRef } from 'react'
import type { Dip, ExposedSheet, LiftRecord } from '../../../shared/document'
import { renderRinse } from '../lib/develop'
import { paperToTray, traySize, type RinseState } from '../model/wash'

interface Props {
  sheet: ExposedSheet
  state: RinseState
  dip: Dip
  active: LiftRecord | null
  onDrag: (cx: number, cy: number) => void
  onDragEnd: () => void
}

/** 冲洗槽：槽、水线、纸和湿边都画在这里，纸可以直接拖动。 */
export function RinseTray({ sheet, state, dip, active, onDrag, onDragEnd }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const paper = useRef<HTMLCanvasElement | null>(null)
  const drag = useRef<{ pointer: number; dx: number; dy: number } | null>(null)

  useEffect(() => {
    const target = canvas.current
    if (!target) return
    const context = target.getContext('2d')!
    if (!paper.current) {
      paper.current = document.createElement('canvas')
      paper.current.width = sheet.width
      paper.current.height = sheet.height
    }
    const print = paper.current
    renderRinse(state, print, sheet)

    context.clearRect(0, 0, target.width, target.height)
    drawTub(context)
    context.save()
    context.translate(dip.cx, dip.cy)
    // 槽内坐标是顺时针 y 向下，纸面也用同一方向，所以旋转角取正的。
    context.rotate(dip.turn * Math.PI / 2)
    context.drawImage(print, -sheet.width / 2, -sheet.height / 2)
    context.restore()
    drawWater(context, dip.waterY)
    drawLabels(context, dip, sheet)

    if (active) {
      const top = paperToTray(0, 0, active.dip, sheet.width, sheet.height)
      const bottom = paperToTray(sheet.width, sheet.height, active.dip, sheet.width, sheet.height)
      context.save()
      context.setLineDash([6, 5])
      context.strokeStyle = active.kind === 'lift' ? '#9b4c31' : '#245168'
      context.lineWidth = 1.5
      context.strokeRect(
        Math.min(top.x, bottom.x), Math.min(top.y, bottom.y),
        Math.abs(bottom.x - top.x), Math.abs(bottom.y - top.y),
      )
      context.restore()
    }
  }, [state, dip, sheet, active])

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    return {
      x: (event.clientX - box.left) * traySize.width / box.width,
      y: (event.clientY - box.top) * traySize.height / box.height,
    }
  }

  return <canvas
    ref={canvas}
    className="rinse-tray"
    width={traySize.width}
    height={traySize.height}
    aria-label="冲洗槽：拖动纸以换一处入水"
    onPointerDown={event => {
      if (event.button !== 0) return
      const { x, y } = point(event)
      drag.current = { pointer: event.pointerId, dx: x - dip.cx, dy: y - dip.cy }
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event => {
      const active = drag.current
      if (active?.pointer !== event.pointerId) return
      const { x, y } = point(event)
      onDrag(x - active.dx, y - active.dy)
    }}
    onLostPointerCapture={() => {
      if (!drag.current) return
      drag.current = null
      onDragEnd()
    }}
  />
}

function drawTub(context: CanvasRenderingContext2D) {
  const { width, height, margin } = traySize
  context.fillStyle = '#ece9dc'
  context.fillRect(0, 0, width, height)
  context.strokeStyle = '#c9c7b6'
  context.lineWidth = 2
  context.strokeRect(margin, margin, width - margin * 2, height - margin * 2)
  context.strokeStyle = '#d8d6c9'
  context.lineWidth = 1
  for (let x = margin + 24; x < width - margin; x += 24) {
    context.beginPath(); context.moveTo(x, margin + 1); context.lineTo(x, height - margin - 1); context.stroke()
  }
  for (let y = margin + 24; y < height - margin; y += 24) {
    context.beginPath(); context.moveTo(margin + 1, y); context.lineTo(width - margin - 1, y); context.stroke()
  }
}

function drawWater(context: CanvasRenderingContext2D, waterY: number) {
  const { width, height, margin } = traySize
  const water = context.createLinearGradient(0, waterY, 0, height - margin)
  water.addColorStop(0, 'rgba(88, 142, 158, 0.16)')
  water.addColorStop(1, 'rgba(46, 96, 116, 0.3)')
  context.fillStyle = water
  context.fillRect(margin, waterY, width - margin * 2, height - margin - waterY)
  context.strokeStyle = 'rgba(60, 108, 126, 0.75)'
  context.lineWidth = 1.5
  context.beginPath()
  for (let x = margin; x <= width - margin; x += 6) {
    context.lineTo(x, waterY + Math.sin(x / 26) * 2.2)
  }
  context.stroke()
  context.fillStyle = 'rgba(255, 255, 255, 0.16)'
  for (let i = 0; i < 9; i++) {
    context.fillRect(margin + 20 + i * 52, waterY + 24 + (i % 3) * 46, 30, 2)
  }
}

function drawLabels(context: CanvasRenderingContext2D, dip: Dip, sheet: ExposedSheet) {
  const { width, margin } = traySize
  context.fillStyle = 'rgba(27, 41, 49, 0.6)'
  context.font = '13px ui-monospace, monospace'
  context.fillText('水线', margin + 8, dip.waterY - 9)
  context.fillText(`${sheet.height} px`, width - margin - 92, dip.waterY - 9)
}
