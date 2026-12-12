import { useState } from 'react'
import type { ContentIndex } from '../../core/content/contentIndex'
import type { GameState } from '../../core/state/gameState'
import { assetRegions, assetUrl } from '../../shared/assets/assetCatalog'
import { RECORDS } from '../../core/puzzles/radarRecovery'
import { investigationNotes } from '../../core/state/investigationNotes'

const details: Record<string, { text: string; image?: string; focus?: string }> = {
  ev03: { text: '검은 우산 · 횡단보도 앞', image: 'ev_front_base', focus: '60% 48%' },
  ev04: { text: '23:42:17.221 · 보행 허용 09초~21초' },
  ev05: { text: '충돌 1.79초 전 · “긴급 대응 중입니다.”', image: 'ev_cabin_base', focus: '70% 44%' },
  ev06: { text: '충돌 1.82초 전 · 긴급제동 요청 BR-884' },
  ev08: { text: '1.74초 전 약한 감속 → 0.46초 전 강한 감속' },
  ev10: { text: 'BR-884 수신 · 후방 위험 71/100, 허용 감속 −2.0' },
  ev11: { text: '후방 레이더 → 후방 위험 산출 → 제동 조정기' },
  ev12: { text: '후방 0~15m · 접근 차량 미관측', image: 'ev_rear_empty', focus: '50% 52%' },
  ev13: { text: 'NV-017 뒤 차로 · 교차 확인', image: 'ev_junction_wide', focus: '58% 23%' },
  ev14: { text: 'R-09 · 후방 4.7m · 카메라 두 곳과 불일치' },
  ev15: { text: '사고 11일 전 · 간헐적인 유령 객체 최초 경고' },
  ev17: { text: '전날 09:14 · 비가 오자 재발, 운행중지' },
  ev18: { text: '전날 09:31 · 수동 해제, 배차 가능' },
  ev19: { text: '전날 09:19 · “위험 내용 확인” 회신' },
  ev23: { text: '후속 의견 · 조건부 승인, 이행 근거 링크는 비어 있음' },
  ev25: { text: '설계 전제 · 결함 차량은 배차되지 않는다' },
  ev26: { text: '결함 센서 × 수동 해제 × 3.5 × 야간 강우 · 시험 제외' },
  ev29: { text: '중지 또는 3.4 복귀 권고 · 18:42 회의 확인 발언' },
  ev30: { text: '“추가 검증 전까지 현행 제한 운영을 유지하겠습니다.”' },
  ev36: { text: '06:45 사후 재분석 → 07:03 삭제 요청 → 07:10 승인' },
}

const responseSources: Record<string, string> = {
  b_s130_restored: 'ev03', b_s130_warning: 'ev05',
  b_s230_crosscheck: 'ev15', b_s230_restored: 'ev17',
  b_s210_crosscheck: 'ev10', b_s210_restored: 'ev11',
  b_s411_restored: 'ev26', b_s420_restored: 'ev25', b_s220_trace: 'ev10',
}

export function responseSource(id: string) {
  return responseSources[id]
}

export function hasPin(state: GameState, id: string) {
  if (!state.owns(id)) return false
  const marked: Record<string, string> = {
    ev04: 's110_signal', ev05: 's120_warning', ev23: 's411_approval', ev36: 's540_revision',
  }
  if (marked[id]) return !!state.getBranchValue(marked[id])
  if (id === 'ev03') return state.isTopicVisited('s110_frames_restored') || !!state.getBranchValue('s010_umbrella')
  if (id === 'ev08') return state.isPuzzleSolved('p05')
  if (id === 'ev26') return state.isPuzzleSolved('p14')
  if (id === 'ev29' || id === 'ev30') return state.hasRead(id)
  if (state.visitedTopics.some((topic) => responseSource(topic) === id)) return true
  return state.puzzleDrafts.some((draft) => draft.selectedEvidenceIds.includes(id))
}

