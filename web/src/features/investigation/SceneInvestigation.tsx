import { useEffect, useState } from 'react'
import type { GameSessionApi } from '../../app/useGameSession'
import type { GameState } from '../../core/state/gameState'
import type { ContentIndex } from '../../core/content/contentIndex'
import { allConditionsMet } from '../../core/conditions/conditionEvaluator'
import { canPresentRecord } from '../../core/conditions/branchProgress'
import { RECORDS } from '../../core/puzzles/radarRecovery'
import { RecordRecovery } from '../rearCamera/RecordRecovery'
import { destinations, findings, question } from './questions'
import { Sources, ZoomFrame, hasPin } from './EvidenceTrail'
import { Phases } from '../../core/state/gameState'
import './investigation.css'

export { Sources } from './EvidenceTrail'

interface Props {
  api: GameSessionApi
  state: GameState
  index: ContentIndex
}

export function FollowLeads({ api, state, index, close }: Props & { close?: () => void }) {
  const sceneId = state.currentSceneId
  const current = index.scene(sceneId)
  const atHub = current?.screenType === 'hub'
  const hub = atHub ? current : index.scene(api.session?.dispatcher.transitionAvailable().target)
  if (!hub || ![Phases.ReadyToExit, Phases.Completed, Phases.HubActive].some((phase) => phase === state.phase)) return null
  if (!atHub && (![...hub.childSceneIds, ...hub.optionalChildSceneIds].includes(sceneId) ||
      !state.isSceneCompleted(sceneId))) return null
  const leads = [...hub.childSceneIds, ...hub.optionalChildSceneIds].filter((id) =>
    id !== sceneId && (!state.isSceneCompleted(id) || canPresentRecord(id, state, index)) &&
    allConditionsMet(index.scene(id)?.entryConditions, state, index))
  return <>
    {hub.id === 's400' && !state.isSceneCompleted('s410') && state.isTopicVisited('s430_index_restored') &&
      <p className="anl-muted">승인자에게 물을 내용을 보관했습니다. 버전을 비교하면 박도윤과 면담할 수 있어요.</p>}
    <div className="case-leads">
      {leads.map((id) => <button key={id} className="anl-candidate" data-follow={id} type="button"
        onClick={() => {
          const result = api.run(atHub ? 'EnterScene' : 'FollowLead', { targetId: id })
          if (result?.status === 'Accepted') close?.()
        }}>
        <strong>{destinations[id]}{state.isSceneCompleted(id) ? ' · 추가 질문' : ''} →</strong>
        <span>{question(id, state)}</span>
      </button>)}
    </div>
  </>
}

export function Notebook({ api, state, index, close }: Props & { close: () => void }) {
  const pending = state.isPuzzleSolved('p02') && !state.isPuzzleSolved('p05')
  const timeline = state.isPuzzleSolved('p05')
  const pins = state.ownedEvidence.filter((id) => hasPin(state, id))
  const current = index.scene(state.currentSceneId)
  const sources = index.puzzle(state.activePuzzleId)?.requiredEvidenceIds ?? current?.requiredReadEvidenceIds ?? []
  return <div className="case-paper">
    <strong>{pending ? '경고가 있었는데 왜 마지막에야 감속을 느꼈을까?' : question(state.currentSceneId, state)}</strong>
    {pending && <Sources state={state} index={index} ids={['ev05']} />}
    {timeline && <details>
      <summary>확인한 질문 · 경고와 멈추는 느낌이 달랐던 이유</summary>
      <p>경고 1.79초 전 → 약한 감속 1.74초 전 → 강한 감속 0.46초 전</p>
      <Sources state={state} index={index} ids={['ev05','ev08','ev34']} />
    </details>}
    <Sources state={state} index={index} ids={sources.filter((id) => !pending || id !== 'ev05')} />
    {pins.length > 0 && <details>
      <summary>내가 표시한 근거 · {pins.length}개</summary>
      <Sources state={state} index={index} ids={pins} />
    </details>}
    <FollowLeads api={api} state={state} index={index} close={close} />
  </div>
}

