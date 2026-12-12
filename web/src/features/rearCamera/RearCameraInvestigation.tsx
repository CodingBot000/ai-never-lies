import { useEffect, useRef, useState } from 'react'
import type { GameSessionApi } from '../../app/useGameSession'
import { ResultStatus } from '../../core/commands/commandTypes'
import { allConditionsMet } from '../../core/conditions/conditionEvaluator'
import { canPresentRecord } from '../../core/conditions/branchProgress'
import { Phases } from '../../core/state/gameState'
import { assetUrl } from '../../shared/assets/assetCatalog'
import { formatContentText } from '../../shared/i18n/contentText'
import { RearCameraPuzzle } from './RearCameraPuzzle'
import { RecordRecovery } from './RecordRecovery'
import { RECOVERY_TOPIC, RECORDS } from '../../core/puzzles/radarRecovery'

const LEADS = [
  {
    sceneId: 's230',
    branchId: 'b_s230_crosscheck',
    restoredBranchId: 'b_s230_restored',
    restoredQuestion: '비가 올 때도 같은 경고가 떴을까요?',
    portraitId: 'chr_yun_firm',
    title: '정비 이력 조사',
    question: '이 센서가 예전에도 같은 신호를 냈을까요?',
    excerpt: '차량 진단에서 간헐적으로 존재하지 않는 물체가 감지됐습니다. 차량은 점검을 위해 자동으로 운행중지 상태가 됐습니다.',
  },
  {
    sceneId: 's210',
    branchId: 'b_s210_crosscheck',
    restoredBranchId: 'b_s210_restored',
    restoredQuestion: '센서의 경고는 어디로 전달됐을까요?',
    portraitId: 'chr_park_analytical',
    title: '제동 경로 조사',
    question: '제동을 조정할 때 이 신호가 쓰였을까요?',
    excerpt: '사고 직전 제동 조정기가 긴급제동 요청과 후방 위험 신호를 받았습니다. 조정기는 더 약한 제동만 허용했습니다.',
  },
]

