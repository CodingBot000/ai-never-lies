import { useEffect, useMemo, useState } from 'react'
import type { GameSessionApi } from '../../app/useGameSession'
import type { EvidenceDefinitionDto } from '../../core/content/dto'
import { RECORDS } from '../../core/puzzles/radarRecovery'
import { EvidenceImage } from '../../shared/assets/EvidenceImage'
import { assetRegions } from '../../shared/assets/assetCatalog'
import { overlaysForEvidence } from '../../shared/assets/evidenceOverlays'
import { Pin, ZoomFrame } from '../investigation/EvidenceTrail'
import { question } from '../investigation/questions'
import { Modal } from '../../shared/components/Modal'
import './evidence.css'

interface EvidencePanelProps {
  api: GameSessionApi
  onClose: () => void
}

const KIND_TABS = ['all', 'document', 'video', 'log', 'personal'] as const

const KIND_LABEL: Record<string, string> = {
  all: 'ui.filter_all',
  document: 'ui.evidence_kind_document',
  video: 'ui.evidence_kind_video',
  log: 'ui.evidence_kind_log',
  personal: 'ui.evidence_kind_personal',
}

export function EvidencePanel({ api, onClose }: EvidencePanelProps) {
  const { session, index, run } = api
  const [filter, setFilter] = useState<(typeof KIND_TABS)[number]>('all')
  const [selectedId, setSelectedId] = useState<string>('')
  const [tab, setTab] = useState<'summary' | 'original'>('summary')
  const state = session?.state

  const owned = useMemo(() => {
    if (!state || !index) return []
    return state.ownedEvidence
      .map((id) => index.evidenceDef(id))
      .filter((item): item is EvidenceDefinitionDto => item !== null)
      .filter((item) => filter === 'all' || item.kind === filter)
  }, [state, index, filter, api.revision])

  const selected = owned.find((evidence) => evidence.id === selectedId) ?? owned[0] ?? null

  // 상세가 실제로 표시된 증거는 열람으로 기록한다(자동 표시 포함).
  useEffect(() => {
    if (selected && state && !state.hasRead(selected.id)) {
      run('OpenEvidence', { targetId: selected.id })
    }
  }, [selected?.id, run, state])

  if (!session || !index || !state) return null

  const attachments = Object.values(RECORDS).filter((record) => state.isTopicVisited(record.topic))
  const attachment = attachments.find((record) => record.evidence === selected?.id)
  const selectEvidence = (evidence: EvidenceDefinitionDto): void => {
    setSelectedId(evidence.id)
    setTab('summary')
    if (!state.hasRead(evidence.id)) {
      run('OpenEvidence', { targetId: evidence.id })
    }
  }

  return (
    <Modal title={index.ui('ui.evidence_book')} onClose={onClose} wide>
      <div className="anl-evidence">
        <div className="anl-evidence__list">
          <p className="anl-evidence__meta">{index.ui('ui.evidence_owned_only')}</p>
          <div className="anl-evidence__filters" role="group" aria-label="증거 종류">
            {KIND_TABS.map((kind) => (
              <button
                key={kind}
                type="button"
                className={`anl-tab${filter === kind ? ' anl-tab--active' : ''}`}
                onClick={() => setFilter(kind)}
              >
                {index.ui(KIND_LABEL[kind] ?? kind)}
              </button>
            ))}
          </div>
          {owned.length === 0 ? <p>{index.ui('ui.evidence_none')}</p> : null}
          <ul className="anl-evidence__items">
            {owned.map((evidence) => (
              <li key={evidence.id}>
                <button
                  type="button"
                  className={`anl-evidence__item${selected?.id === evidence.id ? ' anl-evidence__item--active' : ''}`}
                  data-evidence-id={evidence.id}
                  onClick={() => selectEvidence(evidence)}
                >
                  <span>{evidence.title}{attachments.some((record) => record.evidence === evidence.id) ? ' · 복원 기록 첨부' : ''}</span>
                  <span className="anl-evidence__item-tags">
                    {!state.hasRead(evidence.id) ? <em>{index.ui('ui.evidence_unread')}</em> : null}
                    {evidence.kind === 'video' ? <span>{index.ui('ui.evidence_kind_video')}</span> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="anl-evidence__detail">
          {selected ? (
            <>
              <h3 className="anl-evidence__title">{selected.title}</h3>
              <Pin state={state} id={selected.id} />
              {attachment ? (
                <div className="rear-camera__finding">
                  <strong>복원한 {attachment.title}</strong>
                  <p>{attachment.summary}</p>
                  {selected.id === 'ev03' && <ZoomFrame image={attachment.image} label={attachment.title} marked />}
                </div>
              ) : null}
              <div className="anl-evidence__tabs" role="group" aria-label="보기 전환">
                <button
                  type="button"
                  className={`anl-tab${tab === 'summary' ? ' anl-tab--active' : ''}`}
                  onClick={() => setTab('summary')}
                >
                  {index.ui('ui.evidence_summary')}
                </button>
                <button
                  type="button"
                  className={`anl-tab${tab === 'original' ? ' anl-tab--active' : ''}`}
                  onClick={() => setTab('original')}
                >
                  {index.ui('ui.evidence_original')}
                </button>
              </div>
              {selected.imageAssetId ? (
                <div className="anl-evidence__image">
                  <EvidenceImage
                    assetId={selected.imageAssetId}
                    alt={selected.title}
                    regions={assetRegions(selected.imageAssetId)}
                    showRegions={false}
                    overlays={overlaysForEvidence(selected.id)}
                  />
                  {assetRegions(selected.imageAssetId).length > 0 ? (
                    <p className="anl-evidence__note">{index.ui('ui.frames_note')}</p>
                  ) : null}
                </div>
              ) : null}
              {selected.id === 'ev35' ? (
                <div className="anl-evidence__image">
                  <p className="anl-evidence__meta">메시지</p>
                  <EvidenceImage
                    assetId="ev_phone_base"
                    alt="임도현의 마지막 메시지"
                    regions={assetRegions('ev_phone_base')}
                    overlays={overlaysForEvidence('ev35_message')}
                    showRegions={false}
                  />
                </div>
              ) : null}
              <dl className="anl-evidence__facts">
                <dt>{index.ui('ui.evidence_source')}</dt>
                <dd>{selected.source}</dd>
                {tab === 'original' ? (
                  <>
                    <dt>{index.ui('ui.evidence_original')}</dt>
                    <dd className="anl-evidence__body">{selected.body}</dd>
                  </>
                ) : (
                  <>
                    <dt>{index.ui('ui.evidence_proves')}</dt>
                    <dd>{selected.proves}</dd>
                  </>
                )}
                <dt>{index.ui('ui.evidence_limits')}</dt>
                <dd>{selected.limits}</dd>
              </dl>
              <p className="anl-evidence__meta">
                {state.hasRead(selected.id) ? index.ui('ui.evidence_read') : index.ui('ui.evidence_unread')}
                {index.hasScene(selected.firstSceneId) && <> · 관련 조사　{question(selected.firstSceneId, state)}</>}
              </p>
            </>
          ) : (
            <p>{index.ui('ui.evidence_none')}</p>
          )}
        </div>
      </div>
    </Modal>
  )
}