export function SignalOverlay({ api, state }: Pick<Props, 'api' | 'state'>) {
  const second = Number(state.getDraft('p01', false)?.comparisonWindowId || 6)
  const mark = (value: number) => {
    if (value !== 17) api.run('SelectComparisonWindow', { targetId: String(value) })
    if (value === 17 && !state.getBranchValue('s110_signal')) api.run('MarkObservation', { targetId: 'signal', numeric: value })
  }
  return <section className="case-paper">
    <p>{state.getBranchValue('s010_umbrella') ? '귀갓길에 본 검은 우산이다. ' : ''}충돌 핀을 23시 42분 17초에 맞춰 보세요.</p>
    <div className="case-signal">
      <span>09초</span><strong>보행 신호</strong><span>21초</span>
    </div>
    <input type="range" aria-label="신호 기록의 충돌 핀" min={5} max={25} value={second}
      onChange={(event) => mark(event.currentTarget.valueAsNumber)} />
    <button className="anl-button" type="button" onClick={() => mark(17)}>영상 시각 겹치기 · 17초</button>
    <p role="status">{second === 17 ? '충돌 시각은 보행이 허용된 구간 안에 있습니다.' : '현재 위치 · ' + second + '초'}</p>
  </section>
}

export function RevisionOverlay({ api, state }: Pick<Props, 'api' | 'state'>) {
  const [amount, setAmount] = useState(state.getBranchValue('s540_revision') ? 100 : 0)
  function reveal(value: number) {
    setAmount(value)
    if (value >= 70 && !state.getBranchValue('s540_revision')) {
      const result = api.run('MarkObservation', { targetId: 'revision', value: 'draft' })
      if (result?.status === 'Accepted') api.run('ContinueScene')
    }
  }
  return <section className="case-paper">
    <p>가림막을 밀어 최종본 아래의 초안을 확인하세요.</p>
    <div className="case-revision">
      <div>06:45 초안 <mark>사후 재분석</mark> · 41%</div>
      <div style={{ clipPath: 'inset(0 0 0 ' + amount + '%)' }}>07:10 승인 · UNKNOWN · 41%</div>
    </div>
    <input type="range" min={0} max={100} value={amount} aria-label="발표문 가림막"
      onChange={(event) => reveal(event.currentTarget.valueAsNumber)} />
    <div className="case-controls">
      <button type="button" className="anl-button" onClick={() => reveal(0)}>최종본</button>
      <button type="button" className="anl-button" onClick={() => reveal(100)}>초안 보기</button>
    </div>
    {state.getBranchValue('s540_revision') && <p role="status">07:03 표기 삭제 요청 → 07:10 한서진 승인. 첫 발표표와 함께 심리에서 제시할 수 있습니다.</p>}
  </section>
}

