import type { GameSessionApi } from '../../app/useGameSession'
import type { PuzzleDefinitionDto } from '../../core/content/dto'
import { EvidenceImage } from '../../shared/assets/EvidenceImage'
import { assetRegions } from '../../shared/assets/assetCatalog'
import { overlaysForEvidence } from '../../shared/assets/evidenceOverlays'
import { Sources } from '../investigation/SceneInvestigation'

const comparisons: Record<string, { prompt: string; parts: [string, string, string][] }> = {
  p04: { prompt: '사고 당시와 사고 뒤의 자료 중 어느 쪽이 증언을 검증할까요?', parts: [
    ['ev02', '발표표', '다음 날 06:20 · UNKNOWN 41%'],
    ['ev06', '차량 판단', 'P-127 · 보행자 분류 점수 94.7%'],
    ['ev07', '생성 조건', '차량 P3.8과 재분석 R4.1의 입력 대조'],
  ] },
  p09: { prompt: '회신과 실제 조치 사이에 무슨 일이 있었나요?', parts: [
    ['ev17', '09:14 · 정비실', '운행중지 · 강우 재발'],
    ['ev19', '09:19 · 최민규 회신', '“위험 내용 확인. 배차 기준과 함께 검토하겠습니다.”'],
    ['ev18', '09:31 · 감사기록', 'NV-017 · 운행중지 → 배차 가능'],
  ] },
  p12: { prompt: '검토 이력을 넘겨 마지막 의견을 확인하세요.', parts: [
    ['ev23', '검토 시작', '박도윤 · 확인 절차 제거에 반대'],
    ['ev23', '후속 기록', '조건부 승인 · 수동 해제 차량 제외와 조합시험 완료 요구'],
    ['ev23', '완료 근거', '조건을 충족했다는 문서 링크가 비어 있다.'],
  ] },
  p13: { prompt: '설계 문장과 실제 배차 기록을 포개 보세요.', parts: [
    ['ev25', '설계 문서', '결함 센서 차량은 운행 진단에서 배차를 차단한다.'],
    ['ev18', 'NV-017 · 배차 기록', '운영자가 직접 운행중지를 해제했다.'],
  ] },
  p18: { prompt: '위험을 알았다는 근거와 결정을 내린 근거를 찾으세요.', parts: [
    ['ev21', '평가 목표', '가동률 98.5%'],
    ['ev29', '사고 이틀 전 · 18:20', '운행 중지 또는 3.4 복귀 권고 · 18:42 회의 확인'],
    ['ev30', '서지원 · 결정 기록', '추가 검증 전까지 현행 제한 운영 유지'],
  ] },
  p19: { prompt: '발표 수치, 계산 조건, 수정 승인을 함께 살펴보세요.', parts: [
    ['ev02', '공개본', '인식 지연 추정 · 41%'],
    ['ev07', '자료 출처', '사고 후 오프라인 분석 모델로 재계산'],
    ['ev36', '수정 이력', '06:45 초안 → 07:03 표기 삭제 요청 → 07:10 한서진 승인'],
  ] },
}

