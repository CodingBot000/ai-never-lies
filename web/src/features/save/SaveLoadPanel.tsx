import { useState } from 'react'
import type { GameSessionApi } from '../../app/useGameSession'
import { Modal } from '../../shared/components/Modal'
import type { LoadOutcome } from '../../shared/save/saveService'
import { sceneLabel } from '../../shared/i18n/sceneLabels'
import { destinations } from '../investigation/questions'

interface SaveLoadPanelProps {
  api: GameSessionApi
  onClose: () => void
  onMessage: (message: string) => void
}

const SLOT_IDS = ['autosave', 'slot_01', 'slot_02', 'slot_03'] as const

function slotLabel(id: string): string {
  return id === 'autosave' ? '자동 저장' : '수동 저장 ' + Number(id.slice(-2))
}

const OUTCOME_MESSAGE: Record<LoadOutcome, string> = {
  Ok: '',
  Missing: '',
  Corrupt: 'ui.save_corrupt',
  Incompatible: 'ui.save_incompatible',
  UnknownIds: 'ui.save_unknown_id',
}

export function SaveLoadPanel({ api, onClose, onMessage }: SaveLoadPanelProps) {
  const { session, index } = api
  const [outcome, setOutcome] = useState<LoadOutcome | null>(null)
  const [selected, setSelected] = useState<string>('slot_01')
  const [message, setMessage] = useState('')
  if (!session || !index) return null

  const save = (slot: string): void => {
    if (!session.canSaveProgress) return
    if (session.saves.exists(slot) && !window.confirm(index.ui('ui.overwrite_confirm'))) return
    const ok = session.saveManual(slot)
    setSelected(slot)
    setOutcome(null)
    api.refresh()
    setMessage(ok ? slotLabel(slot) + '에 저장했습니다.' : index.ui('ui.save_failed'))
  }

  const load = (slot: string): void => {
    setMessage('')
    setSelected(slot)
    const result = session.loadGame(slot)
    setOutcome(result.outcome)
    if (result.loaded) {
      onMessage(index.ui('ui.load_success'))
      api.refresh()
      onClose()
      return
    }
    if (result.outcome === 'UnknownIds') {
      onMessage(index.ui('ui.save_unknown_id'))
    }
  }

  return (
    <Modal title={index.ui('ui.save_slot')} onClose={onClose}>
      <ul className="anl-save-list">
        {SLOT_IDS.map((slot) => {
          const { snapshot, recovered, outcome: slotState } = session.saves.load(slot)
          const scene = snapshot?.currentSceneId
          const sceneName = scene && index.hasScene(scene) ?
            destinations[scene] ?? (scene === 's440' ? '차량 배포 이력' : sceneLabel(scene)) : ''
          const savedAt = snapshot?.savedAtUtc ?? session.saves.readSlotTimestamp(slot)
          const active = selected === slot
          return (
            <li key={slot} className={`anl-save-slot${active ? ' anl-save-slot--active' : ''}`}>
              <button type="button" className="anl-save-slot__select" onClick={() => {
                setSelected(slot)
                setOutcome(null)
                setMessage('')
              }}>
                <strong>{slotLabel(slot)}</strong>
                {sceneName && <span>{sceneName} · 퍼즐 {snapshot?.solvedPuzzleIds?.length ?? 0}/{index.puzzles.size}</span>}
                {recovered && <span>백업에서 이어하기</span>}
                {slotState !== 'Missing' && slotState !== 'Ok' && <span>{index.ui(OUTCOME_MESSAGE[slotState])}</span>}
                {savedAt ? <span>{index.ui('ui.saved_at')} {formatTimestamp(savedAt)}</span> :
                  slotState === 'Missing' && <span>{index.ui('ui.empty_slot')}</span>}
              </button>
              <span className="anl-save-slot__actions">
                {session.canSaveProgress && <button type="button" className="anl-button anl-button--small" onClick={() => save(slot)}>
                  {index.ui('ui.save')}
                </button>}
                <button
                  type="button"
                  className="anl-button anl-button--small"
                  disabled={!session.saves.exists(slot)}
                  onClick={() => load(slot)}
                >
                  {index.ui('ui.load')}
                </button>
              </span>
            </li>
          )
        })}
      </ul>
      {message && <p role="status">{message}</p>}
      {outcome && outcome !== 'Ok' && outcome !== 'Missing' ? (
        <div className="anl-save-warning" role="alert">
          <p>{index.ui(OUTCOME_MESSAGE[outcome] ?? 'ui.save_failed')}</p>
          {outcome === 'Corrupt' ? (
            <button
              type="button"
              className="anl-button anl-button--small"
              onClick={() => {
                const restored = session.saves.restoreBackup(selected)
                onMessage(restored ? index.ui('ui.load_success') : index.ui('ui.save_failed'))
              }}
            >
              {index.ui('ui.save_restore_backup')}
            </button>
          ) : null}
        </div>
      ) : null}
    </Modal>
  )
}

function formatTimestamp(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('ko-KR')
}
