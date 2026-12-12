import { useCallback, useEffect, useRef, useState } from 'react'
import type { ScreenProps } from '../types'
import type { EvidenceDefinitionDto, PuzzleDefinitionDto, PuzzleDraftDto, RegionDto } from '../../core/content/dto'
import type { ContentIndex } from '../../core/content/contentIndex'
import { EvidenceImage } from '../../shared/assets/EvidenceImage'
import { assetRegions } from '../../shared/assets/assetCatalog'
import { overlaysForEvidence, regionLabel } from '../../shared/assets/evidenceOverlays'
import { investigationOverlays } from '../../shared/assets/evidenceOverlays'
import { Modal } from '../../shared/components/Modal'
import { Pin } from '../investigation/EvidenceTrail'
import { question } from '../investigation/questions'
import { SignalOverlay, Sources } from '../investigation/SceneInvestigation'
import { BrakeTimeline, TrialDistance } from './BrakeInvestigation'
import { CompareRecords, ExposureTable } from './CompareRecords'
import { HearingReview } from './HearingReview'
import { formatContentText } from '../../shared/i18n/contentText'
import { PUZZLE_OBJECTIVES } from '../../core/hints/puzzleObjectives'
import { itemLabel } from '../../shared/i18n/reportLabels'
import { RearCameraPuzzle } from '../rearCamera/RearCameraPuzzle'
import './puzzle.css'

export function PuzzleHost(props: ScreenProps) {
  const { api } = props
  const { session, index } = api
  if (!session || !index) return null
  const state = session.state
  const puzzle = index.puzzle(state.activePuzzleId)
  if (!puzzle) return null

  switch (puzzle.type) {
    case 'hotspot_set':
      return <HotspotWidget {...props} puzzle={puzzle} />
    case 'statement_refutation':
      return <StatementWidget {...props} puzzle={puzzle} index={index} />
    case 'source_mapping':
    case 'trace_mapping':
      return <SlotAssignWidget {...props} puzzle={puzzle} />
    case 'timeline_order':
      return <section className="anl-puzzle anl-puzzle--timeline" data-puzzle-id={puzzle.id} data-puzzle-type={puzzle.type}>
        <PuzzleHeader api={api} puzzle={puzzle} />
        <BrakeTimeline api={api} state={state} index={index} />
        <SubmitButton api={api} feedback={props.feedback} puzzle={puzzle} />
      </section>
    case 'chronology':
    case 'deployment_chain':
      return <OrderingWidget {...props} puzzle={puzzle} index={index} />
    case 'cross_camera':
      return <RearCameraPuzzle api={api} puzzle={puzzle} feedback={props.feedback} />
    case 'argument_choice':
    case 'diff_select':
    case 'assumption_link':
    case 'matrix_gap':
      return <ChoiceWidget {...props} puzzle={puzzle} />
    case 'counterfactual':
      return <CounterfactualWidget {...props} puzzle={puzzle} />
    case 'causal_graph':
    case 'responsibility_matrix':
      return <HearingReview key={puzzle.id} api={api} puzzle={puzzle} index={index} feedback={props.feedback}>
        {puzzle.type === 'causal_graph' ? <CausalWidget {...props} puzzle={puzzle} index={index} /> :
          <ReportWidget {...props} puzzle={puzzle} index={index} />}
      </HearingReview>
    default:
      return <p>지원하지 않는 퍼즐 형식입니다: {puzzle.type}</p>
  }
}

interface WidgetProps extends ScreenProps {
  puzzle: PuzzleDefinitionDto
}

// ---------------------------------------------------------------- hotspot

