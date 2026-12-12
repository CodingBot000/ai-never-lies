import type { GameSessionApi } from '../../app/useGameSession'
import { ResultStatus } from '../../core/commands/commandTypes'
import type { PuzzleDefinitionDto } from '../../core/content/dto'
import { EvidenceImage } from '../../shared/assets/EvidenceImage'
import { assetRegions } from '../../shared/assets/assetCatalog'
import type { EvidenceOverlay } from '../../shared/assets/evidenceOverlays'
import { formatContentText } from '../../shared/i18n/contentText'
import './rear-camera.css'

const TIME_WINDOWS = [
  { id: 'before_event', label: '충돌 8~6초 전' },
  { id: 't_minus_2_to_minus_0_3', label: '충돌 직전' },
  { id: 'after_event', label: '충돌 1~3초 후' },
] as const

const CAMERAS = [
  { evidenceId: 'ev12', label: '차량 후방 카메라' },
  { evidenceId: 'ev13', label: '교차로 CCTV' },
]

const CCTV_REAR_LANE = { regionId: 'rear_lane', x: 0.49, y: 0.018, width: 0.22, height: 0.27 }
const CCTV_TAXI: EvidenceOverlay = {
  id: 'cctv-subject-vehicle',
  rect: { x: 0.26, y: 0.45, width: 0.15, height: 0.06 },
  lines: ['사고 차량'],
  tone: 'info',
  variant: 'tag',
}

export function RearCameraPuzzle({ api, puzzle, feedback }: {
  api: GameSessionApi
  puzzle: PuzzleDefinitionDto
  feedback: (message: string) => void
}) {
  const { session, index, run } = api
  if (!session || !index) return null

  const draft = session.state.getDraft(puzzle.id, false)
  const cursor = TIME_WINDOWS.findIndex((window) => window.id === draft?.comparisonWindowId)
  const timeIndex = cursor >= 0 ? cursor : TIME_WINDOWS.length - 1
  const currentWindow = TIME_WINDOWS[timeIndex] ?? TIME_WINDOWS[2]
  const radarWindow = puzzle.correctChoiceIds[0]
  const aligned = draft?.comparisonWindowId === radarWindow
  const observed = CAMERAS.filter(({ evidenceId }) => draft?.selectedEvidenceIds.includes(evidenceId))
  const canRecord = aligned && observed.length === CAMERAS.length

  const moveTime = (windowId: string): void => {
    run('SelectComparisonWindow', { targetId: windowId })
    feedback('')
  }

  const markLane = (evidenceId: string): void => {
    const sources = CAMERAS
      .filter((camera) => camera.evidenceId === evidenceId || observed.includes(camera))
      .map((camera) => camera.evidenceId)
    run('SelectEvidence', { ids: [...sources, 'ev14'] })
    feedback('')
  }

  const recordComparison = (): void => {
    if (canRecord && !draft?.selectedEvidenceIds.includes('ev14')) {
      run('SelectEvidence', { ids: [...observed.map((camera) => camera.evidenceId), 'ev14'] })
    }
    const result = run('SubmitPuzzle')
    if (result && result.status !== ResultStatus.Solved) {
      feedback(formatContentText(result.message || result.reasonCode, index))
    }
  }

  return (
    <section className="rear-camera rear-camera--puzzle" aria-labelledby="rear-camera-title"
      data-puzzle-id={puzzle.id} data-puzzle-type={puzzle.type} data-observed={observed.length}
      data-time-window={currentWindow.id}>
      <div className="rear-camera__content">
        <header className="rear-camera__title">
          <h1 id="rear-camera-title" tabIndex={-1}>뒤차가 정말 있었나?</h1>
          <p>레이더가 가리킨 순간, 두 카메라에서 같은 차로를 확인하세요.</p>
        </header>

        <div className="rear-camera__timeline">
          <div className="rear-camera__timeline-header">
            <label htmlFor="rear-camera-time">두 영상의 재생 위치</label>
            <p className="rear-camera__radar"><span>레이더 감지</span> 충돌 1.8초 전 · 후방 4.7m</p>
          </div>
          <input id="rear-camera-time" type="range" min={0} max={TIME_WINDOWS.length - 1} step={1}
            value={timeIndex} aria-valuetext={currentWindow.label} onChange={(event) => {
              const nextWindow = TIME_WINDOWS[event.currentTarget.valueAsNumber]
              if (nextWindow) moveTime(nextWindow.id)
            }} />
          <div className="rear-camera__ticks">
            {TIME_WINDOWS.map((window) => (
              <button key={window.id} type="button" data-window-id={window.id}
                aria-pressed={currentWindow.id === window.id} data-radar={window.id === radarWindow}
                onClick={() => moveTime(window.id)}>
                {window.label}
                {window.id === radarWindow ? <span> · 레이더</span> : null}
              </button>
            ))}
          </div>
        </div>

        <div className="rear-camera__feeds">
          {CAMERAS.map(({ evidenceId, label }) => {
            const evidence = index.evidenceDef(evidenceId)
            const marked = observed.some((camera) => camera.evidenceId === evidenceId)
            const hasFrame = aligned && evidence && session.state.owns(evidenceId)
            const cctv = evidenceId === 'ev13'
            return (
              <figure className="rear-camera__feed" key={evidenceId} data-camera={evidenceId}>
                <figcaption>
                  <strong>{label}</strong>
                  <span>{hasFrame ? '충돌 2.0~0.3초 전' : currentWindow.label}</span>
                </figcaption>
                {hasFrame ? (
                  <EvidenceImage assetId={evidence.imageAssetId} alt={label}
                    regions={cctv ? [CCTV_REAR_LANE] : assetRegions(evidence.imageAssetId).filter((region) => region.regionId === 'rear_lane')}
                    overlays={cctv ? [CCTV_TAXI] : []}
                    activeRegionIds={marked ? ['rear_lane'] : []} onRegionClick={() => markLane(evidenceId)} />
                ) : (
                  <div className="rear-camera__frame-offline">
                    <span>{aligned ? '영상 자료가 필요합니다' : '이 구간의 대조 프레임 없음'}</span>
                  </div>
                )}
                <p className="rear-camera__camera-status" data-marked={marked && aligned} aria-live="polite">
                  {marked && aligned ? '확인됨 · 접근 차량이 보이지 않음' : aligned ? '테두리 안 차로를 눌러 확인' : '레이더 감지 시각으로 이동'}
                </p>
              </figure>
            )
          })}
        </div>

        <div className="rear-camera__actions">
          <p role="status">
            {canRecord ? '두 영상 확인 완료. 레이더 기록과 대조할 수 있어요.' : `차로 확인 ${observed.length} / ${CAMERAS.length}`}
          </p>
          <button type="button" data-action="submit-puzzle"
            className={`anl-button${canRecord ? ' anl-button--primary' : ''}`} onClick={recordComparison}>
            대조 기록 만들기
          </button>
        </div>
      </div>
    </section>
  )
}
