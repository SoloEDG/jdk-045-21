import { useEffect, useMemo, useRef, useState } from 'react'
import { Aperture, FlaskConical, Frame, Layers3, LibraryBig, Waves } from 'lucide-react'
import { MaterialShelf } from '../features/materials'
import { LayoutControls, PaperCanvas } from '../features/layout'
import { ExposureDesk } from '../features/exposure'
import { DevelopedCanvas, RinseDesk, RinseTray } from '../features/rinse'
import { CollectionShelf } from '../features/collection'
import { paperSize } from '../shared/paper'
import type { LiftRecord } from '../shared/document'
import { useDarkroom } from './useDarkroom'

type View = 'layout' | 'print' | 'tray'

export function App() {
  const room = useDarkroom()
  const [view, setView] = useState<View>('layout')
  const [active, setActive] = useState<LiftRecord | null>(null)
  const sheet = room.sheet
  const showing = room.showPrint && sheet
  const format = paperSize(showing ? showing.plate.format : room.plate.format)
  const rinse = room.rinse
  // 同版全浸样只随纸样变；每帧冲洗不该重画它。
  const reference = useMemo(() => (sheet && room.reference ? room.reference() : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sheet])
  const finished = Boolean(rinse.state) && rinse.metrics.coverage > 0.995
  const status = room.exposure.timer.phase === 'running' ? '曝光中'
    : room.exposure.timer.phase === 'paused' ? '曝光已暂停'
    : rinse.running ? (rinse.lifted ? '湿边发展中' : '冲洗中')
    : showing ? finished ? '已显影' : '待冲洗' : '排版中'

  const previous = useRef<typeof sheet>(null)
  useEffect(() => {
    // 只有「从无到有」才自动切视图；从收藏取回现场时保留调用方指定的视图。
    if (!sheet) setView('layout')
    else if (!previous.current) setView('print')
    previous.current = sheet
  }, [sheet])

  useEffect(() => {
    if (active && !rinse.lifts.some(record => record.id === active.id)) setActive(null)
  }, [rinse.lifts, active])

  return <>
    <header className="masthead">
      <div className="brand"><Aperture size={26}/><span>日光印相室</span></div>
      <nav aria-label="工作区"><a href="#workbench" className="on"><Frame size={15}/>印相台</a><a href="#collection"><LibraryBig size={15}/>作品册</a></nav>
      <span className="lab-label"><FlaskConical size={15}/> CYANOTYPE STUDIO</span>
    </header>
    <main>
      <div className="work-title" id="workbench">
        <h1>蓝晒暗房</h1><span className="status" role="status">{status}</span>
      </div>
      <div className="workbench">
        <MaterialShelf add={room.add} disabled={room.locked || rinse.running}/>
        <section className="paper-station" aria-labelledby="paper-title">
          <div className="panel-heading"><span className="sequence">02</span><h2 id="paper-title">感光纸</h2><span className="paper-size">{format.millimeters}</span></div>
          <div className="view-tabs" aria-label="纸样视图">
            <button aria-pressed={view === 'layout'} onClick={() => setView('layout')}><Layers3 size={14}/>布局</button>
            <button aria-pressed={view === 'print'} disabled={!sheet} onClick={() => setView('print')}><FlaskConical size={14}/>显影</button>
            <button aria-pressed={view === 'tray'} disabled={!sheet || !rinse.state} onClick={() => setView('tray')}><Waves size={14}/>冲洗槽</button>
          </div>
          <div className={`paper-bed ${view === 'tray' ? 'tray-bed' : ''}`}>
            {view === 'tray' && sheet && rinse.state
              ? <RinseTray sheet={sheet} state={rinse.state} dip={rinse.dip} active={active} onDrag={rinse.drag} onDragEnd={rinse.endDrag}/>
              : <div className={`paper-border ${format.label === '横幅' ? 'wide' : ''}`}>
                {view === 'print' && sheet
                  ? <DevelopedCanvas sheet={sheet} state={rinse.state} finished={finished}/>
                  : <PaperCanvas plate={room.plate} selected={room.selected} locked={room.locked} select={room.select} edit={room.edit}/>}
              </div>}
          </div>
          <div className="paper-caption">
            <span>{format.label} · {(view === 'layout' ? room.plate : sheet?.plate ?? room.plate).objects.length} 个物件</span>
            <span>{view === 'tray' ? `转 ${rinse.dip.turn * 90}° · ${rinse.lifted ? '提出水面' : `入水 ${Math.round(rinse.depth * 100)}%`}` : view === 'print' && sheet ? '蓝晒纸样' : '接触印相版'}</span>
          </div>
        </section>
        <aside className="bench-controls" aria-label="暗房控制">
          <ExposureDesk seconds={room.seconds} intensity={room.intensity} timer={room.exposure.timer} locked={room.locked || rinse.running}
            setSeconds={room.setSeconds} setIntensity={room.setIntensity} start={room.expose} pause={room.exposure.pause} resume={room.exposure.resume}/>
          {sheet && rinse.state
            ? <RinseDesk sheet={sheet} state={rinse.state} params={rinse.params} depth={rinse.depth} lifted={rinse.lifted}
              running={rinse.running} seconds={rinse.seconds} metrics={rinse.metrics} lifts={rinse.lifts} active={active}
              setParams={rinse.setParams} dipIn={rinse.dipIn} setDepth={rinse.setDepth} liftOut={rinse.liftOut} turn={rinse.turn}
              pause={rinse.pause} resume={rinse.continueRinse} reset={rinse.reset} reference={reference}
              replay={record => {
                setActive(record)
                if (record) setView('tray')
              }}/>
            : <section className="rinse-desk rinse-idle" aria-labelledby="rinse-title">
              <div className="panel-heading"><span className="sequence">04</span><h2 id="rinse-title">冲洗槽</h2></div>
              <p>先曝光一张纸样，再放进槽里冲洗。</p>
            </section>}
          <div className="layout-section">
            <h2>纸面设置</h2>
            <LayoutControls plate={room.plate} selected={room.selected} locked={room.locked || rinse.running} select={id => {
              room.select(id || null)
              setView('layout')
            }} format={format => {
              room.format(format)
              setView('layout')
            }} change={room.edit} reorder={room.reorder} remove={room.remove}/>
          </div>
        </aside>
        <CollectionShelf prints={room.collection.prints} compared={room.collection.compared} ready={Boolean(rinse.state)} locked={room.active}
          error={room.collection.error} save={room.save} remove={room.collection.remove} compare={room.collection.compare}
          restore={(recipe, snapshot) => {
            room.restore(recipe, snapshot)
            setView(snapshot ? 'tray' : 'print')
          }}/>
      </div>
    </main>
  </>
}