function HotspotWidget({ api, puzzle, feedback }: WidgetProps) {
  const { session, index, run } = api
  const [showRegions, setShowRegions] = useState(true)
  const [message, setMessage] = useState('')
  if (!session || !index) return null
  const scene = index.scene(session.state.currentSceneId)
  const bg = scene?.backgroundAssetId ?? ''
  const backgroundRegions = assetRegions(bg)
  const draft = session.state.getDraft(puzzle.id, false)
  const visited = (draft?.placedCards ?? []).filter((card) => card.slot === 'region').map((card) => card.value)
  const regions = puzzle.regions
    .map((region: RegionDto) => {
      const found = backgroundRegions.find((candidate) => candidate.regionId === region.regionId)
      return found ? { ...found } : null
    })
    .filter((region): region is NonNullable<typeof region> => region !== null)

  return (
    <div className="anl-puzzle anl-puzzle--investigation" data-puzzle-id={puzzle.id} data-puzzle-type={puzzle.type}>
      <div className="anl-puzzle__canvas" onClick={() => setMessage(index.ui('ui.region_not_related'))}>
        <EvidenceImage
          assetId={bg}
          alt="사고 교차로"
          regions={regions}
          activeRegionIds={visited}
          showRegions={showRegions}
          overlays={showRegions ? investigationOverlays(bg) : []}
          onRegionClick={(regionId) => {
            const result = run('InspectRegion', { targetId: regionId })
            if (result?.message) {
              setMessage(result.message)
              feedback(result.message)
            } else setMessage('')
            const newEvidence = result?.events.find((event) => event.kind === 'evidence_granted')
            if (newEvidence) setMessage(`자료 확보 · ${index.evidenceDef(newEvidence.id)?.title}`)
          }}
        />
      </div>
      <div className="anl-puzzle__side">
        <PuzzleHeader api={api} puzzle={puzzle} />
        <label className="anl-check">
          <input type="checkbox" checked={showRegions} onChange={(event) => setShowRegions(event.target.checked)} />
          <span>{index.ui('ui.inspect_toggle')}</span>
        </label>
        <p className="anl-muted">{index.ui('ui.inspect_hint')}</p>
        <ul className="anl-visit-list">
          {regions.map((region) => (
            <li key={region.regionId} className={visited.includes(region.regionId) ? 'is-done' : ''}>
              {regionLabel(bg, region.regionId)} {visited.includes(region.regionId) ? '· 확인' : ''}
            </li>
          ))}
        </ul>
        {regions.length > 0 && regions.every((region) => visited.includes(region.regionId))
          ? <SignalOverlay api={api} state={session.state} />
          : message && <p className="anl-feedback">{message}</p>}
        <HubReturnButton api={api} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- statement

function StatementWidget({ api, puzzle, index, feedback, onTransient }: WidgetProps & { index: ContentIndex }) {
  const { session, run } = api
  const [picker, setPicker] = useState(false)
  if (!session) return null
  const draft = session.state.getDraft(puzzle.id, false)
  const testimonies = index.sceneTestimonies(puzzle.sceneId)

  return (
    <div className="anl-puzzle anl-puzzle--three" data-puzzle-id={puzzle.id} data-puzzle-type={puzzle.type}>
      <div className="anl-puzzle__col">
        <PuzzleHeader api={api} puzzle={puzzle} />
        <h2 className="anl-puzzle__hint">{index.ui('ui.statement_select')}</h2>
        <ul className="anl-statement-list">
          {testimonies.map((statement) => {
            const selected = draft?.selectedStatementId === statement.id
            return (
              <li key={statement.id}>
                <button
                  type="button"
                  className={`anl-statement${selected ? ' anl-statement--active' : ''}`}
                  data-statement-id={statement.id}
                  aria-pressed={selected}
                  onClick={() => run('SelectStatement', { targetId: statement.id })}
                >
                  <strong>{statement.speaker}</strong>
                  <span>{statement.text}</span>
                </button>
                {selected ? (
                  <button
                    type="button"
                    className="anl-button anl-button--small"
                    onClick={() => {
                      const result = run('PressStatement', { targetId: statement.id })
                      const lines = result?.events.flatMap((event) => event.lines ?? []) ?? []
                      if (lines.length > 0) onTransient(lines)
                    }}
                  >
                    {index.ui('ui.statement_press')}
                  </button>
                ) : null}
              </li>
            )
          })}
        </ul>
      </div>
      <div className="anl-puzzle__col">
        <CompareRecords api={api} puzzle={puzzle} />
        <SelectedSummary api={api} puzzle={puzzle} index={index} />
        <InvestigationExcerpt api={api} evidenceId={puzzle.id === 'p12' ? 'ev23' :
          puzzle.id === 'p18' ? 'ev29' : puzzle.id === 'p19' ? 'ev36' : undefined} />
      </div>
      <div className="anl-puzzle__col">
        <h2 className="attachment-count">첨부 {draft?.selectedEvidenceIds.length ?? 0}건　·　최대 3건</h2>
        <SelectedEvidence api={api} puzzle={puzzle} index={index} />
        {puzzle.correctChoiceIds.length > 0 ? (
          <ChoiceButtons api={api} choices={CHOICE_OPTIONS[puzzle.id] ?? puzzle.correctChoiceIds} />
        ) : null}
        <button
          type="button"
          className="anl-button anl-button--small"
          data-action="open-evidence-picker"
          onClick={() => setPicker(true)}
        >
          증거 선택
        </button>
        <SubmitButton api={api} feedback={feedback} puzzle={puzzle} />
      </div>
      {picker ? (
        <EvidencePickerModal
          api={api}
          index={index}
          max={3}
          initialIds={draft?.selectedEvidenceIds}
          subject={index.testimony(draft?.selectedStatementId)?.text}
          onClose={() => setPicker(false)}
          onConfirm={(ids) => {
            run('SelectEvidence', { ids })
            const mark = index.scene(puzzle.sceneId)?.requiredObservation
            if (mark && !session.state.getBranchValue(puzzle.sceneId + '_' + mark) &&
                ids.includes(mark === 'warning' ? 'ev05' : 'ev23')) {
              run('SelectComparisonWindow', { targetId: '1' })
              feedback(mark === 'warning' ? '경고 화면을 직접 짚어 주세요.' : '후속 승인을 확인하고 해당 줄을 눌러 주세요.')
              requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-observe]')?.focus())
            }
            setPicker(false)
          }}
        />
      ) : null}
    </div>
  )
}

// ---------------------------------------------------------------- slot assign

function SlotAssignWidget({ api, puzzle, feedback }: WidgetProps) {
  const { session, index, run } = api
  const [selectedSlot, setSelectedSlot] = useState(puzzle.valuePairs[0]?.key ?? '')
  if (!session || !index) return null
  const draft = session.state.getDraft(puzzle.id, false)
  const placed = (key: string): string => draft?.placedCards.find((card) => card.slot === key)?.value ?? ''

  const candidates = puzzle.valuePairs.map((pair) => pair.value).filter(Boolean)
    .filter((value) => !index.hasEvidence(value) || session.state.owns(value))
    .sort(stableOrder)
  if (puzzle.type === 'trace_mapping') {
    for (const moduleId of ['perception', 'planner', 'brake_supervisor', 'vehicle_controller']) {
      if (!candidates.includes(moduleId)) candidates.push(moduleId)
    }
  }

  const trace = puzzle.type === 'trace_mapping'
  const captions: Record<string, string> = {
    ev06: '차량 P3.8 · 충돌 1.84초 전 · 94.7%',
    ev02: '다음 날 06:20 · UNKNOWN 41%',
    ev07: '차량 P3.8과 오프라인 R4.1의 입력·시각 대조',
    '-8.1': 'BR-884 · 충돌 1.82초 전 요청',
    '-2.0': 'BR-884 · 1.80초 전 허용',
    '-6.2': '속도 기록 · 0.46초 전 실제 감속',
    perception: '보행자 판정', planner: 'BR-884 요청 발송',
    brake_supervisor: 'BR-884 수신 → 허용 강도 산출', vehicle_controller: '허용 강도 실행',
  }
  return (
    <div className="anl-puzzle anl-puzzle--two" data-puzzle-id={puzzle.id} data-puzzle-type={puzzle.type}>
      <div className="anl-puzzle__col">
        <PuzzleHeader api={api} puzzle={puzzle} />
        {trace && <p className="case-observation">BR-884 · 인식 → 계획 → 조정 → 실행</p>}
        {!trace && session.state.isTopicVisited('s110_frames_restored') && <p className="case-observation">
          복원한 장면 목록 · NV-017의 검은 우산 장면을 기준으로 계산 조건을 비교합니다.
        </p>}
        {!trace && session.state.isTopicVisited('s110_frames_restored') &&
          <Sources state={session.state} index={index} ids={['ev03']} />}
        <ul className="anl-slot-list">
          {puzzle.valuePairs.map((pair) => (
            <li key={pair.key}>
              <button
                type="button"
                className={`anl-slot${selectedSlot === pair.key ? ' anl-slot--active' : ''}`}
                data-slot={pair.key}
                onClick={() => setSelectedSlot(pair.key)}
              >
                <span className="anl-slot__key">{slotLabel(pair.key)}</span>
                <span className="anl-slot__value">{placed(pair.key) ? valueLabel(index, placed(pair.key)) : '미선택'}</span>
              </button>
            </li>
          ))}
        </ul>
        <Sources state={session.state} index={index} ids={puzzle.requiredEvidenceIds} />
      </div>
      <div className="anl-puzzle__col">
        <h2 className="anl-puzzle__hint">{selectedSlot ? `${slotLabel(selectedSlot)}에 배치할 항목` : '배치할 항목'}</h2>
        <div className="anl-candidate-list">
          {candidates.filter((value) => !trace || (selectedSlot === 'modifiedBy' ? !!moduleLabel(value) : !moduleLabel(value))).map((value) => (
            <button
              key={value}
              type="button"
              className={`anl-candidate${Object.values(placedValues(draft)).includes(value) ? ' anl-candidate--placed' : ''}`}
              data-value={value}
              onClick={() => {
                if (!selectedSlot) return
                run('PlaceCard', { slot: selectedSlot, value })
                const next = puzzle.valuePairs.find(({ key }) => !placed(key))
                if (next) setSelectedSlot(next.key)
              }}
            >
              {valueLabel(index, value)}
              <small className="anl-card-source">{captions[value]}</small>
            </button>
          ))}
        </div>
        <SubmitButton api={api} feedback={feedback} puzzle={puzzle} />
      </div>
    </div>
  )
}

function placedValues(draft: PuzzleDraftDto | null): Record<string, string> {
  const result: Record<string, string> = {}
  for (const card of draft?.placedCards ?? []) result[card.slot] = card.value
  return result
}

// ---------------------------------------------------------------- ordering

function OrderingWidget({ api, puzzle, index, feedback }: WidgetProps & { index: ContentIndex }) {
  const { session, run } = api
  if (!session || !index) return null
  const draft = session.state.getDraft(puzzle.id, false)
  const placed = (draft?.placedCards ?? []).filter((card) => card.slot === 'order').map((card) => card.value)
  const pool = [...puzzle.orderedIds.slice(1), ...puzzle.orderedIds.slice(0, 1)]

  const maintenance = puzzle.type === 'chronology'

  const captions: Record<string, string> = {
    ev15: '10월 7일 · 센서 경고와 운행중지',
    ev16: '10월 9일 · 건조한 낮에만 제한 승인',
    ev17: '10월 17일 · 비가 오자 재발, 09:14 운행중지',
    ev22: '설계 · 3.5 변경 내역',
    ev27: '설치 · 10월 15일 NV-017의 빌드와 대조',
    ev28: '이행 · 출시 조건을 충족했는지 검토',
  }
  const complete = placed.length === pool.length
  const ordered = placed.every((id, position) => id === puzzle.orderedIds[position])

  return (
    <div className="anl-puzzle anl-puzzle--three" data-puzzle-id={puzzle.id} data-puzzle-type={puzzle.type}>
      <div className="anl-puzzle__col">
        <PuzzleHeader api={api} puzzle={puzzle} />
        <div className="anl-candidate-list">
          {pool.map((id) => (
            <button
              key={id}
              type="button"
              className={`anl-candidate${placed.includes(id) ? ' anl-candidate--placed' : ''}`}
              data-value={id}
              onClick={() => run('PlaceCard', { slot: 'order', value: id })}
            >
              {index.evidenceDef(id)?.title}
              <small className="anl-card-source">{captions[id]}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="anl-puzzle__col">
        <h2 className="anl-puzzle__hint">{maintenance ? '정비 일지 · 오래된 기록부터' : '변경 → 설치 → 조건 확인'}</h2>
        <ol className="anl-order-list">
          {placed.map((id) => (
            <li key={id}>
              <button
                type="button"
                className="anl-order-item"
                onClick={() => run('PlaceCard', { slot: 'order', value: id })}
              >
                {captions[id]}
              </button>
            </li>
          ))}
          {placed.length === 0 ? <li className="anl-muted">카드를 클릭해 순서대로 배치하십시오.</li> : null}
        </ol>
        {placed.length > 0 && !ordered && <p role="status">먼저 놓인 순서가 맞는지 확인하세요. 다시 누르면 해당 기록만 뺄 수 있어요.</p>}
        <Sources state={session.state} index={index} ids={placed} />
        {ordered && complete && maintenance && <PermitReview api={api} />}
        {ordered && complete && !maintenance && <div className="case-paper">
          <strong>설치 기록과 출시 점검표</strong>
          <p>차량과 설치 기록의 해시가 일치합니다. 수동 해제 차량을 제외하는 조건은 반영되지 않았습니다.</p>
          <details>
            <summary>조합 시험 보류 · 승인 조건과 시험표 대조</summary>
            <p>승인자는 조합 시험 완료를 요구했습니다. 사고 조건은 시험 대상에서 제외됐고, 관련 작업은 미완료로 남았습니다.</p>
            <Sources state={session.state} index={index} ids={['ev23','ev26']} />
          </details>
        </div>}
      </div>
      <div className="anl-puzzle__col">
        <h2 className="anl-puzzle__hint">{maintenance ? '사고 당일의 운행 상태' : 'NV-017의 배포 상태'}</h2>
        <ChoiceButtons api={api} choices={CHOICE_OPTIONS[puzzle.id] ?? puzzle.correctChoiceIds} />
        <SubmitButton api={api} feedback={feedback} puzzle={puzzle} />
      </div>
    </div>
  )
}

// 드래그 중에는 미리 보기만 갱신하고, 손을 떼거나 키보드로 선택했을 때 저장한다.
function useComparisonRange(api: ScreenProps['api'], id: string, max: number) {
  const saved = Number(api.session?.state.getDraft(id, false)?.comparisonWindowId || 0)
  const position = Number.isInteger(saved) && saved >= 0 && saved <= max ? saved : 0
  const slider = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<number | null>(null)
  const { run } = api
  const commit = useCallback((value: number) => {
    setPreview(null)
    if (value !== position) run('SelectComparisonWindow', { targetId: value ? String(value) : '' })
  }, [position, run])
  // 네이티브 change는 WebKit에서도 드래그가 끝날 때 발생한다.
  useEffect(() => {
    const element = slider.current
    if (!element) return
    const save = () => commit(element.valueAsNumber)
    element.addEventListener('change', save)
    return () => element.removeEventListener('change', save)
  }, [id, commit])
  return {
    commit,
    input: {
      ref: slider,
      min: 0,
      max,
      value: preview ?? position,
      onInput: (event: React.FormEvent<HTMLInputElement>) => setPreview(event.currentTarget.valueAsNumber),
      onPointerCancel: () => setPreview(null),
    },
  }
}

function PermitReview({ api }: Pick<ScreenProps, 'api'>) {
  const { input, commit } = useComparisonRange(api, 'p08', 3)
  const day = input.value
  const stamps = ['10월 7일 · 운행중지', '10월 9일 · 건조한 낮에 한정', '10월 17일 · 비가 오자 승인 철회', '10월 18일 · 야간 강우']
  return <section className="case-paper">
    <strong>{stamps[day]}</strong>
    <input type="range" {...input} aria-label="운행 조건 날짜" />
    <button className="anl-button" type="button" onClick={() => commit(3)}>사고 당일로 넘기기</button>
    {day === 3 && <p>마지막 정비 도장은 전날 09:14에 찍혔습니다.</p>}
  </section>
}

// ---------------------------------------------------------------- choice

const CHOICE_OPTIONS: Record<string, string[]> = {
  p08: ['conditional_active', 'withdrawn', 'permanent'],
  p10: ['safe_by_count', 'all_certainly_unsafe', 'exposure_not_equivalent'],
  p12: ['never_approved', 'conditional_approval_unverified', 'unconditional_approval'],
  p13: ['faulty_vehicle_not_dispatched', 'perfect_ai', 'never_rains', 'human_driver_present'],
  p14: ['all_tests_fake', 'validated_all', 'unvalidated_combination'],
  p15: ['merely_proposed', 'unknown_build', 'deployed_with_open_conditions'],
}

function ChoiceWidget({ api, puzzle, feedback }: WidgetProps) {
  const { session, index, run } = api
  const [picker, setPicker] = useState(false)
  const { input, commit } = useComparisonRange(api, puzzle.id, 100)
  if (!session || !index) return null
  const draft = session.state.getDraft(puzzle.id, false)

  if (puzzle.type === 'diff_select') {
    const overlay = input.value
    return (
      <div className="anl-puzzle anl-puzzle--diff" data-puzzle-id={puzzle.id} data-puzzle-type={puzzle.type}>
        <PuzzleHeader api={api} puzzle={puzzle} />
        <div className="case-paper">
          <div className="version-tracks">
            <div><strong>3.4</strong><span>충돌임박 확인</span><span>센서 상태 대기·검증</span><span>후방 위험 비교</span></div>
            <div style={{ transform: 'translateY(-' + overlay + '%)' }}>
              <strong>3.5</strong><span>충돌임박 확인</span><span className="version-gap">{overlay >= 90 ? '대기·검증 생략' : '빈 구간'}</span><span>후방 위험 비교</span>
            </div>
          </div>
          <input aria-label="두 버전의 처리 순서 겹치기" type="range" {...input} />
          <button type="button" className="anl-button" onClick={() => commit(overlay ? 0 : 100)}>
            {overlay ? '나란히 보기' : '처리 순서 겹치기'}
          </button>
          <p>처리 시간 118ms → 97ms · 줄어든 구간을 찾고 그 원인을 연결하세요.</p>
          <Sources state={session.state} index={index} ids={['ev24']} />
        </div>
        <details><summary>두 버전의 코드 원문</summary><div className="anl-diff">
          <div>
            <h3>변경 전 v3.4</h3>
            <pre>{`[imminent_override]
if independent_imminent_collision:
    return emergency_request

[health_snapshot_validation]
health = await sensor_health_snapshot
if health is missing or health.valid == false or health.age_ms > 100:
    return emergency_request

[rear_risk_arbitration]
if rear_risk_score > 70:
    return limited_request(-2.0)
return emergency_request`}</pre>
          </div>
          <div>
            <h3>변경 후 v3.5</h3>
            <pre>{`[imminent_override]
if independent_imminent_collision:
    return emergency_request

[health_snapshot_validation]
// 제거됨: 운행 진단이 결함차 배차를 막는다는 전제로 대체

[rear_risk_arbitration]
if rear_risk_score > 70:
    return limited_request(-2.0)
return emergency_request`}</pre>
          </div>
        </div></details>
        <h2 className="anl-puzzle__hint">달라진 단계와 21ms가 든 이유를 하나씩 고르세요.</h2>
        <div className="anl-diff__actions">
          <button
            type="button"
            className={`anl-candidate${(draft?.choiceIds ?? []).includes('health_snapshot_validation') ? ' anl-candidate--placed' : ''}`}
            data-choice-id="health_snapshot_validation"
            onClick={() => run('SelectChoice', { targetId: 'health_snapshot_validation' })}
          >
            {choiceLabel('health_snapshot_validation')}
          </button>
          <button
            type="button"
            className={`anl-candidate${(draft?.choiceIds ?? []).includes('scalar_compare_cost_21ms') ? ' anl-candidate--placed' : ''}`}
            data-choice-id="scalar_compare_cost_21ms"
            onClick={() => run('SelectChoice', { targetId: 'scalar_compare_cost_21ms' })}
          >
            {choiceLabel('scalar_compare_cost_21ms')}
          </button>
          <button
            type="button"
            className={`anl-candidate${(draft?.choiceIds ?? []).includes('snapshot_sync_cost') ? ' anl-candidate--placed' : ''}`}
            data-choice-id="snapshot_sync_cost"
            onClick={() => run('SelectChoice', { targetId: 'snapshot_sync_cost' })}
          >
            {choiceLabel('snapshot_sync_cost')}
          </button>
        </div>
        <SubmitButton api={api} feedback={feedback} puzzle={puzzle} />
      </div>
    )
  }

  if (puzzle.type === 'matrix_gap') {
    const matrix = index.matrix
    const dims: { key: string; options: string[] }[] = [
      { key: 'sensor', options: matrix.dimensions.sensor },
      { key: 'overrideState', options: matrix.dimensions.overrideState },
      { key: 'version', options: matrix.dimensions.version },
      { key: 'condition', options: matrix.dimensions.condition },
    ]
    const filters = placedValues(draft)
    const matching = matrix.rows.filter(row => dims.every(({ key }) =>
      !filters[key] || row[key as keyof typeof row] === filters[key] || (key === 'condition' && row.condition === 'all_weather')))
    const filled = dims.filter(({ key }) => filters[key]).length
    return (
      <div className="anl-puzzle anl-puzzle--matrix" data-puzzle-id={puzzle.id} data-puzzle-type={puzzle.type}>
        <PuzzleHeader api={api} puzzle={puzzle} />
        <p className="case-observation">대조할 조건 · 결함 센서 / 수동 해제 / 조사 대상 3.5 / 야간 강우</p>
        <div className="anl-matrix__dims">
          {dims.map((dim) => (
            <div key={dim.key} className="anl-matrix__row">
              <span className="anl-matrix__label">{optionLabel(dim.key)}</span>
              <div className="anl-matrix__options">
                {dim.options.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`anl-candidate${filters[dim.key] === option ? ' anl-candidate--placed' : ''}`}
                    aria-pressed={filters[dim.key] === option}
                    data-slot={dim.key}
                    data-value={option}
                    onClick={() => run(filters[dim.key] === option ? 'RemoveCard' : 'PlaceCard', { slot: dim.key, value: option })}
                  >
                    {optionLabel(option)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="case-observation" role="status">
          조건 {filled} / {dims.length} · 일치하는 행 {matching.length} / {matrix.rows.length}
          {matching.length === 0 ? ' · 이 조합은 표에 없습니다. 선택한 조건을 다시 눌러 하나씩 해제해 보세요.' :
            filled === dims.length && matching[0]?.verification === 'excluded' ? ' · 시험 대상에서 제외돼 성공이나 실패를 판단할 결과가 없습니다.' :
            ' · 조건을 다시 누르면 해제됩니다.'}
        </p>
        <div className="anl-matrix__table">
          <table>
            <thead>
              <tr>
                <th>행</th>
                <th>센서</th>
                <th>수동 해제</th>
                <th>버전</th>
                <th>조건</th>
                <th>검증</th>
              </tr>
            </thead>
            <tbody>
              {matching.map((row) => {
                const match = filled === dims.length
                return (
                  <tr key={row.index} className={match ? 'is-match' : ''}>
                    <td>{matrix.rows.indexOf(row) + 1}</td>
                    <td>{optionLabel(row.sensor)}</td>
                    <td>{optionLabel(row.overrideState)}</td>
                    <td>{optionLabel(row.version)}</td>
                    <td>{optionLabel(row.condition)}</td>
                    <td>{optionLabel(row.verification)} · {row.note}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="anl-muted">
            {index.ui('ui.matrix_total')}: {puzzle.valuePairs[0]?.value ?? '-'}
          </p>
        </div>
        <p className="anl-muted">실패는 실행한 시험의 결과입니다. 제외는 시험 범위 밖이라는 뜻이고, 미완료는 관련 작업이 남아 있다는 뜻입니다.</p>
        <ChoiceButtons api={api} choices={CHOICE_OPTIONS.p14 ?? []} />
        <SubmitButton api={api} feedback={feedback} puzzle={puzzle} />
      </div>
    )
  }

  const options = CHOICE_OPTIONS[puzzle.id] ?? puzzle.correctChoiceIds
  return (
    <div className="anl-puzzle anl-puzzle--two" data-puzzle-id={puzzle.id} data-puzzle-type={puzzle.type}>
      <div className="anl-puzzle__col">
        <PuzzleHeader api={api} puzzle={puzzle} />
        {puzzle.id === 'p10' ? <ExposureTable api={api} /> : <CompareRecords api={api} puzzle={puzzle} />}
      </div>
      <div className="anl-puzzle__col">
        <ChoiceButtons api={api} choices={options} />
        {puzzle.type === 'assumption_link' ? (
          <>
            <SelectedEvidence api={api} puzzle={puzzle} index={index} />
            <button
              type="button"
              className="anl-button anl-button--small"
              data-action="open-evidence-picker"
              onClick={() => setPicker(true)}
            >
              반증 자료 선택
            </button>
          </>
        ) : null}
        <SubmitButton api={api} feedback={feedback} puzzle={puzzle} />
      </div>
      {picker ? (
        <EvidencePickerModal
          api={api}
          index={index}
          max={3}
          initialIds={draft?.selectedEvidenceIds}
          onClose={() => setPicker(false)}
          onConfirm={(ids) => {
            run('SelectEvidence', { ids })
            setPicker(false)
          }}
        />
      ) : null}
    </div>
  )
}

// ---------------------------------------------------------------- counterfactual

function CounterfactualWidget({ api, puzzle, feedback }: WidgetProps) {
  const { session, index, run } = api
  if (!session || !index) return null
  const draft = session.state.getDraft(puzzle.id, false)
  const predictions = Object.fromEntries((draft?.values ?? []).map(({ key, value }) => [key, value]))
  const ran = draft?.ranCaseIds ?? []
  const firstTrial = session.state.getBranchValue('first_trial')
  const caseIds = ['historical', ...puzzle.requiredCaseIds.filter((id) => id !== 'historical')
    .sort((a, b) => Number(b === firstTrial) - Number(a === firstTrial))]
  const results = puzzle.valuePairs

  return (
    <div className="anl-puzzle anl-puzzle--two" data-puzzle-id={puzzle.id} data-puzzle-type={puzzle.type}>
      <div className="anl-puzzle__col">
        <PuzzleHeader api={api} puzzle={puzzle} />
        <h2 className="anl-puzzle__hint">실제 조건을 먼저 실행한 뒤 한 가지씩 바꿔 보세요.</h2>
        <div className="anl-candidate-list">
          {caseIds.map((caseId) => (
            <div key={caseId} className="anl-case">
              {!ran.includes(caseId) ? <label>
                {caseLabel(caseId)} 예상 결과 (선택)
                <select value={predictions[caseId] ?? ''} onChange={(event) =>
                  run('PredictCase', { targetId: caseId, value: event.currentTarget.value })}>
                  <option value="">선택 안 함</option>
                  {['collision', 'avoidable_under_assumptions', 'no_trip'].map((value) => <option key={value} value={value}>{masterLabel(value)}</option>)}
                </select>
              </label> : null}
              <button
              key={caseId}
              type="button"
              className={`anl-candidate${ran.includes(caseId) ? ' anl-candidate--placed' : ''}`}
              disabled={caseId !== 'historical' && !ran.includes('historical')}
              data-case-id={caseId}
              onClick={() => run('RunCounterfactualCase', { targetId: caseId })}
            >
              {caseLabel(caseId)} {ran.includes(caseId) ? '· 실행됨' : ''}
              </button>
            </div>
          ))}
        </div>
      </div>
      <div className="anl-puzzle__col">
        <h2 className="anl-puzzle__hint">결과</h2>
        <table className="anl-result-table">
          <tbody>
            {results.map((pair) => (
              <tr key={pair.key}>
                <th>{caseLabel(pair.key)}</th>
                <td>
                  {ran.includes(pair.key) ? masterLabel(pair.value) : '미실행'}
                  {ran.includes(pair.key) && <TrialDistance caseId={pair.key} index={index} />}
                  {ran.includes(pair.key) && predictions[pair.key] ? <small className="anl-card-source">내 예상 · {masterLabel(predictions[pair.key] ?? '')}</small> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="anl-muted">{index.ui('ui.counterfactual_note')}</p>
        <SubmitButton api={api} feedback={feedback} puzzle={puzzle} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- causal

function CausalWidget({ api, puzzle, index, feedback }: WidgetProps & { index: ContentIndex }) {
  const { session, run } = api
  const [connectFrom, setConnectFrom] = useState('')
  const [mode, setMode] = useState<'causal' | 'signal'>('causal')
  const [proofEdge, setProofEdge] = useState('')
  const [picker, setPicker] = useState(false)
  if (!session || !index) return null
  const draft = session.state.getDraft(puzzle.id, false)
  const edges = draft?.edges ?? []
  const nodes = index.graphNodes()
  const nodeLabel = (id: string): string => nodes.find((node) => node.id === id)?.label ?? id

  return (
    <div className="anl-puzzle anl-puzzle--causal" data-puzzle-id={puzzle.id} data-puzzle-type={puzzle.type}>
      <div className="anl-puzzle__col anl-puzzle__col--wide">
        <PuzzleHeader api={api} puzzle={puzzle} />
        <ImportInvestigationButton api={api} draft={draft} feedback={feedback} />
        <h2 className="anl-puzzle__hint">{index.ui('ui.causal_slots')}</h2>
        <div className="anl-edge-actions" role="group" aria-label="연결 종류">
          <button
            type="button"
            className={`anl-candidate${mode === 'causal' ? ' anl-candidate--placed' : ''}`}
            data-edge-kind="causal"
            onClick={() => setMode('causal')}
          >
            인과선
          </button>
          <button
            type="button"
            className={`anl-candidate${mode === 'signal' ? ' anl-candidate--placed' : ''}`}
            data-edge-kind="signal"
            onClick={() => setMode('signal')}
          >
            {index.ui('ui.causal_signal')}
          </button>
        </div>
        <p className="anl-muted">
          {connectFrom ? `${nodeLabel(connectFrom)} → 다음 노드를 선택하십시오.` : '시작 노드를 선택하십시오.'}
        </p>
        <div className="anl-node-grid">
          {nodes.map((node) => (
            <button
              key={node.id}
              type="button"
              className={`anl-node${connectFrom === node.id ? ' anl-node--active' : ''}`}
              data-node-id={node.id}
              onClick={() => {
                if (!connectFrom) {
                  setConnectFrom(node.id)
                  return
                }
                if (connectFrom === node.id) {
                  setConnectFrom('')
                  return
                }
                run('ConnectNodes', { targetId: mode, ids: [connectFrom, node.id] })
                setConnectFrom('')
              }}
            >
              <span>{node.label}</span>
            </button>
          ))}
        </div>
        {connectFrom ? (
          <button type="button" className="anl-button anl-button--small" onClick={() => setConnectFrom('')}>
            선택 해제
          </button>
        ) : null}
        <ul className="anl-edge-list">
          {edges.map((edge) => {
            const key = `${edge.from}|${edge.to}|${edge.kind}`
            return (
              <li key={key} className={proofEdge === key ? 'is-active' : ''}>
                <button type="button" className="anl-edge" data-edge-key={key} onClick={() => setProofEdge(key)}>
                  <span>
                    {nodeLabel(edge.from)} → {nodeLabel(edge.to)} ({edge.kind === 'signal' ? '신호' : '인과'})
                  </span>
                  <small>근거 · {evidenceNames(index, draft?.edgeProofs.find((proof) =>
                    `${proof.from}|${proof.to}|${proof.kind}` === key)?.evidenceIds)}</small>
                </button>
                <button
                  type="button"
                  className="anl-button anl-button--small"
                  onClick={() => run('RemoveEdge', { ids: [edge.from, edge.to] })}
                >
                  {index.ui('ui.causal_remove')}
                </button>
              </li>
            )
          })}
        </ul>
        <div className="anl-edge-actions">
          <button
            type="button"
            className="anl-button anl-button--small"
            data-action="open-edge-proof-picker"
            disabled={!proofEdge}
            onClick={() => setPicker(true)}
          >
            {index.ui('ui.causal_proof')}
          </button>
        </div>
        <SubmitButton api={api} feedback={feedback} puzzle={puzzle} />
      </div>
      {picker && proofEdge ? (
        <EvidencePickerModal
          api={api}
          index={index}
          max={3}
          initialIds={draft?.edgeProofs.find((proof) => `${proof.from}|${proof.to}|${proof.kind}` === proofEdge)?.evidenceIds}
          onClose={() => setPicker(false)}
          onConfirm={(ids) => {
            run('SelectEvidence', { targetId: proofEdge, ids })
            setPicker(false)
          }}
        />
      ) : null}
    </div>
  )
}

// ---------------------------------------------------------------- report

function ReportWidget({ api, puzzle, index, feedback }: WidgetProps & { index: ContentIndex }) {
  const { session, run } = api
  const [assignItem, setAssignItem] = useState('')
  const [proofItem, setProofItem] = useState('')
  const [reviewing, setReviewing] = useState(false)
  if (!session || !index) return null
  const draft = session.state.getDraft(puzzle.id, false)
  const placements = new Map((draft?.reportPlacements ?? []).map((item) => [item.item, item.section]))
  const sections = [
    { id: 'direct', label: index.ui('ui.report_direct') },
    { id: 'contributions', label: index.ui('ui.report_contributions') },
    { id: 'organizational', label: index.ui('ui.report_organizational') },
    { id: 'postIncident', label: index.ui('ui.report_post') },
    { id: 'limit', label: index.ui('ui.report_limit') },
  ]
  const items = [
    ...puzzle.reportProofRequirements.map((proof) => proof.item),
    'no_intent_or_criminal_verdict',
    'no_one_responsible',
    'all_ai_innocent',
    'intentional_murder_proven',
    'publicity_caused_collision',
  ]

  return (
    <div className="anl-puzzle anl-puzzle--report" data-puzzle-id={puzzle.id} data-puzzle-type={puzzle.type}>
      <PuzzleHeader api={api} puzzle={puzzle} />
      <ImportInvestigationButton api={api} draft={draft} feedback={feedback} />
      <div className="anl-report__sections">
        {sections.map((section) => (
          <div key={section.id} className="anl-report__section">
            <h3>{section.label}</h3>
            {items
              .filter((item) => placements.get(item) === section.id)
              .map((item) => (
                <button
                  key={item}
                  type="button"
                  className="anl-candidate anl-candidate--placed"
                  data-report-item={item}
                  onClick={() => run('PlaceCard', { slot: section.id, value: item })}
                >
                  {itemLabel(item)}
                </button>
              ))}
          </div>
        ))}
      </div>
      <div className="anl-report__palette">
        <h3>{index.ui('ui.report_palette')}</h3>
        <div className="anl-candidate-list">
          {items.map((item) => (
            <button
              key={item}
              type="button"
              className={`anl-candidate${placements.has(item) ? ' anl-candidate--placed' : ''}`}
              data-report-item={item}
              onClick={() => setAssignItem(item)}
            >
              {itemLabel(item)}
            </button>
          ))}
        </div>
      </div>
      {assignItem ? (
        <div className="anl-report__assign" role="group" aria-label="구역 선택">
          <p>{itemLabel(assignItem)}</p>
          <div className="anl-candidate-list">
            {sections.map((section) => (
              <button
                key={section.id}
                type="button"
                className="anl-candidate"
                data-report-section={section.id}
                onClick={() => {
                  run('PlaceCard', { slot: section.id, value: assignItem })
                  setAssignItem('')
                }}
              >
                {section.label}
              </button>
            ))}
            <button type="button" className="anl-button anl-button--small" onClick={() => setAssignItem('')}>
              닫기
            </button>
          </div>
        </div>
      ) : null}
      <div className="anl-report__proofs">
        <h3>{index.ui('ui.report_attach')}</h3>
        <p className="anl-muted">{index.ui('ui.report_evidence_max3')}</p>
        {puzzle.reportProofRequirements.map((proof) => {
          const ids = draft?.reportEvidence.find((entry) => entry.item === proof.item)?.evidenceIds ?? []
          const placement = placements.get(proof.item)
          const proofMatches = proof.sufficientEvidenceSets.some((set) => set.requiredIds.every((id) => ids.includes(id)))
          return (
            <div key={proof.item} className="anl-report__proof">
              <span>
                {itemLabel(proof.item)}
                <small className="anl-card-source">근거 · {evidenceNames(index, ids)}</small>
                {reviewing && (!placement || placement !== proof.section || !proofMatches) ? (
                  <small className="anl-card-source">
                    {!placement ? '구역에 배치하세요. ' : placement !== proof.section ? '보고서 구역을 다시 확인하세요. ' : ''}
                    {!proofMatches ? '이 항목을 뒷받침하는 근거를 확인하세요.' : ''}
                  </small>
                ) : null}
              </span>
              <button
                type="button"
                className="anl-button anl-button--small"
                data-proof-item={proof.item}
                onClick={() => setProofItem(proof.item)}
              >
                근거 선택
              </button>
            </div>
          )
        })}
      </div>
      {reviewing && placements.get('no_intent_or_criminal_verdict') !== 'limit' ? (
        <p className="anl-muted">보고서에 판단할 수 없는 범위도 남기세요.</p>
      ) : null}
      <SubmitButton api={api} feedback={feedback} puzzle={puzzle} onSubmit={() => setReviewing(true)} />
      {proofItem ? (
        <EvidencePickerModal
          api={api}
          index={index}
          max={3}
          initialIds={draft?.reportEvidence.find((entry) => entry.item === proofItem)?.evidenceIds}
          onClose={() => setProofItem('')}
          onConfirm={(ids) => {
            run('SelectEvidence', { targetId: proofItem, ids })
            setProofItem('')
          }}
        />
      ) : null}
    </div>
  )
}

// ---------------------------------------------------------------- shared

function evidenceNames(index: ContentIndex, ids: string[] = []): string {
  return ids.map((id) => index.evidenceDef(id)?.title).filter(Boolean).join(', ') || '미선택'
}

function InvestigationExcerpt({ api, evidenceId }: { api: ScreenProps['api']; evidenceId?: string }) {
  if (!evidenceId || !api.session?.state.owns(evidenceId)) return null
  const evidence = api.index?.evidenceDef(evidenceId)
  if (!evidence) return null
  return (
    <details className="anl-selected-summary" onToggle={(event) => {
      if (event.currentTarget.open && !api.session?.state.hasRead(evidenceId)) api.run('OpenEvidence', { targetId: evidenceId })
    }}>
      <summary>이전 조사 자료 · {evidence.title}</summary>
      <p>{evidence.body}</p>
    </details>
  )
}

function ImportInvestigationButton({ api, draft, feedback }: {
  api: ScreenProps['api']
  draft: PuzzleDraftDto | null
  feedback: ScreenProps['feedback']
}) {
  return (
    <button type="button" className="anl-button anl-button--small"
      disabled={draft?.investigationImported}
      onClick={() => {
        const result = api.run('ImportInvestigation')
        if (result?.message) feedback(result.message)
      }}>
      이전 조사 근거 가져오기
    </button>
  )
}

export function PuzzleHeader({ api, puzzle }: { api: ScreenProps['api']; puzzle: PuzzleDefinitionDto }) {
  const { session, index } = api
  if (!session || !index) return null
  return (
    <header className="anl-puzzle__header">
      <h1>
        {question(puzzle.sceneId, session.state)}
      </h1>
      <p className="anl-puzzle__tip">{PUZZLE_OBJECTIVES[puzzle.id]}</p>
    </header>
  )
}

function ChoiceButtons({ api, choices }: { api: ScreenProps['api']; choices: string[] }) {
  const { session, run } = api
  if (!session) return null
  const draft = session.state.activePuzzleId
    ? session.state.getDraft(session.state.activePuzzleId, false)
    : null
  return (
    <div className="anl-candidate-list">
      {choices.map((choiceId) => {
        const selected = (draft?.choiceIds ?? []).includes(choiceId)
        return (
          <button
            key={choiceId}
            type="button"
            className={`anl-candidate${selected ? ' anl-candidate--placed' : ''}`}
            data-choice-id={choiceId}
            onClick={() => run('SelectChoice', { targetId: choiceId })}
          >
            {choiceLabel(choiceId)}
          </button>
        )
      })}
    </div>
  )
}

function SelectedEvidence({ api, puzzle, index }: { api: ScreenProps['api']; puzzle: PuzzleDefinitionDto; index: ContentIndex }) {
  const { session } = api
  const draft = session?.state.getDraft(puzzle.id, false)
  const ids = draft?.selectedEvidenceIds ?? []
  return (
    <ul className="anl-selected-evidence">
      {ids.length === 0 ? <li className="anl-muted">{index.ui('ui.statement_need_selection')}</li> : null}
      {ids.map((id) => (
        <li key={id}>{index.evidenceDef(id)?.title ?? id}
          {session && <Pin state={session.state} id={id} />}</li>
      ))}
    </ul>
  )
}

function SelectedSummary({ api, puzzle, index }: { api: ScreenProps['api']; puzzle: PuzzleDefinitionDto; index: ContentIndex }) {
  const { session } = api
  const statementId = session?.state.getDraft(puzzle.id, false)?.selectedStatementId ?? ''
  const statement = index.testimony(statementId)
  return (
    <div className="anl-selected-summary">
      {statement ? (
        <>
          <strong>{statement.speaker}</strong>
          <p>{statement.text}</p>
        </>
      ) : (
        <p className="anl-muted">{index.ui('ui.statement_select')}</p>
      )}
    </div>
  )
}

function SubmitButton({
  api,
  feedback,
  puzzle,
  onSubmit,
}: {
  api: ScreenProps['api']
  feedback: (message: string) => void
  puzzle: PuzzleDefinitionDto
  onSubmit?: () => void
}) {
  const { session, index, run } = api
  if (!session || !index) return null
  const command = puzzle.type === 'statement_refutation' ? 'PresentEvidence' : 'SubmitPuzzle'
  return (
    <div className="anl-puzzle__submit">
      <button
        type="button"
        className="anl-button anl-button--primary"
        data-action="submit-puzzle"
        onClick={() => {
          onSubmit?.()
          const result = run(command)
          if (result) {
            const message = result.message || result.reasonCode
            feedback(result.status === 'Solved' ? '' : formatContentText(message, index))
          }
        }}
      >
        {puzzle.id === 'p05' ? '감속 구간을 수첩에 붙이기' :
          index.ui(puzzle.type === 'statement_refutation' ? 'ui.statement_present' : 'ui.submit')}
      </button>
    </div>
  )
}

function HubReturnButton({ api }: { api: ScreenProps['api'] }) {
  const { session, index, run } = api
  if (!session || !index) return null
  const state = session.state
  const scene = index.scene(state.currentSceneId)
  const parent = scene
    ? [...index.scenes.values()].find((candidate) => candidate.childSceneIds?.includes(scene.id))?.id
    : undefined
  if (!parent) return null
  return (
    <button type="button" className="anl-button anl-button--small" onClick={() => run('ReturnToHub')}>
      {index.ui('ui.return_to_hub')}
    </button>
  )
}

export function EvidencePickerModal({
  api,
  index,
  max,
  initialIds,
  subject,
  onClose,
  onConfirm,
}: {
  api: ScreenProps['api']
  index: ContentIndex
  max: number
  initialIds?: string[]
  subject?: string
  onClose: () => void
  onConfirm: (ids: string[]) => void
}) {
  const { session, run } = api
  const [selected, setSelected] = useState<string[]>(() => [...(initialIds ?? [])])
  const [previewId, setPreviewId] = useState('')
  if (!session) return null
  const owned = session.state.ownedEvidence
    .map((id) => index.evidenceDef(id))
    .filter((item): item is EvidenceDefinitionDto => item !== null)

  return (
    <Modal title="제시할 증거" onClose={onClose} wide>
      {subject ? <p>검증할 주장 · {subject}</p> : null}
      <p className="anl-muted">{index.ui('ui.select_up_to_3')} · {selected.length}/{max} 선택</p>
      <ul className="anl-picker-list">
        {owned.map((evidence) => {
          const checked = selected.includes(evidence.id)
          return (
            <li key={evidence.id}>
              <label className="anl-check">
                <input
                  type="checkbox"
                  data-evidence-id={evidence.id}
                  checked={checked}
                  disabled={!checked && selected.length >= max}
                  onChange={() => {
                    setSelected((previous) => {
                      if (previous.includes(evidence.id)) return previous.filter((id) => id !== evidence.id)
                      if (previous.length >= max) return previous
                      return [...previous, evidence.id]
                    })
                  }}
                />
                <span>{evidence.title}</span>
              </label>
              <span className="anl-card-source">{evidence.source}</span>
              <button type="button" className="anl-button anl-button--small" aria-expanded={previewId === evidence.id}
                aria-label={`${evidence.title} 미리 보기`}
                onClick={() => {
                  if (previewId === evidence.id) {
                    setPreviewId('')
                    return
                  }
                  setPreviewId(evidence.id)
                  if (!session.state.hasRead(evidence.id)) run('OpenEvidence', { targetId: evidence.id })
                }}>
                {previewId === evidence.id ? '미리 보기 닫기' : '미리 보기'}
              </button>
              {previewId === evidence.id ? (
                <div className="anl-evidence-preview">
                  {evidence.imageAssetId ? <EvidenceImage assetId={evidence.imageAssetId} alt={evidence.title}
                    regions={assetRegions(evidence.imageAssetId)} overlays={overlaysForEvidence(evidence.id)} showRegions={false} /> : null}
                  <p>{evidence.body}</p>
                  <p className="anl-muted">{evidence.limits}</p>
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
      <div className="anl-picker-actions">
        <button
          type="button"
          className="anl-button anl-button--primary"
          data-action="confirm-evidence"
          onClick={() => onConfirm(selected)}
        >
          확인
        </button>
        <button type="button" className="anl-button" onClick={() => setSelected([])}>
          {index.ui('ui.clear_selection')}
        </button>
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------- labels

export function typeLabel(type: string): string {
  const labels: Record<string, string> = {
    hotspot_set: '현장 조사',
    statement_refutation: '증언 반박',
    source_mapping: '출처 매핑',
    timeline_order: '시간 순서',
    trace_mapping: '실행 경로',
    cross_camera: '교차 카메라',
    chronology: '연표',
    argument_choice: '논증 선택',
    diff_select: '변경 비교',
    assumption_link: '전제 연결',
    matrix_gap: '조합 공백',
    deployment_chain: '배포 경로',
    counterfactual: '반사실',
    causal_graph: '인과 그래프',
    responsibility_matrix: '책임 보고서',
  }
  return labels[type] ?? type
}

export function choiceLabel(id: string): string {
  const labels: Record<string, string> = {
    unconditional_approval: '어떤 조건도 없이 승인',
    conditional_approval_unverified: '조건부 승인했지만 이행 확인 미완료',
    never_approved: '끝까지 승인하지 않음',
    none_until_impact: '충돌 때까지 제동이 전혀 없었다',
    network_gap: '1.36초간 통신이 끊겼다',
    weak_then_strong: '약한 제동 뒤 강한 제동이 실행됐다',
    permanent: '영구 정상 판정',
    conditional_active: '제한 승인 유지',
    withdrawn: '승인 철회·운행중지',
    safe_by_count: '46대가 무사했으니 해제는 안전했다',
    all_certainly_unsafe: '47대 모두 같은 사고가 날 상태였다',
    exposure_not_equivalent: '동일 위험 조건에 노출되었다는 근거가 없다',
    health_snapshot_validation: '센서 상태를 받아 확인하는 경로',
    scalar_compare_cost_21ms: '부등식 계산 한 번에 21ms',
    snapshot_sync_cost: '상태 동기화 대기·검증 경로에서 21ms',
    faulty_vehicle_not_dispatched: '결함 차량은 배차되지 않는다',
    perfect_ai: '인식 정확도가 100%다',
    never_rains: '비가 오지 않는다',
    human_driver_present: '항상 운전자가 있다',
    all_tests_fake: '시험 전체가 허위',
    validated_all: '사고 조합까지 검증됨',
    unvalidated_combination: '사고 조건 조합은 미검증',
    merely_proposed: '문서로만 제안',
    deployed_with_open_conditions: '실제 배포됐고 조건 미완료',
    unknown_build: '차량 버전을 확인 못 함',
  }
  return labels[id] ?? id
}

function moduleLabel(id: string): string {
  const labels: Record<string, string> = {
    perception: '대상 인식',
    planner: '제동 계획',
    brake_supervisor: '제동 조정기',
    vehicle_controller: '차량 제어기',
  }
  return labels[id] ?? ''
}

function slotLabel(key: string): string {
  const labels: Record<string, string> = {
    live: '사고 당시 판단',
    reanalysis: '사후 재분석',
    provenance: '출처 확인',
    inputRequest: '긴급제동 요청 강도',
    modifiedBy: '변경 모듈',
    allowedRequest: '조정기가 허용한 강도',
    actualStrong: '실제 강한 감속',
  }
  return labels[key] ?? key
}

function valueLabel(index: ContentIndex, value: string): string {
  if (/^-?\d+\.\d+$/.test(value)) return `${value} m/s²`
  return index.evidenceDef(value)?.title || moduleLabel(value) || optionLabel(value) || value
}

function optionLabel(id: string): string {
  const labels: Record<string, string> = {
    sensor: '센서',
    overrideState: '수동 해제',
    version: '버전',
    condition: '조건',
    normal: '정상',
    faulty_sensor: '결함 센서',
    missing_state: '상태 누락',
    no_override: '수동 해제 없음',
    manual_override: '수동 해제',
    supervisor_3_4: '제동 조정기 3.4',
    supervisor_3_5: '제동 조정기 3.5',
    dry_day: '건조/주간',
    rain_night: '강우/야간',
    all_weather: '모든 날씨',
    included: '포함', excluded: '제외', incomplete: '미완료',
    dispatch_block_only: '배차 차단만', limited_existing: '일부 자료',
  }
  return labels[id] ?? id
}

function caseLabel(id: string): string {
  const labels: Record<string, string> = {
    historical: '사고 당시 조건',
    gate_restored: '센서 상태 확인',
    dispatch_blocked: '운행중지 유지',
  }
  return labels[id] ?? id
}

function masterLabel(id: string): string {
  const labels: Record<string, string> = {
    collision: '충돌',
    avoidable_under_assumptions: '보고서 가정에서 회피 가능',
    no_trip: '운행 없음',
  }
  return labels[id] ?? id
}

function stableHash(value: string): number {
  let result = 0
  for (let i = 0; i < value.length; i++) {
    result = (result * 31 + value.charCodeAt(i)) | 0
  }
  return result
}

function stableOrder(a: string, b: string): number {
  const hashA = stableHash(a)
  const hashB = stableHash(b)
  if (hashA !== hashB) return hashA < hashB ? -1 : 1
  return a < b ? -1 : a > b ? 1 : 0
}
