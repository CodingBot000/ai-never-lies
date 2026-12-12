import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AppSettings } from './settings'
import type { GameSessionApi } from './useGameSession'
import type { PressLineDto, ProgressSnapshot, SceneDefinitionDto } from '../core/content/dto'
import { Phases } from '../core/state/gameState'
import { InvestigationLog } from '../features/investigation/EvidenceTrail'
import { assetUrl } from '../shared/assets/assetCatalog'
import { formatContentText } from '../shared/i18n/contentText'
import { Modal } from '../shared/components/Modal'
import { isEditableTarget } from '../shared/keyboard/isEditableTarget'
import { ArchiveScreen } from '../features/archive/ArchiveScreen'
import { DialogueLayer } from '../features/dialogue/DialogueLayer'
import { lastPortraitBefore, resolveCurrentLine, sceneLines } from '../features/dialogue/dialogueModel'
import { EvidencePanel } from '../features/evidence/EvidencePanel'
import { HintPanel } from '../features/hints/HintPanel'
import { HubScreen } from '../features/hub/HubScreen'
import { PuzzleHost } from '../features/puzzles/PuzzleHost'
import { SceneInvestigation, Notebook } from '../features/investigation/SceneInvestigation'
import { IncidentReplay, ReplayTrace } from '../features/investigation/IncidentReplay'
import { question } from '../features/investigation/questions'
import { RearCameraLeads } from '../features/rearCamera/RearCameraInvestigation'
import { SaveLoadPanel } from '../features/save/SaveLoadPanel'
import { SettingsPanel } from '../features/settings/SettingsPanel'
import { TitleScreen } from '../features/title/TitleScreen'
import type { ModalKind, ScreenProps } from '../features/types'
import { DevPanel } from '../dev/DevPanel'
import { testToolsEnabled } from './env'
import './shell.css'

const locationNames: Record<string,string> = {
  s000:'사건 안내', s010:'귀갓길', s020:'사건 인수', s100:'첫 조사', s110:'사고 현장',
  s120:'승객 면담', s130:'회사 면담', s140:'기록 대조', s150:'첫 공개심리', s160:'제동 분석',
  s170:'추가 조사', s200:'차량 조사', s210:'제동 기록', s220:'후방 영상 대조', s230:'정비 이력',
  s240:'배차 기록', s300:'운영 조사', s310:'운영팀 면담', s320:'운행 통계', s330:'보충 진술',
  s340:'중간 검토', s400:'개발 조사', s410:'버전 비교', s411:'승인 이력', s420:'설계 문서',
  s430:'시험 기록', s440:'출시 점검', s450:'위험 보고', s460:'검증 계획', s500:'심리 준비',
  s510:'대조 시험', s520:'보충 면담', s530:'유족 면담', s540:'발표 이력', s550:'쟁점 정리',
  s600:'최종 공개심리', s610:'인과관계', s620:'운영 결정', s630:'발표 경위', s640:'최종 보고서',
  s650:'사고 재현', s700:'심리 종료', s710:'사건 기록',
}

interface GameShellProps {
  api: GameSessionApi
  portrait: boolean
  settings: AppSettings
  onSettingsChange: (patch: Partial<AppSettings>) => void
}