export function RearCameraLeads({ api, feedback, preview = false }: {
  api: GameSessionApi
  feedback: (message: string) => void
  preview?: boolean
}) {
  const { session, index, run } = api
  if (!session || !index || !session.state.isPuzzleSolved('p07')) return null
  const state = session.state
  const restored = state.isTopicVisited(RECOVERY_TOPIC)
  const leads = LEADS.filter(({ sceneId }) =>
    (!state.isSceneCompleted(sceneId) || canPresentRecord(sceneId, state, index)) &&
    allConditionsMet(index.scene(sceneId)?.entryConditions, state, index))

  return (
    <div className="rear-camera__leads">
      <article className="rear-camera__finding">
        <p className="rear-camera__source">대조 기록 확보</p>
        <h2>두 카메라에서 뒤차를 확인할 수 없었다</h2>
        <p>레이더는 뒤 4.7m에서 차량을 감지했습니다. 같은 시각, 서로 다른 두 카메라의 시야에서는 접근하는 차가 보이지 않았습니다.</p>
        <p className="anl-muted">후방 카메라 · 교차로 CCTV · 후방 레이더</p>
      </article>
      <RecordRecovery api={api} record={RECORDS.s220!} />
      {leads.length > 0 ? (
        <div className="rear-camera__lead-list" aria-label="다음 조사">
          {leads.map((lead) => (
            <button key={lead.sceneId} type="button" data-lead-scene={lead.sceneId} onClick={() => {
              if (preview && state.currentSceneId === 's220') advanceSceneDialogue(api, 'post')
              if (state.currentSceneId === 's220') {
                const result = run('ContinueScene')
                if (result?.status !== ResultStatus.Accepted) {
                  feedback('대조 기록을 확인한 뒤 다음 조사로 이동할 수 있어요.')
                  return
                }
              }
              const result = run('EnterScene', { targetId: lead.sceneId })
              feedback(result?.status === ResultStatus.Accepted ? '' : '지금은 해당 조사로 이동할 수 없어요.')
            }}>
              <strong>{lead.title}</strong>
              <span>{restored ? lead.restoredQuestion : lead.question}</span>
              <span className="rear-camera__arrow" aria-hidden="true">→</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function RearCameraPreview({ api }: { api: GameSessionApi }) {
  const [message, setMessage] = useState('')
  const page = useRef<HTMLElement>(null)
  const { session, index, run } = api
  const state = session?.state
  const solved = state?.isPuzzleSolved('p07') ?? false
  const lead = LEADS.find((item) => item.sceneId === state?.currentSceneId)
  const restored = state?.isTopicVisited(RECOVERY_TOPIC)
  const presented = lead && state ? state.visitedTopics.filter((id) =>
    id === lead.branchId || id === lead.restoredBranchId) : []
  const mode = !solved ? 'comparison' : lead ? 'follow-up' : 'finding'

  useEffect(() => {
    page.current?.querySelector('h1')?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [mode, lead?.sceneId])

  useEffect(() => {
    if (!import.meta.env.DEV) return
    Object.defineProperty(window, 'render_game_to_text', {
      configurable: true,
      value: () => JSON.stringify({
        mode: page.current?.querySelector('.radar-recovery') ? 'recovery' : mode,
        recovery: state?.getDraft('p07', false)?.radarFields ?? '',
        blocks: Array.from(page.current?.querySelectorAll('.radar-block') ?? [], (tile) => tile.getAttribute('aria-label')),
        scene: state?.currentSceneId,
        time: page.current?.querySelector('input[type="range"]')?.getAttribute('aria-valuetext'),
        markedCameras: Array.from(page.current?.querySelectorAll('[data-marked="true"]') ?? [],
          (camera) => camera.closest('figure')?.querySelector('strong')?.textContent),
        nextInvestigations: Array.from(page.current?.querySelectorAll('[data-lead-scene]') ?? [],
          (button) => button.textContent),
        evidencePresented: presented.length > 0,
        visibleText: page.current?.innerText,
      }),
    })
    return () => { Reflect.deleteProperty(window, 'render_game_to_text') }
  }, [mode, state, presented])

  if (!session || !index || !state) return null
  const puzzle = index.puzzle('p07')
  if (!puzzle) return null
  const branch = lead ? index.branch(lead.branchId) : null
  const speaker = branch?.dialogue?.[0]?.speaker
  const latest = index.branch(presented.at(-1))
  const background = assetUrl(index.scene(state.currentSceneId)?.backgroundAssetId || 'bg_crosswalk_rain')

  const present = (branchId: string) => {
    advanceSceneDialogue(api, 'pre')
    if (state.phase === Phases.BranchDialogue) {
      const response = index.branch(state.branchResponseId)
      for (const _ of response?.dialogue ?? []) run('AdvanceDialogue')
    }
    const result = run('ChooseBranch', { targetId: branchId })
    setMessage(result?.status === ResultStatus.Accepted ? '' : '기록을 제시할 수 없어요.')
  }

  return (
    <main ref={page} className="rear-camera-preview" data-preview-mode={mode}>
      {background ? <img className="rear-camera-preview__bg" src={background} alt="" /> : null}
      <nav className="rear-camera-preview__nav" aria-label="체험 장면">
        <a href="./">본편으로</a>
        <a href="?play=rear-camera">다시 시작</a>
      </nav>
      {mode === 'comparison' ? (
        <RearCameraPuzzle api={api} puzzle={puzzle} feedback={setMessage} />
      ) : lead ? (
        <div className="rear-camera rear-camera--result">
          <div className="rear-camera__content">
            <header className="rear-camera__title">
              <h1 tabIndex={-1}>{lead.title}</h1>
              <p>{restored ? lead.restoredQuestion : lead.question}</p>
            </header>
            <article className="rear-camera__interview">
              <img src={assetUrl(lead.portraitId) ?? undefined} alt="" />
              <div>
                <h2>{speaker}</h2>
                {latest ? latest.dialogue.map((line) => <p key={line.text}>{line.text}</p>) :
                  <p>{restored ? '그 순간 레이더가 보낸 기록을 보여주시겠어요?' : '두 영상과 레이더를 대조한 기록을 보여주세요.'}</p>}
                <div className="rear-camera__actions">
                  {restored && !state.isTopicVisited(lead.restoredBranchId) && (
                    <button type="button" className="anl-button anl-button--primary" onClick={() => present(lead.restoredBranchId)}>
                      복원한 전송 기록 제시
                    </button>
                  )}
                  {!state.isTopicVisited(lead.branchId) && (
                    <button type="button" className={restored ? 'anl-button' : 'anl-button anl-button--primary'}
                      onClick={() => present(lead.branchId)}>대조 기록 제시</button>
                  )}
                </div>
              </div>
            </article>
            {presented.toReversed().map((id) => {
              const evidenceId = index.branch(id)?.effects.find((effect) => effect.kind === 'GrantEvidence')?.id
              const document = index.evidenceDef(evidenceId)
              if (!document || !state.owns(document.id)) return null
              return (
                <article key={id} className="rear-camera__finding" aria-live="polite">
                  <p className="rear-camera__source">{id === lead.restoredBranchId ? '복원한 전송 기록' : '대조 기록'} 제시로 확보한 자료</p>
                  <h2>{document.title}</h2>
                  <p>{id === lead.restoredBranchId ? document.proves : lead.excerpt}</p>
                  <details onToggle={(event) => {
                    if (event.currentTarget.open) run('OpenEvidence', { targetId: document.id })
                  }}>
                    <summary>원문 보기</summary>
                    <p className="rear-camera__document">{document.body}</p>
                  </details>
                </article>
              )
            })}
            <button type="button" className="anl-button rear-camera__back" onClick={() => {
              run('ReturnToHub')
              setMessage('')
            }}>대조 기록으로 돌아가기</button>
          </div>
        </div>
      ) : (
        <div className="rear-camera rear-camera--result">
          <div className="rear-camera__content">
            <header className="rear-camera__title">
              <h1 tabIndex={-1}>뒤차가 정말 있었나?</h1>
            </header>
            <RearCameraLeads api={api} feedback={setMessage} preview />
          </div>
        </div>
      )}
      {message ? <p className="rear-camera-preview__message" role="status">{formatContentText(message, index)}</p> : null}
    </main>
  )
}

function advanceSceneDialogue({ session, index, run }: GameSessionApi, part: 'pre' | 'post'): void {
  const state = session?.state
  if (!state || !index) return
  const scene = index.scene(state.currentSceneId)
  const lines = part === 'pre' ? scene?.preDialogueIds : scene?.postDialogueIds
  const phase = part === 'pre' ? Phases.PreDialogue : Phases.PostDialogue
  for (let i = state.dialogueCursor; i < (lines?.length ?? 0) && state.phase === phase; i++) {
    run('AdvanceDialogue')
  }
}
