import { ArrowUpFromLine, Droplet, Pause, Play, RotateCw } from 'lucide-react'
import type { ExposedSheet, LiftRecord } from '../../../shared/document'
import type { RinseParams } from '../model/wash'
import { paramsRange } from '../model/wash'
import type { RinseState } from '../model/wash'

interface Props {
  sheet: ExposedSheet
  state: RinseState
  params: RinseParams
  depth: number
  lifted: boolean
  running: boolean
  seconds: number
  metrics: { coverage: number; mean: number; wet: number }
  lifts: LiftRecord[]
  active: LiftRecord | null
  /** 同版全浸的成品，用来核对最终蓝度。 */
  reference: string | null
  setParams: (params: RinseParams) => void
  dipIn: () => void
  setDepth: (depth: number) => void
  liftOut: () => void
  turn: () => void
  pause: () => void
  resume: () => void
  reset: () => void
  replay: (record: LiftRecord | null) => void
}

const kindLabel = { dip: '入水', lift: '提纸' } as const

/** 冲洗台控制：纸的姿态、水的参数、提拉记录。 */
export function RinseDesk(props: Props) {
  const { state, params, depth, lifted, running, seconds, metrics, lifts, active, reference, setParams, dipIn, setDepth, liftOut, turn, pause, resume, reset, replay } = props
  const percent = Math.round(metrics.mean * 100)
  return <section className="rinse-desk" aria-labelledby="rinse-title">
    <div className="panel-heading"><span className="sequence">04</span><h2 id="rinse-title">冲洗槽</h2><span className="rinse-clock">{seconds.toFixed(1)} s</span></div>

    <div className="rinse-readout">
      <div><span>已洗</span><strong>{percent}%</strong></div>
      <div><span>洗透</span><strong>{Math.round(metrics.coverage * 100)}%</strong></div>
      <div><span>湿边</span><strong>{Math.round(metrics.wet * 100)}%</strong></div>
    </div>
    <progress aria-label="冲洗进度" value={metrics.mean} max={1}/>

    <div className="dip-row">
      <div className={`depth-gauge ${lifted ? 'lifted' : ''}`}>
        <span className="depth-label">{lifted ? '已提出水面' : `入水 ${Math.round(depth * 100)}%`}</span>
        <div className="depth-track"><i style={{ height: `${lifted ? 0 : depth * 100}%` }}/></div>
      </div>
      <div className="dip-actions">
        {lifted
          ? <button type="button" className="primary" onClick={() => dipIn()}><Droplet size={15}/>放回水里</button>
          : <button type="button" className="secondary" onClick={liftOut}><ArrowUpFromLine size={15}/>提纸出水</button>}
        <button type="button" className="secondary" onClick={turn}><RotateCw size={15}/>转纸 90°</button>
        {running
          ? <button type="button" className="secondary" onClick={pause}><Pause size={15}/>暂停冲洗</button>
          : <button type="button" className="secondary" onClick={resume} disabled={metrics.coverage > 0.995}><Play size={15}/>继续冲洗</button>}
      </div>
    </div>

    <label className="range-row">
      <span>入水深度</span><output>{Math.round(depth * 100)}%</output>
      <input aria-label="入水深度" type="range" min={0} max={100} step={1}
        value={Math.round(depth * 100)} disabled={lifted}
        onChange={event => setDepth(Number(event.target.value) / 100)}/>
    </label>
    <label className="range-row">
      <span>单位蓄水量</span><output>{params.capacity.toFixed(2)}</output>
      <input aria-label="单位蓄水量" type="range" min={paramsRange.capacity.min} max={paramsRange.capacity.max} step={paramsRange.capacity.step}
        value={params.capacity} onChange={event => setParams({ ...params, capacity: Number(event.target.value) })}/>
    </label>
    <label className="range-row">
      <span>毛细速度</span><output>{params.capillary}×</output>
      <input aria-label="毛细速度" type="range" min={paramsRange.capillary.min} max={paramsRange.capillary.max} step={paramsRange.capillary.step}
        value={params.capillary} onChange={event => setParams({ ...params, capillary: Number(event.target.value) })}/>
    </label>

    <div className="lift-log">
      <div className="lift-head"><span>提拉记录</span><button type="button" className="link-button" onClick={reset}>重新冲洗</button></div>
      {lifts.length === 0
        ? <p className="lift-empty">把纸放进槽里，湿边和水线都会记在这里。</p>
        : <ol>
          {lifts.map(record => <li key={record.id}>
            <button type="button" aria-pressed={active?.id === record.id} onClick={() => replay(active?.id === record.id ? null : record)}>
              <img src={record.thumbnail} alt="" width={36} height={48}/>
              <span className="lift-meta">
                <strong>{record.order}. {kindLabel[record.kind]} · 转 {record.dip.turn * 90}°</strong>
                <span>{record.seconds.toFixed(1)} s · 洗到 {Math.round(record.washed * 100)}% · 湿边 {Math.round(record.wet * 100)}%</span>
              </span>
            </button>
          </li>)}
        </ol>}
    </div>
    {active && <figure className="lift-preview">
      <img src={active.thumbnail} alt={`${kindLabel[active.kind]}时纸面`}/>
      <figcaption>{kindLabel[active.kind]} · 第 {active.order} 次 · {active.seconds.toFixed(1)} s · 湿边 {Math.round(active.wet * 100)}%</figcaption>
    </figure>}
    <p className="rinse-note">{lifted ? '纸已离开水，湿边仍会往旁边走一段。' : running ? '水线处持续补水，毛细把水往干处带。' : '暂停后湿边仍留在纸上，按继续接着冲。'}</p>
    <div className="reference-row">
      {reference && <img src={reference} alt="同版全浸成品样" width={54} height={72}/>}
      <p><strong>同版全浸样</strong><span>同一块印相版、同一曝光，整张泡透后的蓝度。用它核对还差多少。</span></p>
    </div>
    <p className="rinse-water" aria-label="用水记录">累计补水 {Math.round(state.drawn)} · 纤维耗水 {Math.round(state.spent)}</p>
  </section>
}