export function GameShell({ api, portrait, settings, onSettingsChange }: GameShellProps) {
  const { session, index, run } = api
  const [modal, setModal] = useState<ModalKind | null>(null)
  const [transient, setTransient] = useState<PressLineDto[]>([])
  const [feedback, setFeedback] = useState('')
  const [review, setReview] = useState<'umbrella' | 'replay' | null>(null)
  const [goalOpen, setGoalOpen] = useState(false)
  const [archiveSnapshot, setArchiveSnapshot] = useState<ProgressSnapshot | null>(null)
  const [log, setLog] = useState<{ speaker: string; text: string }[]>([])
  const [lastSaveMessage, setLastSaveMessage] = useState('')
  const [notice, setNotice] = useState('')
  const result = api.lastResult
  useEffect(() => {
    const kind = result?.reasonCode
    const message = result?.changed && kind === 'observation_marked' ? '수첩에 표시했습니다.' :
      result?.changed && kind === 'radar_restored' ? '복원한 자료로 추가 질문을 할 수 있습니다.' : ''
    setNotice(message)
    if (!message) return
    const timer = window.setTimeout(() => setNotice(''), 2000)
    return () => window.clearTimeout(timer)
  }, [result])

  useEffect(() => {
    if (!lastSaveMessage) return
    const timer = window.setTimeout(() => setLastSaveMessage(''), 2400)
    return () => window.clearTimeout(timer)
  }, [lastSaveMessage])

  const state = session?.state
  const scene = state && index ? index.scene(state.currentSceneId) : null

  const currentLine = useMemo(() => {
    if (!state || !index) return null
    return resolveCurrentLine(state, index, transient)
  }, [state, index, transient, api.revision])

  useEffect(() => {
    if (!currentLine || currentLine.transient || !currentLine.text) return
    setLog((previous) => {
      const last = previous[previous.length - 1]
      if (last && last.text === currentLine.text && last.speaker === currentLine.speaker) return previous
      return [...previous, { speaker: currentLine.speaker, text: currentLine.text }]
    })
  }, [currentLine?.text, currentLine?.speaker, currentLine?.transient])

  const inDialogue =
    state?.phase === Phases.PreDialogue || state?.phase === Phases.PostDialogue ||
    state?.phase === Phases.BranchChoice || state?.phase === Phases.BranchDialogue
  const showTitle = !state?.currentSceneId || (scene?.screenType === 'title' && !inDialogue)
  const showTransition = !!scene && !['title', 'hub', 'case_archive'].includes(scene.screenType) &&
    state?.phase !== Phases.Interaction && state?.phase !== Phases.HubActive && !inDialogue

  useEffect(() => {
    setFeedback('')
    setTransient([])
    setLog([])
    setGoalOpen(false)
    setReview(null)
  }, [state])

  useEffect(() => {
    setFeedback('')
    setGoalOpen(false)
  }, [state?.currentSceneId])

  const pushTransient = useCallback((lines: PressLineDto[]) => {
    if (lines.length > 0) setTransient((previous) => [...previous, ...lines])
  }, [])

  const handleFeedback = useCallback((message: string) => {
    setFeedback(message)
  }, [])

  const screenProps: ScreenProps = {
    api,
    onTransient: pushTransient,
    openModal: setModal,
    feedback: handleFeedback,
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (portrait) return
      if (isEditableTarget(event.target) || review || document.querySelector('[role="dialog"]') && !modal) return
      if (event.key === 'Escape') {
        if (modal) {
          setModal(null)
        } else {
          setModal('menu')
        }
        return
      }
      if (event.key === ' ' && !modal && inDialogue && !(event.target instanceof HTMLElement && event.target.closest('.case-controls, .case-sources, .case-review-button'))) {
        event.preventDefault()
        if (transient.length > 0) setTransient((previous) => previous.slice(1))
        else run('AdvanceDialogue')
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [portrait, modal, review, inDialogue, transient.length, run])

  if (!session || !index || !state) return null
  const completedSave = showTitle ? session.saves.latestCompletedEpisode() : null

  const blackout = state.phase === Phases.PreDialogue && state.dialogueCursor === 5 &&
    (scene?.id === 's010' || scene?.id === 's650')
  const backgroundAsset = blackout ? '' : backgroundFor(state, scene)
  const backgroundUrl = backgroundAsset ? assetUrl(backgroundAsset) : null
  const lines = sceneLines(state, index)
  const interactionCue = state.phase === Phases.Interaction ? (INTERACTION_PORTRAIT_CUES[state.currentSceneId] ?? '') : ''
  const portraitAsset =
    interactionCue ||
    (inDialogue && state.phase !== Phases.BranchChoice
      ? currentLine?.portraitAssetId || lastPortraitBefore(lines, state.dialogueCursor)
      : '')
  const portraitUrl = !blackout && portraitAsset ? assetUrl(portraitAsset) : null

  const newGame = (): void => {
    if (session.saves.exists('autosave') && !window.confirm(index.ui('ui.new_game_confirm'))) return
    session.newGame()
    setTransient([])
    setLog([])
    setFeedback('')
    setLastSaveMessage('')
    setGoalOpen(false)
    api.refresh()
  }

  const continueGame = (): void => {
    setModal('saves')
  }

  return (
    <div
      className="anl-shell"
      inert={portrait}
      data-current-scene={state.currentSceneId}
      data-phase={state.phase}
      data-last-result={api.lastResult?.status ?? ''}
      data-last-reason={api.lastResult?.reasonCode ?? ''}
    >
      {testToolsEnabled ? (
        <div className="anl-dev-banner" role="status">
          {index.ui('ui.test_build_badge')} · {index.ui('ui.settings_test_tools')} {index.ui('ui.settings_on')} ·
          릴리스 빌드에는 포함되지 않습니다.
        </div>
      ) : null}
      <a className="anl-skip-link" href="#anl-main">
        본문으로 건너뛰기
      </a>
      {showTitle ? (
        <TitleScreen
          muted={settings.muted}
          onToggleSound={() => onSettingsChange({ muted: !settings.muted })}
          canContinue={session.saves.exists('autosave') || ['slot_01', 'slot_02', 'slot_03'].some((slot) => session.saves.exists(slot))}
          onNewGame={newGame}
          onContinue={continueGame}
          onArchive={() => setArchiveSnapshot(completedSave)}
          onSettings={() => setModal('menu')}
          archiveEnabled={!!completedSave}
        />
      ) : (
        <div className="anl-stage" data-blackout={blackout} key={session.loadRevision}>
          {backgroundUrl ? <img className="anl-stage__bg" src={backgroundUrl} alt="" /> : null}
          {scene?.id === 's010' && backgroundAsset === 'cg_emergency_before' && state.dialogueCursor >= 3 ? (
            <div className="anl-stage-record-warning" role="status" aria-label="차내 경고 표시">
              <strong>EMERGENCY MANEUVER</strong>
              <span>기록 동기화 T-1.79</span>
            </div>
          ) : null}
          {portraitUrl ? <img key={portraitUrl} className="anl-stage__portrait" src={portraitUrl} alt="" /> : null}
          {scene?.id === 's650' && inDialogue && state.dialogueCursor < 5 &&
            <div className="stage-speed"><ReplayTrace index={index} pin={state.dialogueCursor} /></div>}
          <main id="anl-main" className="anl-stage__main">
            {state.phase === Phases.Interaction ? <PuzzleHost {...screenProps} /> : null}
            {scene && (scene.screenType === 'hub' || state.phase === Phases.HubActive) && state.phase !== Phases.Interaction ? (
              <HubScreen {...screenProps} />
            ) : null}
            {scene &&
            scene.id !== 's000' &&
            scene.screenType !== 'hub' &&
            state.phase !== Phases.Interaction &&
            state.phase !== Phases.HubActive &&
            (scene.screenType === 'case_archive' || scene.id === 's710') ? (
              <ArchiveScreen {...screenProps} onReturn={() => run('ContinueScene')} />
            ) : null}
            {showTransition ? (
              <TransitionPanel key={state.currentSceneId} {...screenProps} notice={feedback} />
            ) : null}
          </main>
        </div>
      )}
      {inDialogue && (scene?.id === 's010' && state.dialogueCursor >= 2 && state.dialogueCursor < 5 || scene?.id === 's650') && (
        <button type="button" className="anl-button case-review-button" onClick={() => {
          if (scene.id === 's010') {
            run('MarkObservation', { targetId: 'umbrella' })
            setReview('umbrella')
          } else setReview('replay')
        }}>{scene.id === 's010' ? '창밖을 잠시 보기' : '내가 찾은 순간 보기'}</button>
      )}
      {review && <Modal title={review === 'umbrella' ? '빗속의 횡단보도' : '사고 직전 재구성'} wide onClose={() => setReview(null)}>
        {review === 'umbrella' ? <div className="case-frame">
          <img src={assetUrl('ev_front_base') ?? undefined} alt="빗속의 검은 우산" />
          <strong>횡단보도 위, 검은 우산이 보인다.</strong>
        </div> : <IncidentReplay state={state} index={index} initial={Math.min(5, state.dialogueCursor)} />}
      </Modal>}
      {inDialogue || transient.length > 0 ? (
        <DialogueLayer
          api={api}
          settings={settings}
          paused={portrait || !!modal || !!review || goalOpen || !!feedback || !!session.saveWarning}
          transient={transient}
          consumeTransient={() => setTransient((previous) => previous.slice(1))}
        />
      ) : null}

      {!showTitle && scene && !blackout && <div className="scene-caption">01　/　{locationNames[scene.id]}</div>}
      <div className="anl-hud" role="toolbar" aria-label="게임 메뉴">
        {state.currentSceneId ? (
          <>
            <button type="button" className="anl-hud__button" onClick={() => setGoalOpen((value) => !value)}>
              {index.ui('ui.current_objective')}
            </button>
            <button type="button" className="anl-hud__button" onClick={() => setModal('evidence')}>
              {index.ui('ui.evidence')}
            </button>
            <button type="button" className="anl-hud__button" onClick={() => setModal('log')}>
              {index.ui('ui.notebook')}
            </button>
            <button type="button" className="anl-hud__button" onClick={() => setModal('hints')}>
              {index.ui('ui.hints')}
            </button>
            <button type="button" className="anl-hud__button" onClick={() => setModal('menu')}>
              {index.ui('ui.menu')}
            </button>
          </>
        ) : null}
      </div>

      {goalOpen ? (
        <div className="anl-goal" role="status">
          <strong>{index.ui('ui.current_objective')}</strong>
          <p>{goalText(api)}</p>
          <button type="button" className="anl-button anl-button--small" onClick={() => setGoalOpen(false)}>
            {index.ui('ui.close')}
          </button>
        </div>
      ) : null}

      {notice && !modal && !feedback && <div role="status" className="anl-branch-pin">{notice}</div>}
      {feedback && !showTransition ? (
        <div className="anl-toast" role="status" aria-live="polite">
          <span>{feedback}</span>
          <button type="button" className="anl-button anl-button--small" onClick={() => setFeedback('')}>
            {index.ui('ui.close')}
          </button>
        </div>
      ) : null}

      {session.saveWarning && !modal && !feedback ? (
        <div className="anl-toast" role="alert">{session.saveWarning}
          <button type="button" className="anl-button" onClick={() => setModal('saves')}>저장 슬롯</button>
        </div>
      ) : null}
      {lastSaveMessage && !feedback && !session.saveWarning && !inDialogue ? (
        <div className="anl-toast anl-toast--save" role="status" aria-live="polite">
          {lastSaveMessage}
        </div>
      ) : null}

      {modal === 'evidence' ? <EvidencePanel api={api} onClose={() => setModal(null)} /> : null}
      {modal === 'hints' ? <HintPanel api={api} onClose={() => setModal(null)} /> : null}
      {modal === 'saves' ? (
        <SaveLoadPanel
          api={api}
          onClose={() => setModal(null)}
          onMessage={setLastSaveMessage}
        />
      ) : null}
      {modal === 'log' ? (
        <Modal title={index.ui('ui.notebook')} onClose={() => setModal(null)} wide>
          {scene && <Notebook api={api} state={state} index={index} close={() => setModal(null)} />}
          <InvestigationLog state={state} index={index} />
          <ol className="anl-log">
            {log.length === 0 ? <li className="anl-muted">기록된 대사가 없습니다.</li> : null}
            {log.map((entry, position) => (
              <li key={`${position}-${entry.text.slice(0, 12)}`}>
                <strong>{entry.speaker}</strong>
                <p>{entry.text}</p>
              </li>
            ))}
          </ol>
        </Modal>
      ) : null}
      {modal === 'menu' ? (
        <Modal title={index.ui('ui.menu')} onClose={() => setModal(null)}>
          <SettingsPanel settings={settings} onChange={onSettingsChange} />
          <div className="anl-menu-actions">
            <button type="button" className="anl-button" onClick={() => setModal('saves')}>
              {index.ui('ui.save_slot')}
            </button>
            <button
              type="button"
              className="anl-button"
              onClick={() => {
                setModal(null)
                newGame()
              }}
            >
              {index.ui('ui.new_case')}
            </button>
            <button type="button" className="anl-button" onClick={() => setModal('log')}>
              {index.ui('ui.notebook')}
            </button>
            {testToolsEnabled ? (
              <button type="button" className="anl-button" onClick={() => setModal('dev')}>
                {index.ui('ui.dev_panel')}
              </button>
            ) : null}
            <button type="button" className="anl-button anl-button--primary" onClick={() => setModal(null)}>
              {index.ui('ui.close')}
            </button>
          </div>
        </Modal>
      ) : null}
      {modal === 'dev' && testToolsEnabled ? <DevPanel api={api} onClose={() => setModal(null)} /> : null}
      {archiveSnapshot ? (
        <Modal title={index.ui('ui.archive_title')} onClose={() => setArchiveSnapshot(null)} wide>
          <ArchiveScreen {...screenProps} snapshot={archiveSnapshot} />
        </Modal>
      ) : null}
    </div>
  )
}

function TransitionPanel({ api, feedback, openModal, notice }: ScreenProps & { notice: string }) {
  const { session, index, run } = api
  if (!session || !index) return null
  const state = session.state
  const scene = index.scene(state.currentSceneId)
  if (!scene) return null
  const parent = [...index.scenes.values()].find((candidate) =>
    candidate.childSceneIds.includes(scene.id) || candidate.optionalChildSceneIds.includes(scene.id))?.id
  const transition = session.dispatcher.transitionAvailable()
  const readCheck = state.phase === Phases.ReadCheck
  const available = readCheck ? session.dispatcher.canContinue().can : transition.available
  const blocked = !available && !parent

  return (
    <div className="anl-transition">
      <div className="anl-transition__panel">
        <h1>{question(scene.id, state)}</h1>
        {notice ? <p className="anl-feedback" role="status">{notice}</p> : null}
        {scene.id === 's220' && state.isPuzzleSolved('p07') ? (
          <RearCameraLeads api={api} feedback={feedback} />
        ) : <SceneInvestigation api={api} state={state} index={index} />}
        {scene.id === 's650' ? (
          <IncidentReplay state={state} index={index} />
        ) : null}
        {scene.id === 's650' ? (
          <details>
            <summary>검증한 사고 경로 다시 보기</summary>
            <ul>
              {state.getDraft('p17', false)?.edges.map((edge) => (
                <li key={`${edge.from}|${edge.to}`}>
                  {index.graphNodes().find((node) => node.id === edge.from)?.label} → {index.graphNodes().find((node) => node.id === edge.to)?.label}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        <div className="anl-transition__actions">
          <button
            type="button"
            className="anl-button anl-button--primary"
            data-action="continue-scene"
            disabled={!available && !parent}
            onClick={() => {
              if (available) {
                run('ContinueScene')
                if (readCheck && session.state.phase === Phases.ReadyToExit && session.dispatcher.transitionAvailable().available) {
                  run('ContinueScene')
                }
              } else {
                run('ReturnToHub')
              }
            }}
          >
            {parent && (!available || transition.target === parent) ? index.ui('ui.return_to_hub') :
              scene.id === 's410' ? '승인 기록으로 이동' : scene.id === 's170' ? '제동 경로 추적하기' : index.ui('ui.continue_scene')}
          </button>
          {blocked ? (
            <>
              <p className="anl-feedback">{blockedMessage(index, state, transition.reason)}</p>
              <button type="button" className="anl-button" onClick={() => openModal('evidence')}>
                {index.ui('ui.evidence')} {index.ui('ui.confirm')}
              </button>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function blockedMessage(index: NonNullable<GameSessionApi['index']>, state: GameSessionState, reason: string): string {
  if (reason.startsWith('need_read:')) {
    const id = reason.slice('need_read:'.length)
    return `필수 자료를 열람하세요: ${index.evidenceDef(id)?.title ?? id}`
  }
  if (reason.startsWith('remaining:')) return index.ui('ui.hub_locked_reason')
  if (reason === 'conditions_not_met') {
    const scene = index.scene(state.currentSceneId)
    const unread = (scene?.requiredReadEvidenceIds ?? [])
      .filter((id) => !state.hasRead(id))
      .map((id) => index.evidenceDef(id)?.title ?? id)
    if (unread.length > 0) return `필수 자료를 열람하세요: ${unread.join(', ')}`
    return '아직 진행 조건이 충족되지 않았습니다. 필요한 조사와 증거를 확인하세요.'
  }
  return index.ui('ui.interaction_hint')
}

type GameSessionState = GameSessionApi['session'] extends { state: infer S } | null ? S : never

function goalText(api: GameSessionApi): string {
  const session = api.session
  const index = api.index
  if (!session || !index) return ''
  const context = session.hints.resolve(session.state)
  const parts: string[] = []
  if (context.sceneTip) parts.push(context.sceneTip)
  if (context.nextAction) parts.push(index.hasScene(context.nextAction)
    ? question(context.nextAction, session.state) : formatContentText(context.nextAction, index))
  return parts.join(' · ') || index.ui('ui.interaction_hint')
}

/** 마스터 12.1 표정 cue 중 대사가 아닌 추궁/쟁점 순간에 쓰는 초상 */
const INTERACTION_PORTRAIT_CUES: Record<string, string> = {
  s310: 'chr_min_angry',
  s420: 'chr_lee_irritated',
  s620: 'chr_seo_unsettled',
}

function backgroundFor(state: { currentSceneId: string; dialogueCursor: number }, scene: SceneDefinitionDto | null): string {
  if (!scene) return 'bg_bureau_night'
  if (scene.id === 's650') {
    return ['ev_front_base', 'ev_front_base', 'ev_rear_empty', 'ev_cabin_base', 'cg_emergency_before', 'cg_scene_after'][state.dialogueCursor] ?? 'cg_hearing_wide'
  }
  if (scene.id === 's710') return 'cg_epilogue_window'
  if (scene.id === 's010') {
    if (state.dialogueCursor < 2) return 'cg_ride_before'
    if (state.dialogueCursor < 5) return 'cg_emergency_before'
    return 'cg_scene_after'
  }
  return scene.backgroundAssetId
}