export function SceneInvestigation(props: Props) {
  const { api, state, index } = props
  const id = state.currentSceneId
  const record = RECORDS[id]
  const required = index.scene(id)?.requiredReadEvidenceIds ?? []
  const firstTrial = state.getBranchValue('first_trial')
  return <>
    {required.length > 0 && <section className="case-paper">
      <p>{id === 's020' ? '두 자료에서 사고 시각과 회사가 발표한 수치를 표시하세요.' : '위험 보고의 권고와 회의에서 내린 결정을 각각 표시하세요.'}</p>
      {required.map((source) => {
        const text = index.evidenceDef(source)?.body
        const phrase: Record<string, string> = {
          ev01: '23:42:17.221', ev02: '41%', ev29: '운행 중지 또는 3.4 복귀 권고', ev30: '현행 제한 운영을 유지',
        }
        const highlight = phrase[source]
        const [before, after] = highlight ? text?.split(highlight) ?? [] : []
        return <button type="button" className="anl-candidate" key={source} aria-pressed={state.hasRead(source)}
          onClick={() => api.run('OpenEvidence', { targetId: source })}>
          <strong>{index.evidenceDef(source)?.title}</strong>
          <span>{after === undefined ? text : <>{before}<mark>{highlight}</mark>{after}</>}</span>
        </button>
      })}
      {required.every((source) => state.hasRead(source)) && <p role="status">
        {id === 's020' ? '41%는 사고 당시의 값일까? 발표표의 생성 시각은 다음 날이다.' : '서지원은 중지·복귀 권고를 확인하고 운영 유지를 결정했다. 두 문서를 심리 자료로 묶었다.'}
      </p>}
    </section>}
    {id === 's110' && <p className="case-observation">{state.getBranchValue('s110_signal')
      ? '신호 기록과 충돌 핀 일치 · 23:42:17.221은 보행 허용 구간입니다.'
      : '기존 조사 기록 · 전방 영상과 보행 신호 확보'}</p>}
    {id === 's540' && <RevisionOverlay api={api} state={state} />}
    {id === 's460' && <div className="case-controls">
      {['gate_restored', 'dispatch_blocked'].map((trial) =>
        <button key={trial} type="button" className="anl-candidate" aria-pressed={trial === firstTrial}
          onClick={() => api.run('MarkObservation', { targetId: trial })}>
          {trial === 'gate_restored' ? '센서 상태 확인부터 시험' : '운행중지 유지부터 시험'}
        </button>)}
    </div>}
    {id === 's520' && state.isPuzzleSolved('p05') && <section className="case-paper">
      <button type="button" className="anl-button" onClick={() => api.run('MarkObservation', { targetId: 'timing' })}>
        강나리와 경고·감속 시간표 보기
      </button>
      {state.getBranchValue('s520_timing') && <>
        <p>1.79초 전 경고 → 1.74초 전 약한 감속 → 0.46초 전 강한 감속</p>
        <p>“몸이 앞으로 쏠릴 만큼의 제동은 훨씬 늦었어요.”</p>
        <Sources state={state} index={index} ids={['ev05','ev08','ev34']} />
      </>}
    </section>}
    {id === 's170' && <p>긴급제동 요청부터 강한 감속까지 1.36초. 그 사이 약한 감속만 이어진 이유를 추적합니다.</p>}
    {id === 's600' && <ReviewBundles state={state} index={index} />}
    {record && state.isPuzzleSolved(record.puzzle) && <RecordRecovery record={record} api={api} />}
    {id === 's110' && state.isTopicVisited('s110_frames_restored') &&
      <Sources state={state} index={index} ids={['ev03']} />}
    {findings[id] && id !== 's540' && id !== 's110' && <p className="case-observation">{findings[id]}</p>}
    <FollowLeads {...props} />
  </>
}

export function ReviewBundles({ state, index }: Omit<Props, 'api'>) {
  return <div className="case-leads">
    {[
      { label: '도로에 나온 이유', ids: ['ev17','ev19','ev18'] },
      { label: '제동이 달라진 이유', ids: ['ev10','ev32','ev33'] },
      { label: '사고 뒤의 발표', ids: ['ev02','ev07','ev36'] },
    ].map(({ label, ids }) => <details key={label}>
      <summary>{label}</summary>
      <Sources state={state} index={index} ids={ids} />
    </details>)}
  </div>
}

export function BranchInvestigation({ state, api, index }: Props) {
  const scene = state.currentSceneId
  const observations: Record<string, [string, string, string][]> = {
    s240: [['vehicle','NV-017 · 전날과 사고 당일 겹치기','전날 09:14 운행중지 → 다음 날 23:42 사고. 그 사이의 상태 변경 이력이 필요하다.']],
    s330: [['read','“위험 보고를 읽었습니다.”','09:19 위험 확인 회신'],['released','“제가 다시 켰습니다.”','09:31 수동 해제 기록']],
    s340: [['road','도로에 나온 이유','재발 경고 뒤 운영팀장이 운행중지를 해제했다.'],['controller','남은 질문','유효하지 않은 신호를 왜 제동에 사용했을까?']],
  }
  if (scene === 's550') return <ReviewBundles state={state} index={index} />
  if (scene === 's440') return <Sources state={state} index={index} ids={['ev28']} />
  if (scene === 's130') return <Sources state={state} index={index}
    ids={state.isTopicVisited('s110_frames_restored') ? ['ev02','ev03','ev05'] : ['ev02','ev05']} />
  if (scene === 's210' || scene === 's230' || scene === 's411' || scene === 's420') {
    const record = scene === 's210' || scene === 's230' ? RECORDS.s220 : RECORDS.s430
    return record && state.isTopicVisited(record.topic) ? <p className="case-observation">{record.summary}</p> : null
  }
  if (!observations[scene]) return null
  return <div className="case-controls">
    {observations[scene].map(([key, label, note]) => {
      const marked = !!state.getBranchValue(scene + '_' + key)
      return <button type="button" key={key} className="anl-candidate" aria-pressed={marked}
        onClick={() => api.run('MarkObservation', { targetId: key })}>{label}{marked && <small>{note}</small>}</button>
    })}
  </div>
}

