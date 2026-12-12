import { useEffect, useRef, useState } from 'react'
import type { GameSessionApi } from '../../app/useGameSession'
import {
  adjacent, GRID_SIZE, type RecoveryRecord, recoveryHint, swapBlocks,
} from '../../core/puzzles/radarRecovery'
import { assetUrl } from '../../shared/assets/assetCatalog'
import type { MatrixRowDto } from '../../core/content/dto'
import { Modal } from '../../shared/components/Modal'
import './radar-recovery.css'

function SymbolIcon({ code }: { code: string }) {
  return <span aria-hidden="true" className={`radar-symbol radar-symbol--${code}`} />
}

function location(i: number) {
  return `${Math.floor(i / GRID_SIZE) + 1}행 ${i % GRID_SIZE + 1}열`
}

function TrialIndex({ rows, restored }: { rows: MatrixRowDto[]; restored: string }) {
  const matches = rows.filter(row =>
    (!restored.includes('r') || (row.sensor === 'faulty_sensor' && row.overrideState === 'manual_override')) &&
    (!restored.includes('t') || (row.version === 'supervisor_3_5' && row.condition === 'rain_night')) &&
    (!restored.includes('s') || row.verification === 'excluded'))
  return <div className="recovery-index">
    <span>색인에서 찾은 행 · {matches.length} / {rows.length}</span>
    <div aria-label="일치하는 시험표 행">
      {rows.map((row, i) => <span key={row.index} data-match={matches.includes(row)}>{i + 1}</span>)}
    </div>
    {restored.length === 3 && <p>시험 대상에서 제외된 행입니다. 시험 결과는 없습니다.</p>}
  </div>
}