export function CompareRecords({ api, puzzle }: { api: GameSessionApi; puzzle: PuzzleDefinitionDto }) {
  const { session, index, run } = api
  if (!session || !index) return null
  const state = session.state
  const draft = state.getDraft(puzzle.id, false)
  const selected = draft?.selectedEvidenceIds ?? []
  const frame = Number(draft?.comparisonWindowId || 0)
  const setFrame = (value: number) => run('SelectComparisonWindow', { targetId: String(value) })
  const mark = index.scene(puzzle.sceneId)?.requiredObservation
  const confirmed = mark && state.getBranchValue(puzzle.sceneId + '_' + mark)
  const full = (id: string) => selected.length >= 3 && !selected.includes(id)
  const comparison = comparisons[puzzle.id]
  function attach(id: string) {
    if (full(id)) return
    if (mark && !confirmed) {
      run('MarkObservation', { targetId: mark, value: mark === 'warning' ? 'warning_display' : 'conditional_approval' })
      return
    }
    run('SelectEvidence', { ids: selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id] })
  }
  if (puzzle.id === 'p02' && state.owns('ev05')) {
    const warning = frame === 1
    return <section className="case-paper">
      <strong>승객 휴대전화 영상</strong>
      <EvidenceImage assetId="ev_cabin_base" alt="휴대전화에 담긴 차내 표시창"
        regions={assetRegions('ev_cabin_base')} showRegions={warning}
        overlays={warning ? overlaysForEvidence('ev05').map((overlay) => ({ ...overlay, lines: ['긴급 대응'] })) : []}
        onRegionClick={() => attach('ev05')} />
      {warning && <p>충돌 1.79초 전 · “긴급 대응 중입니다.”</p>}
      <input type="range" aria-label="휴대전화 영상 구간" min={0} max={2} value={frame}
        onChange={(event) => setFrame(event.currentTarget.valueAsNumber)} />
      <div className="case-controls">
        {['안내 방송','경고음','녹화 끝'].map((title, position) =>
          <button className="anl-candidate" type="button" key={title} aria-pressed={position === frame}
            onClick={() => setFrame(position)}>{title}</button>)}
      </div>
      {warning ? <button className="anl-button" data-observe="warning" type="button" disabled={full('ev05')} onClick={() => attach('ev05')}>
        {confirmed && selected.includes('ev05') ? '경고 화면 떼기' : '경고 화면을 진술에 붙이기'}</button> :
        <p>{frame === 0 ? '“목적지까지 약 8분 남았습니다.”' : '화면이 어두워진다.'}</p>}
      {full('ev05') && <p>먼저 증거 선택에서 한 항목을 떼세요.</p>}
      {confirmed && <p className="case-observation">표시한 순간 · 충돌 1.79초 전 경고</p>}
    </section>
  }
  if (!comparison) return null
  const review = puzzle.id === 'p12'
  const paired = puzzle.id === 'p13'
  const parts = comparison.parts.filter(([id]) => state.owns(id))
  const comparisonIds = ['ev06','ev07']
  const canReuse = puzzle.id === 'p04' && state.isPuzzleSolved('p03') && comparisonIds.every(id => state.owns(id))
  const combined = [...new Set([...selected, ...comparisonIds])]
  return <section className="case-paper">
    <strong>{comparison.prompt}</strong>
    {canReuse && combined.length > selected.length &&
      <button className="anl-button" type="button" disabled={combined.length > 3}
        onClick={() => run('SelectEvidence', { ids: combined })}>수첩의 출처 대조 붙이기 · 차량 판단과 생성 조건</button>}
    {canReuse && combined.length > 3 && <p>출처 대조를 붙일 자리가 부족합니다. 먼저 다른 자료를 하나 떼세요.</p>}
    {canReuse && combined.length === selected.length && <p className="case-observation">차량의 실시간 기록과 사후 분석의 생성 조건을 함께 붙였습니다.</p>}
    {review && <input type="range" min={0} max={2} aria-label="승인 이력" value={frame}
      onChange={(event) => setFrame(event.currentTarget.valueAsNumber)} />}
    {review && <div className="case-controls">
      {parts.map(([, label], position) => <button type="button" className="anl-candidate" key={label}
        aria-pressed={frame === position} onClick={() => setFrame(position)}>{label}</button>)}
    </div>}
    {parts.map(([id, label, detail], position) => {
      if (review && position !== frame) return null
      if (review && position === 0) return <p key={label}>{detail} · 뒤에 답글이 있습니다.</p>
      return <button key={label} type="button" className="anl-candidate" data-source={id}
        data-observe={review ? 'approval' : undefined}
        aria-pressed={selected.includes(id) && (!review || !!confirmed)} disabled={full(id)}
        onClick={() => attach(id)}>
        <strong>{label}</strong><span>{detail}</span>
        {review && <span>{parts[position === 1 ? 2 : 1]?.[2]}</span>}
        <small>{review && !confirmed ? '후속 승인 확인하고 붙이기' :
          selected.includes(id) ? '붙인 자료 · 다시 눌러 떼기' : '근거로 붙이기'}</small>
      </button>
    })}
    {paired && selected.includes('ev25') && selected.includes('ev18') &&
      <p>설계에서는 막힌 차량이 실제로는 배차 가능 상태가 됐습니다.</p>}
    {puzzle.id === 'p09' && selected.includes('ev19') && selected.includes('ev18') &&
      <p>위험 확인 회신에서 해제까지 12분</p>}
    {selected.length === 3 && (!canReuse || combined.length <= 3) && <p>다른 자료를 붙이려면 먼저 하나를 떼세요.</p>}
  </section>
}

export function ExposureTable({ api }: { api: GameSessionApi }) {
  const { session, index } = api
  if (!session || !index) return null
  const compare = session.state.getDraft('p10', false)?.comparisonWindowId === 'exposure'
  return <section className="case-paper">
    <strong>90일간 수동 해제 · 47대</strong>
    <div className="fleet" aria-label="47대 중 사고 1대, 사고 없음 46대">
      {Array.from({length: 47}, (_, i) => <i key={i} />)}
    </div>
    <p>사고 1대　·　사고 없음 46대</p>
    <button className="anl-button" type="button" aria-pressed={compare}
      onClick={() => api.run('SelectComparisonWindow', { targetId: compare ? '' : 'exposure' })}>
      사고 조건 겹쳐 보기
    </button>
    {compare && <p className="case-observation">결함 센서 + 강우 + 새 제어기 + 보행자 긴급상황<br />네 조건을 함께 겪은 횟수 · 미집계</p>}
    <Sources state={session.state} index={index} ids={['ev20','ev21']} />
  </section>
}