const replay = [
  ['보행자 판정', '1.84', 'ev06', 'ev_front_base'],
  ['긴급제동 요청', '1.82', 'ev06', 'ev_front_base'],
  ['후방 입력과 강도 제한', '1.80', 'ev10', 'ev_rear_empty'],
  ['약한 감속', '1.74', 'ev08', 'ev_cabin_base'],
  ['강한 감속', '0.46', 'ev08', 'cg_emergency_before'],
  ['충돌', '0.00', 'ev01', ''],
] as const

export function IncidentReplay({ state, index, initial = 0 }: Omit<Props, 'api'> & { initial?: number }) {
  const [pin, setPin] = useState(initial)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => {
      if (document.hidden || pin >= replay.length - 1) setPlaying(false)
      else setPin(pin + 1)
    }, 1700)
    return () => window.clearTimeout(timer)
  }, [playing, pin])
  const select = (position: number) => {
    setPlaying(false)
    setPin(position)
  }
  const [label, time, evidence, image] = replay[pin] ?? replay[0]
  return <section className="case-replay">
    <div>
      <div className="case-frame">
      {image && <ZoomFrame key={image} image={image} label={label} focus="58% 46%" />}
      <strong aria-live="polite">충돌 {time === '0.00' ? '시점' : time + '초 전'} · {label}</strong>
      </div>
      <div className="case-controls trial-controls">
        <button type="button" className="anl-button" onClick={() => {
          if (pin === replay.length - 1) setPin(0)
          setPlaying(!playing)
        }}>{playing ? '멈춤' : '기록 순서대로 재생'}</button>
        <button type="button" className="anl-button" onClick={() => select(0)}>처음으로</button>
      </div>
      {pin === 0 && state.getBranchValue('s110_signal') && <p className="pin-text">현장에서 맞춘 보행 신호 · 충돌 당시 통행 허용</p>}
      {pin === 2 && state.isTopicVisited('s220_radar_restored') && <p className="pin-text">복원한 전송 기록 · 같은 순간에 센서 경고도 전달됨</p>}
      {pin === 3 && state.getBranchValue('s120_warning') && <p className="pin-text">승객이 찍은 경고 · 약한 감속보다 0.05초 앞섰다.</p>}
      {pin === 4 && state.isPuzzleSolved('p05') && <p className="pin-text">수첩의 두 구간 · 제동 요청에서 강한 감속까지 1.36초</p>}
    </div>
    <div>
      <input type="range" min={0} max={5} value={pin} aria-label="사고 재구성 시각"
        onChange={(event) => select(event.currentTarget.valueAsNumber)} />
      <div className="case-controls">
        {replay.map(([name, seconds], i) => <button key={name} className="anl-candidate" type="button"
          aria-pressed={pin === i} onClick={() => select(i)}>{seconds}초 · {name}</button>)}
      </div>
      <Sources state={state} index={index} ids={pin === 2 ? [evidence, 'ev12', 'ev13','ev14'] :
        pin === 0 ? [evidence, 'ev03'] : pin === 3 ? [evidence, 'ev05'] : [evidence]} />
    </div>
  </section>
}
