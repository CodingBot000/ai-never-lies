import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import type { GameSessionApi } from '../../app/useGameSession'
import type { ContentIndex } from '../../core/content/contentIndex'
import type { PuzzleDefinitionDto, PuzzleDraftDto } from '../../core/content/dto'
import { itemLabel } from '../../shared/i18n/reportLabels'
import { hearingIssues, type HearingIssue } from '../../core/puzzles/puzzleEvaluator'
import { question } from '../investigation/questions'
import { Sources } from '../investigation/SceneInvestigation'

interface ReviewProps {
  api: GameSessionApi
  puzzle: PuzzleDefinitionDto
  draft: PuzzleDraftDto
  index: ContentIndex
  feedback: (text: string) => void
}

const joins = [
  {
    to: 'n_trusted_rear',
    title: '어째서 잘못된 후방 신호가 채택됐을까?',
    candidates: ['n_false_rear', 'n_override', 'n_gate_removed'],
    hint: '실제로 들어온 값과 그 값을 확인하던 절차를 연결하세요.',
  },
  {
    to: 'n_brake_limit',
    title: '두 경로가 어떻게 제동 제한으로 이어졌을까?',
    candidates: ['n_fault', 'n_onroad', 'n_trusted_rear'],
    hint: '차가 도로에 있었던 이유와 제동기가 사용한 입력을 하나씩 고르세요.',
  },
  {
    to: 'n_collision',
    title: '정지 거리를 바꾼 것은 무엇이었나?',
    candidates: ['n_request', 'n_brake_limit', 'n_override'],
    hint: '실제 감속과 대조시험을 비교하세요. 강한 제동을 늦춘 단계를 찾으세요.',
  },
]

function Connections({ api, puzzle, index, draft, feedback }: ReviewProps) {
  const label = (id: string) => index.graphNodes().find((node) => node.id === id)?.label
  const connected = (from: string, to: string) => draft.edges.some((edge) =>
    edge.from === from && edge.to === to && edge.kind === 'causal')
  const next = joins.find(({ to }) => puzzle.requiredEdges.some((edge) =>
    edge.kind === 'causal' && edge.to === to && !connected(edge.from, to)))
  const state = api.session!.state
  return <>
    <section className="case-paper">
      <strong>수첩에서 이어 온 경로 · {draft.edges.length} / {puzzle.requiredEdges.length}</strong>
      {draft.edges.map((edge) => {
        const proof = draft.edgeProofs.find((entry) => entry.from === edge.from && entry.to === edge.to && entry.kind === edge.kind)
        return <details key={edge.from + edge.to} className="hearing-link">
          <summary>{edge.kind === 'signal' ? '요청 신호 · ' : ''}{label(edge.from)} → {label(edge.to)}</summary>
          <Sources state={state} index={index} ids={proof?.evidenceIds ?? []} />
        </details>
      })}
    </section>
    <section className="case-paper">
      {next ? <>
        <h2>{next.title}</h2>
        <p>{next.hint}</p>
        {next.candidates.map((from) => <button key={from} type="button" data-join={from}
          disabled={connected(from, next.to)} aria-pressed={connected(from, next.to)} className="anl-candidate"
          onClick={() => {
            const result = api.run('ConnectNodes', { ids: [from, next.to], targetId: 'causal', value: 'notebook' })
            feedback(result?.status === 'Rejected' ? result.message : '')
          }}>{label(from)}{connected(from, next.to) ? ' · 연결됨' : ''}</button>)}
        {next.to === 'n_collision' && <Sources state={state} index={index} ids={['ev08', 'ev32', 'ev33']} />}
      </> : <>
        <h2>두 경로를 함께 설명할 수 있나요?</h2>
        <HearingPath api={api} draft={draft} index={index} />
        <p>운행중지가 유지됐다면 차가 출발하지 않았습니다. 상태 확인이 작동했다면 이 신호로 제동을 제한하지 않았을 겁니다.</p>
      </>}
    </section>
  </>
}

const pathSteps = [
  { name: '두 출발점', ends: ['n_false_rear','n_onroad'], text: '센서는 뒤차가 있다고 보고했다. 운행중지가 풀리면서 이 차량이 도로에 나왔다.' },
  { name: '후방 신호 채택', ends: ['n_trusted_rear'], text: '센서 상태를 확인하던 절차가 빠져 유효하지 않은 신호가 제동 판단에 쓰였다.' },
  { name: '제동 제한', ends: ['n_brake_limit'], text: '긴급제동 요청은 도착했다. 도로에 나온 차량에서 잘못된 후방 신호가 제동 강도를 제한했다.' },
  { name: '충돌 경로', ends: ['n_collision'], text: '강한 감속이 뒤늦게 시작돼 충돌 지점에 이르렀다. 제동 기록과 대조시험을 함께 확인할 수 있다.' },
]