export function RecordRecovery({ api, record }: { api: GameSessionApi; record: RecoveryRecord }) {
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<number | null>(null)
  const [hint, setHint] = useState<readonly number[]>([])
  const [message, setMessage] = useState('')
  const [clearing, setClearing] = useState<ReturnType<typeof swapBlocks>>(null)
  const pointer = useRef<{ x: number; y: number; id: number } | null>(null)
  const dragged = useRef(false)
  const state = api.session!.state
  const draft = state.getDraft(record.puzzle, false)
  const grid = draft?.radarGrid ?? record.grid
  const restored = draft?.radarFields ?? ''
  const done = state.isTopicVisited(record.topic)
  const finished = done && !clearing
  const progress = `${restored.length} / ${record.fields.length}`

  useEffect(() => {
    if (!clearing) return
    const timer = window.setTimeout(() => setClearing(null), 300)
    return () => window.clearTimeout(timer)
  }, [clearing])

  function exchange(a: number, b: number) {
    if (clearing || done) return
    setSelected(null)
    setHint([])
    const result = api.run('SwapRadarBlocks', { targetId: String(a), numeric: b })
    setMessage(result?.message ?? '')
    if (result?.status === 'Accepted' && document.documentElement.dataset.reducedMotion !== 'true') {
      setClearing(swapBlocks(grid, a, b))
    }
  }

  function select(i: number) {
    if (clearing || done) return
    if (selected !== null && adjacent(selected, i)) {
      exchange(selected, i)
    } else {
      setSelected(i === selected ? null : i)
      setMessage(i === selected ? '' : '바로 옆이나 위아래의 블록을 고르세요.')
    }
  }

  function showHint() {
    const pair = recoveryHint(grid, restored)
    if (!pair) return
    setSelected(null)
    setHint(pair)
    setMessage(`${location(pair[0])}과 ${location(pair[1])}의 블록을 바꿔 보세요.`)
  }

  return (
    <>
      <article className="radar-file" data-restored={done}>
        <img src={assetUrl(record.image) ?? undefined} alt="" />
        <div>
          <h2>{done ? '복원한' : '손상된'} {record.title}</h2>
          <p>{done ? record.summary : record.description}</p>
          {!done && (
            <button className="anl-button recovery-start" type="button" onClick={() => {
              if (!restored && record.scene === 's110') showHint()
              setOpen(true)
            }}>
              {restored ? `복원 이어하기 · ${progress}` : '블록 맞춰 기록 복원하기'}
            </button>
          )}
        </div>
      </article>
      {open && (
        <Modal reference={record.source.split(' · ')[0]} title={record.title + (finished ? ' 복원 완료' : ' 복원')} wide onClose={() => {
          setSelected(null)
          setHint([])
          setMessage('')
          setOpen(false)
        }}>
          <div className="radar-recovery" data-record={record.scene} data-progress={restored.length}>
            {finished ? (
              <img className="radar-recovery__device" src={assetUrl(record.image) ?? undefined} alt={record.source} />
            ) : (
              <div className="radar-grid" role="group" aria-label={record.title + ' 블록'} aria-busy={!!clearing}>
                {[...(clearing?.grid ?? grid)].map((code, i) => (
                  <button key={i} type="button" className="radar-block" data-symbol={code}
                    data-hint={hint.includes(i)} data-clearing={clearing?.cells.includes(i)}
                    aria-label={`${location(i)} ${record.fields.find((field) => field.key === code)?.symbol}`}
                    aria-pressed={selected === i}
                    onClick={(event) => {
                      if (!dragged.current || event.detail === 0) select(i)
                    }}
                    onPointerDown={(event) => {
                      if (!event.isPrimary || event.button !== 0) return
                      dragged.current = false
                      pointer.current = { x: event.clientX, y: event.clientY, id: event.pointerId }
                      event.currentTarget.setPointerCapture(event.pointerId)
                    }}
                    onPointerCancel={() => { pointer.current = null }}
                    onPointerUp={(event) => {
                      const start = pointer.current
                      if (start?.id !== event.pointerId) return
                      pointer.current = null
                      const dx = event.clientX - start.x
                      const dy = event.clientY - start.y
                      if (Math.max(Math.abs(dx), Math.abs(dy)) < event.currentTarget.clientWidth * 0.35) return
                      dragged.current = true
                      const target = i + (Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * GRID_SIZE)
                      if (target >= 0 && target < grid.length && adjacent(i, target)) exchange(i, target)
                    }}
                    onKeyDown={(event) => {
                      const deltas: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -GRID_SIZE, ArrowDown: GRID_SIZE }
                      const delta = deltas[event.key]
                      if (!delta) return
                      event.preventDefault()
                      const target = i + delta
                      if (adjacent(i, target)) {
                        const cell = event.currentTarget.parentElement?.children[target]
                        if (cell instanceof HTMLElement) cell.focus()
                      }
                    }}>
                    <SymbolIcon code={code} />
                  </button>
                ))}
              </div>
            )}
            <div className="radar-readout">
              <div className="radar-readout__source">
                <strong>{record.source}</strong>
                <span>복원 {progress}</span>
              </div>
              {!finished && <p>이웃한 두 블록을 눌러 자리를 바꾸세요. 같은 모양을 가로나 세로로 3개 맞추면 해당 항목이 복원돼요.</p>}
              {record.scene === 's110' && !finished && (
                <div className="recovery-film" aria-label="전방 영상 장면 목록">
                  {record.fields.map(({ key, label }) =>
                    <div key={key} data-ready={restored.includes(key)} data-field={key}>
                      <img src={assetUrl(key === 'r' ? 'ev_vehicle_side' : record.image) ?? undefined} alt="" />
                      <span>{label} · {restored.includes(key) ? '확인' : '손상'}</span>
                    </div>)}
                </div>
              )}
              {record.scene === 's430' && api.index && <TrialIndex rows={api.index.matrix.rows} restored={restored} />}
              <dl>
                {record.fields.map(({ key, label, value }) => (
                  <div key={key} data-symbol={key} data-recovered={restored.includes(key)}>
                    <dt><SymbolIcon code={key} />{label}</dt>
                    <dd>{restored.includes(key) ? value : '손상'}</dd>
                  </div>
                ))}
              </dl>
              {finished ? (
                <>
                  <p role="status">{record.summary} 다음 면담에서 제시할 수 있어요.</p>
                  <button type="button" className="anl-button anl-button--primary" onClick={() => setOpen(false)}>면담 선택하기</button>
                </>
              ) : (
                <div className="radar-readout__help">
                  <p role="status">{message || '세 종류의 모양을 한 번씩 맞춰 보세요.'}</p>
                  <button type="button" className="anl-button" disabled={!!clearing} onClick={showHint}>힌트</button>
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
