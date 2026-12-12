import { useLayoutEffect, useState, type ReactNode } from 'react'
import type { GameSessionApi } from '../../app/useGameSession'
import type { ContentIndex } from '../../core/content/contentIndex'
import type { PuzzleDefinitionDto, PuzzleDraftDto } from '../../core/content/dto'
import { itemLabel } from '../../shared/i18n/reportLabels'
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
        <div className="hearing-route">
          <span>결함 입력 + 검증 제거</span><span>운행중지 해제</span>
          <strong>후방 신호 채택</strong><strong>도로 투입</strong>
          <b>제동 제한 → 충돌 경로</b>
        </div>
        <p>운행중지가 유지됐다면 차가 출발하지 않았습니다. 상태 확인이 작동했다면 이 신호로 제동을 제한하지 않았을 겁니다.</p>
      </>}
    </section>
  </>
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
  const [manual, setManual] = useState(() => !!draft && !draft.guidedReview && (
    draft.edges.length > 0 || draft.reportPlacements.length > 0 || draft.reportEvidence.length > 0
  ))
  const run = api.run
  useLayoutEffect(() => {
    if (!manual && draft && !draft.investigationImported) run('ImportInvestigation', { value: 'prepare' })
  }, [manual, draft, run])
  if (!draft || !api.session) return null
  const toggle = <button type="button" className="anl-button" onClick={() => {
    setManual(!manual)
    feedback('')
  }}>{manual ? '쟁점별로 보기' : '직접 편집'}</button>
  if (manual || !draft.guidedReview) return <>{children}{manual && draft.guidedReview && <div className="hearing-return">{toggle}</div>}</>
  const props = { api, index, puzzle, draft, feedback }
  return <section className="anl-puzzle hearing-review" data-puzzle-id={puzzle.id} data-puzzle-type={puzzle.type}>
    <header className="anl-puzzle__header"><h1>{question(puzzle.sceneId, api.session.state)}</h1>{toggle}</header>
    <div className="hearing-columns">
      {graph ? <Connections {...props} /> : <ReportDraft {...props} />}
    </div>
    <button type="button" className="anl-button anl-button--primary" data-action="submit-puzzle" onClick={() => {
      const result = run('SubmitPuzzle')
      if (result && result.status !== 'Solved') {
        feedback((graph ? '남은 연결과 근거를 확인하세요.' : '남은 구역과 근거를 확인하세요.') + ' 직접 편집에서 개별 항목을 수정할 수 있어요.')
      }
    }}>{graph ? '인과관계 제시' : '보고서 제출'}</button>
  </section>
}