function HearingPath({ api, draft, index }: Pick<ReviewProps, 'api' | 'draft' | 'index'>) {
  const [step, setStep] = useState(0)
  const [playing, setPlaying] = useState(false)
  const last = pathSteps.length - 1
  useEffect(() => {
    if (!playing) return
    const pause = () => setPlaying(false)
    const timer = window.setTimeout(() => {
      if (document.hidden || document.querySelector('[role="dialog"], .anl-shell[inert]')) return pause()
      setStep(step + 1)
      if (step + 1 >= last) pause()
    }, 3000)
    document.addEventListener('visibilitychange', pause)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [playing, step, last])
  const current = pathSteps[step]!
  const ids = draft.edgeProofs.filter(proof => current.ends.includes(proof.to)).flatMap(proof => proof.evidenceIds)
  return <div className="hearing-path">
    <div className="hearing-route" aria-label="두 경로가 만나는 과정">
      {pathSteps.map(({name}, i) =>
        <button type="button" key={name} className="anl-button"
          aria-pressed={step === i} data-path-step={i} onClick={() => { setPlaying(false); setStep(i) }}>
          {i === 0 ? <><span>잘못된 후방 입력</span><span>운행중지 해제</span></> :
            i === 1 ? <><span>↓ {name}</span><span>↓ 도로 투입</span></> :
            i === 2 ? '↘ 제동 제한 ↙' : '↓ ' + name}
        </button>)}
    </div>
    <p aria-live="polite">{current.text}</p>
    <button type="button" className="anl-button" onClick={() => {
      if (step === last) setStep(0)
      setPlaying(!playing)
    }}>{playing ? '경로 멈춤' : step === last ? '경로 다시 재생' : '인과 경로 재생'}</button>
    <div key={step} onClickCapture={() => setPlaying(false)}>
      <Sources state={api.session!.state} index={index} ids={[...new Set(ids)]} />
    </div>
  </div>
}

const sections: Record<string, string> = {
  direct: '직접 원인', contributions: '기여 행위', organizational: '조직 판단', postIncident: '사고 뒤 발표', limit: '판단 한계',
}

function ReportDraft({ api, draft, index, feedback }: ReviewProps) {
  const sectionOf = (id: string) => draft.reportPlacements.find((entry) => entry.item === id)?.section
  const publication = 'misleading_public_summary'
  const limit = 'no_intent_or_criminal_verdict'
  const assigned = sectionOf(publication) === 'postIncident'
  const bounded = sectionOf(limit) === 'limit'
  function place(item: string, slot: string) {
    if (sectionOf(item) !== slot) api.run('PlaceCard', { slot, value: item })
    feedback('')
  }
  return <>
    <section className="case-paper">
      <strong>조사 보고서 초안 · {draft.reportPlacements.length} / 9</strong>
      {Object.entries(sections).map(([id, name]) => {
        const items = draft.reportPlacements.filter((entry) => entry.section === id)
        return <section key={id} className="hearing-section">
          <strong>{name}</strong>
          {!items.length && <p className="anl-muted">검토 대기</p>}
          {items.map(({ item }) => <details key={item}>
            <summary>{itemLabel(item)}</summary>
            <Sources state={api.session!.state} index={index}
              ids={draft.reportEvidence.find((entry) => entry.item === item)?.evidenceIds ?? []} />
          </details>)}
        </section>
      })}
    </section>
    <section className="case-paper">
      <span className="review-caption">{assigned && bounded ? '검토 완료' : '검토할 쟁점'}</span>
      {!assigned ? <>
        <h2>발표문 수정은 어디에 기록할까요?</h2>
        <p>한서진은 사고 다음 날 ‘사후 재분석’ 표기가 빠진 발표를 승인했습니다.</p>
        <button type="button" className="anl-candidate" onClick={() => feedback('발표 시각과 사고 시각을 비교하세요. 이미 충돌이 일어난 뒤입니다.')}>충돌의 직접 원인</button>
        <button type="button" className="anl-candidate" data-review="postIncident" onClick={() => place(publication, 'postIncident')}>사고 뒤 발표</button>
      </> : !bounded ? <>
        <h2>어디까지 말할 수 있을까요?</h2>
        <p>운행중지를 해제한 사람과 경고를 확인한 시각을 밝혔습니다.</p>
        <button type="button" className="anl-candidate" data-review="limit" onClick={() => place(limit, 'limit')}>{itemLabel(limit)}</button>
        <button type="button" className="anl-candidate" onClick={() => feedback('위험을 읽었다는 회신으로 사람을 해치려는 의도까지 확인할 수 있을까요?')}>의도적으로 사고를 냈다고 확정</button>
      </> : <>
        <h2>위원회에 보고서 제출</h2>
        <p>각 문장을 펼쳐 출처를 확인할 수 있습니다. 수정할 부분이 있으면 직접 편집을 여세요.</p>
      </>}
    </section>
  </>
}

export function HearingReview({ api, index, puzzle, feedback, children }: Omit<ReviewProps, 'draft'> & { children: ReactNode }) {
  const draft = api.session?.state.getDraft(puzzle.id, false)
  const graph = puzzle.id === 'p17'
  const previousWork = !!draft && !draft.guidedReview && (
    draft.edges.length > 0 || draft.reportPlacements.length > 0 || draft.reportEvidence.length > 0
  )
  const manual = draft?.manualReview ?? previousWork
  const run = api.run
  useLayoutEffect(() => {
    if (!manual && draft && !previousWork && !draft.investigationImported) run('ImportInvestigation', { value: 'prepare' })
  }, [manual, draft, run, previousWork])
  if (!draft || !api.session) return null
  const toggle = <button type="button" className="anl-button" onClick={() => {
    run('SetReviewMode', { value: manual ? 'guided' : 'manual' })
    feedback('')
  }}>{manual ? '쟁점별로 보기' : '직접 편집'}</button>
  if (manual || (draft.manualReview === undefined && !draft.guidedReview)) {
    return <>{children}<div className="hearing-return">{toggle}</div></>
  }
  const issues = hearingIssues(puzzle, draft)
  const repair = issues.find((issue) => {
    if (issue.problem !== 'missing') return true
    if ('edge' in issue) return issue.edge.kind === 'signal' || !joins.some((join) => join.to === issue.edge.to)
    return issue.section !== 'limit' && issue.section !== 'postIncident'
  })
  const props = { api, index, puzzle, draft, feedback }
  return <section className="anl-puzzle hearing-review" data-puzzle-id={puzzle.id} data-puzzle-type={puzzle.type}>
    <header className="anl-puzzle__header"><h1>{question(puzzle.sceneId, api.session.state)}</h1>{toggle}</header>
    <div className="hearing-columns">
      {repair ? <Repair {...props} issue={repair} /> : graph ? <Connections {...props} /> : <ReportDraft {...props} />}
    </div>
    <div className="hearing-submit" data-ready={issues.length === 0}>
      <span role="status">{issues.length ? `검토할 항목이 ${issues.length}개 남았습니다.` : '근거 확인 완료'}</span>
      <button type="button" className="anl-button anl-button--primary" data-action="submit-puzzle" onClick={() => {
      const result = run('SubmitPuzzle')
      if (result && result.status !== 'Solved') {
        feedback(result.message)
      }
    }}>{graph ? '인과관계 제시' : '보고서 제출'}</button>
    </div>
  </section>
}

function Repair({ issue, api, puzzle, index, feedback, draft }: ReviewProps & { issue: HearingIssue }) {
  const state = api.session!.state
  const edge = 'edge' in issue ? issue.edge : null
  const entry = 'item' in issue ? issue : null
  const node = (id: string) => index.graphNodes().find((item) => item.id === id)?.label
  const label = edge ? node(edge.from) + ' → ' + node(edge.to) : itemLabel(entry!.item)
  const extra = issue.problem === 'extra'
  const requirement = edge ?
    puzzle.edgeProofRequirements.find((rule) => rule.from === edge.from && rule.to === edge.to) :
    puzzle.reportProofRequirements.find((rule) => rule.item === entry?.item)
  const ids = requirement?.sufficientEvidenceSets.find((set) => set.requiredIds.every((id) => state.owns(id)))?.requiredIds ?? []
  const action = extra ? '이 항목 빼기' : issue.problem === 'proof' ? '이 근거로 고치기' :
    edge ? (edge.kind === 'signal' ? '요청 신호선으로 연결' : '원인과 결과 연결') : sections[entry!.section] + '에 놓기'
  function correct() {
    let result
    if (edge) {
      result = api.run(extra ? 'RemoveEdge' : 'ConnectNodes', {
        ids: [edge.from, edge.to], targetId: edge.kind, value: 'notebook',
      })
    } else if (entry) {
      result = issue.problem === 'proof' ? api.run('SelectEvidence', { targetId: entry.item, ids }) :
        api.run(extra ? 'RemoveCard' : 'PlaceCard', { slot: entry.section, value: entry.item })
    }
    feedback(result?.status === 'Rejected' ? result.message : '')
  }
  return <>
    <section className="case-paper">
      <strong>{edge ? '인과판 · ' + draft.edges.length + ' / 8' : '보고서 · ' + draft.reportPlacements.length + ' / 9'}</strong>
      <h2>{label}</h2>
      <p>{extra ? '이 항목은 조사 결과로 입증할 수 없습니다.' :
        issue.problem === 'kind' ? '명령을 전달한 신호와 사고에 기여한 원인을 구별하세요.' :
        issue.problem === 'section' ? '이 문장이 들어갈 구역을 다시 확인하세요.' :
        issue.problem === 'proof' ? '이 항목을 뒷받침할 근거를 다시 확인하세요.' : '이 부분이 비어 있습니다.'}</p>
    </section>
    <section className="case-paper" aria-live="polite">
      {!extra && <Sources state={state} index={index} ids={ids} />}
      <button type="button" className="anl-button anl-button--primary" data-action="repair-review" onClick={correct}>
        {action}
      </button>
    </section>
  </>
}