export function Pin({ state, id }: { state: GameState; id: string }) {
  const detail = details[id]
  if (!detail || !hasPin(state, id)) return null
  return <span className="pin-text">표시한 근거 · {detail.text}</span>
}

const annotatedRegion: Record<string, string> = {
  ev_cabin_base: 'warning_display',
  ev_rear_empty: 'rear_lane',
  ev_junction_wide: 'rear_lane',
  ev_front_base: 'pedestrian',
}

export function ZoomFrame({ image, focus, label, marked = false }: { image: string; focus?: string; label: string; marked?: boolean }) {
  const [zoom, setZoom] = useState(false)
  const rect = marked && assetRegions(image).find(item => item.regionId === annotatedRegion[image])
  const origin = rect ? (rect.x + rect.width / 2) * 100 + '% ' + (rect.y + rect.height / 2) * 100 + '%' : focus
  return <button type="button" className="zoom-frame" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
    <span className="zoom-frame__picture" style={{ transformOrigin: origin }}>
      <img src={assetUrl(image) ?? undefined} alt={label} />
      {rect && <span className="zoom-frame__mark" aria-hidden="true" data-region={rect.regionId}
        style={{left: rect.x * 100 + '%', top: rect.y * 100 + '%', width: rect.width * 100 + '%', height: rect.height * 100 + '%'}}>
        {rect.regionId === 'warning_display' && '긴급 대응'}
      </span>}
    </span>
    <span>{zoom ? '전체 보기' : '해당 부분 확대'}</span>
  </button>
}

type EvidenceProps = { state: GameState; index: ContentIndex }

export function EvidenceDetail({ state, index, id }: EvidenceProps & { id: string }) {
  const source = index.evidenceDef(id)
  if (!source || !state.owns(id)) return null
  const detail = details[id]
  return <div className="case-record" data-record-source={id}>
    <Pin state={state} id={id} />
    {detail?.image && <ZoomFrame image={detail.image} focus={detail.focus} label={source.title}
      marked={hasPin(state, id) || (state.isPuzzleSolved('p07') && (id === 'ev12' || id === 'ev13'))} />}
    <p>{source.body}</p>
    {Object.values(RECORDS).filter(record => record.evidence === id && state.isTopicVisited(record.topic)).map(record =>
      <p key={record.topic} className="case-observation">복원한 {record.title} · {record.summary}</p>)}
    <small>{source.limits}</small>
  </div>
}

export function Sources({ state, index, ids }: EvidenceProps & { ids: readonly string[] }) {
  return <div className="case-sources">
    {ids.filter((id) => state.owns(id)).map((id) => {
      const source = index.evidenceDef(id)
      if (!source) return null
      return <details key={id}>
        <summary>{source.title}</summary>
        <EvidenceDetail state={state} index={index} id={id} />
      </details>
    })}
  </div>
}

export function InvestigationLog({ state, index }: EvidenceProps) {
  const notes = investigationNotes(state, index)
  if (!notes.length) return null
  return <section className="case-log">
    <h3>확인한 쟁점과 근거</h3>
    {notes.map(note => {
      const sources = note.ids.filter(id => state.owns(id))
      const text = <><strong>{note.title}</strong><span>{note.detail}</span></>
      if (!sources.length) return <p key={note.detail}>{text}</p>
      return <details key={note.detail}>
        <summary>{text}</summary>
        <div className="case-sources">
          <strong>{index.evidenceDef(sources[0])?.title}</strong>
          <EvidenceDetail state={state} index={index} id={sources[0]!} />
          <Sources state={state} index={index} ids={sources.slice(1)} />
        </div>
      </details>
    })}
  </section>
}

export function ReplyEvidence({ state, index }: { state: GameState; index: ContentIndex }) {
  const id = responseSource(state.branchResponseId)
  if (!id || !state.owns(id)) return null
  return <div className="reply-evidence" onClick={(event) => event.stopPropagation()}>
    <strong>{index.evidenceDef(id)?.title}</strong>
    <span>{details[id]?.text}</span>
  </div>
}
