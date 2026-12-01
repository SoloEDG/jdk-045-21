import { Copy, Download, History, LibraryBig, Plus, Trash2, Waves } from 'lucide-react'
import { useState } from 'react'
import type { ExposureRecipe, PrintRecord, RinseSnapshot } from '../../../shared/document'
import { ComparePrints } from './ComparePrints'

interface Props {
  prints: PrintRecord[]
  compared: PrintRecord[]
  ready: boolean
  locked: boolean
  error: string
  save: (title: string) => boolean
  remove: (id: string) => void
  compare: (id: string) => void
  restore: (recipe: ExposureRecipe, snapshot?: RinseSnapshot) => void
}

export function CollectionShelf({ prints, compared, ready, locked, error, save, remove, compare, restore }: Props) {
  const [open, setOpen] = useState<string | null>(null)
  const watching = prints.find(print => print.id === open)
  return <section className="collection" id="collection" aria-labelledby="collection-title">
    <div className="panel-heading">
      <span className="sequence">05</span><h2 id="collection-title">作品收藏</h2><LibraryBig size={17}/><span className="collection-count">{prints.length} 件</span>
      {ready && <form className="save-form" onSubmit={event => {
        event.preventDefault()
        const form = event.currentTarget
        if (save(String(new FormData(form).get('title') ?? ''))) form.reset()
      }}>
        <input aria-label="作品名称" name="title" placeholder="作品名称（可停在半途）" maxLength={36}/>
        <button type="submit" className="secondary"><Plus size={15}/>收藏现场</button>
      </form>}
    </div>
    {error && <p role="alert">{error}</p>}
    {prints.length === 0 ? <p className="empty-shelf">尚无纸样</p> : <div className="print-grid">
      {prints.map(print => <article key={print.id} className="print-card">
        <button type="button" aria-label={`对比${print.title}`} aria-pressed={compared.some(item => item.id === print.id)} className="pick-print" onClick={() => compare(print.id)}>
          <img src={print.image} alt="" />
          <strong>{print.title}</strong>
          <span>{print.recipe.seconds} s · {Math.round(print.recipe.intensity * 100)}%</span>
          {print.rinse && <span className="print-rinse"><Waves size={11}/>{Math.round(print.rinse.seconds * 10) / 10} s · {print.rinse.lifts.length} 次提拉</span>}
        </button>
        <div className="tool-actions">
          <button type="button" className="icon-button" aria-label={`复晒${print.title}`} title="用此版复晒" disabled={locked} onClick={() => restore(print.recipe)}><Copy size={15}/></button>
          <button type="button" className="icon-button" aria-label={`接着冲${print.title}`} title={print.rinse ? '从这个现场接着冲' : '没有存档的冲洗现场'} disabled={locked || !print.rinse} onClick={() => restore(print.recipe, print.rinse)}><Waves size={15}/></button>
          <button type="button" className="icon-button" aria-label={`回看${print.title}`} title="回看每次提拉" disabled={!print.rinse} aria-expanded={open === print.id} onClick={() => setOpen(open === print.id ? null : print.id)}><History size={15}/></button>
          <a className="icon-button" aria-label={`下载${print.title}`} title="下载 PNG" href={print.image} download={`${print.title}.png`}><Download size={15}/></a>
          <button type="button" className="icon-button" aria-label={`移除${print.title}`} title="移除纸样" onClick={() => remove(print.id)}><Trash2 size={15}/></button>
        </div>
      </article>)}
    </div>}
    {watching?.rinse && <section className="rinse-replay" aria-label={`${watching.title}的冲洗过程`}>
      <h3>冲洗过程 · {watching.title}</h3>
      <p>{watching.rinse.lifts.length} 次提拉 · 共 {watching.rinse.seconds.toFixed(1)} s · 单位蓄水 {watching.rinse.capacity.toFixed(2)} · 毛细 {watching.rinse.capillary}×</p>
      <ol>
        {watching.rinse.lifts.map(lift => <li key={lift.id}>
          <img src={lift.thumbnail} alt={`第${lift.order}次${lift.kind === 'dip' ? '入水' : '提纸'}时的纸面`}/>
          <span><strong>{lift.order}. {lift.kind === 'dip' ? '入水' : '提纸'} · 转 {lift.dip.turn * 90}° · 入水 {Math.round(lift.depth * 100)}%</strong>
            <span>{lift.seconds.toFixed(1)} s · 洗到 {Math.round(lift.washed * 100)}% · 湿边 {Math.round(lift.wet * 100)}%</span></span>
        </li>)}
      </ol>
    </section>}
    <ComparePrints prints={compared}/>
  </section>
}
