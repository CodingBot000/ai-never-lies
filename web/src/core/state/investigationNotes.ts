import type { ContentIndex } from '../content/contentIndex'
import type { GameState } from './gameState'
import { RECORDS } from '../puzzles/radarRecovery'

export interface InvestigationNote {
  title: string
  detail: string
  ids: readonly string[]
}

const interviewSources: Record<string, string[]> = {
  b_s130_restored: ['ev03', 'ev02'],
  b_s210_restored: ['ev14', 'ev11'],
  b_s230_restored: ['ev14', 'ev17'],
  b_s411_restored: ['ev26', 'ev23'],
  b_s420_restored: ['ev26', 'ev25'],
}

export function investigationNotes(state: GameState, index: ContentIndex): InvestigationNote[] {
  const notes: InvestigationNote[] = []
  for (const record of Object.values(RECORDS)) {
    if (state.isTopicVisited(record.topic)) notes.push({ title: '복원한 ' + record.title, detail: record.summary, ids: [record.evidence] })
  }
  for (const topic of state.visitedTopics) {
    const response = index.branch(topic)?.dialogue?.find((line) => line.speaker !== '조사관')
    if (response && topic.endsWith('_restored')) {
      notes.push({ title: `${response.speaker} · 복원 기록 제시`, detail: response.text, ids: interviewSources[topic] ?? [] })
    }
  }
  const observations = [
    ['s010_umbrella', '빗속의 귀갓길', '앞유리 너머 횡단보도에서 검은 우산을 보았다.', ['ev03']],
    ['s110_signal', '현장 · 신호 대조', '충돌 시각 23:42:17.221은 보행 허용 구간 안이다.', ['ev04', 'ev03']],
    ['s120_warning', '승객 영상 · 충돌 1.79초 전', '경고가 켜진 순간을 표시했다. 강한 감속이 시작된 때는 속도 기록과 비교한다.', ['ev05']],
    ['s411_approval', '박도윤의 후속 승인', '조건부 승인 뒤 이행을 확인할 근거 링크가 비어 있다.', ['ev23']],
    ['s240_vehicle', '운행 상태의 공백', '전날 운행중지 기록과 사고 기록의 차량 번호가 NV-017로 같다.', ['ev17', 'ev01']],
    ['s330_read', '최민규의 진술', '09:19 위험을 확인하고 회신한 사실을 인정했다.', ['ev31', 'ev19']],
    ['s330_released', '최민규의 진술', '09:31 운행중지를 직접 해제했다고 밝혔다.', ['ev31', 'ev18']],
    ['s340_road', '도로 투입', '운행중지 해제는 이 차가 현장에 있었던 이유를 설명한다.', ['ev18', 'ev19']],
    ['s340_controller', '후속 질문', '유효하지 않은 센서 신호가 왜 제동을 제한했을까?', ['ev10', 'ev11']],
    ['s520_timing', '승객과 대조한 기록', '경고는 1.79초 전, 강한 감속은 0.46초 전이었다.', ['ev05', 'ev08', 'ev34']],
    ['s540_revision', '발표문 수정', '사후 재분석 표기가 삭제된 발표를 한서진이 승인했다.', ['ev36', 'ev02', 'ev07']],
  ] as const
  for (const [key, title, detail, ids] of observations) {
    if (state.getBranchValue(key)) notes.push({ title, detail, ids })
  }
  const request = state.visitedTopics.indexOf('b_s130_origin')
  const warning = state.visitedTopics.indexOf('b_s130_warning')
  const passengerVisit = state.visitedScenes.indexOf('s120')
  const companyVisit = state.visitedScenes.indexOf('s130')
  if (warning >= 0 || state.getBranchValue('s130_warning_presented') === 'true') {
    // 방문 순서와 질문 순서는 다를 수 있다. 순서가 없는 과거 저장에는 선후를 덧붙이지 않는다.
    const title = warning < 0 ? '차내 경고를 제시함' :
      request < 0 || warning < request ? '차내 경고를 먼저 제시함' : '원본을 요청한 뒤 차내 경고를 제시함'
    notes.push({
      title: '회사 면담 · ' + title,
      ids: ['ev05','ev02'],
      detail: request < 0
        ? '한서진은 경고만으로 인식 대상을 알 수 없다고 답했다. 원본 판단 기록과 보고서의 생성 조건을 요청하자.'
        : '한서진은 경고만으로 인식 대상을 알 수 없다고 답했다. 원본 판단 기록과 보고서의 생성 조건을 요청했다.',
    })
  } else if (request >= 0) {
    let detail = '발표 분석표가 만들어진 조건과 당시 차 안의 반응을 별도로 확인한다. 승객이 본 자료는 아직 확보하지 못했다.'
    if (state.owns('ev05')) {
      detail = companyVisit >= 0 && companyVisit < passengerVisit
        ? '면담 뒤 휴대전화 영상을 확보했다. 차내 경고는 한서진에게 제시하지 않았다.'
        : '승객에게 받은 영상은 아직 제시하지 않았다. 한서진에게 원본 판단 기록과 보고서의 생성 조건을 요청했다.'
    }
    notes.push({ title: '회사 면담 · 원본과 출처부터 요청함', detail, ids: ['ev02'] })
  }
  if (state.isTopicVisited('b_s210_crosscheck')) {
    notes.push({ title: '제동 경로 · 영상과 입력을 교차 확인함', detail: '두 영상에서 접근 차량을 찾지 못했다. 박도윤에게 조정기의 실행 기록을 받았다.', ids: ['ev12','ev13','ev10'] })
  }
  if (state.isTopicVisited('b_s230_crosscheck')) {
    notes.push({ title: '정비실 · 대조 기록을 제시함', detail: '윤해린에게 두 영상을 보여 주고 사고 11일 전의 첫 정비 경고를 확인했다.', ids: ['ev12','ev13','ev15'] })
  }
  if (state.isTopicVisited('b_s220_trace')) {
    notes.push({ title: '후방 기록 · 실행 경로부터 확인함', detail: '후방 입력이 제동 한계에 반영됐으므로 영상이 그 입력을 뒷받침하는지 비교한다.', ids: ['ev10','ev12','ev13'] })
  }
  for (const id of state.solvedPuzzles) {
    const puzzle = index.puzzle(id)
    if (!puzzle?.successText) continue
    const draft = state.getDraft(id, false)
    const proof = puzzle.sufficientEvidenceSets.find((set) =>
      set.requiredIds.every((evidenceId) => draft?.selectedEvidenceIds.includes(evidenceId)))
    const sources = proof?.requiredIds.map((evidenceId) => index.evidenceDef(evidenceId)?.title).filter(Boolean)
    notes.push({
      title: sources?.length ? `입증 근거 · ${sources.join(', ')}` : '조사에서 확인한 사실',
      detail: puzzle.successText,
      ids: proof?.requiredIds ?? puzzle.requiredEvidenceIds,
    })
  }
  return notes
}
