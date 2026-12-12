import type { ContentIndex } from '../../core/content/contentIndex'
import type { GameState } from '../../core/state/gameState'
import { canPresentRecord } from '../../core/conditions/branchProgress'
import { evaluateCondition } from '../../core/conditions/conditionEvaluator'
import { destinations, findings, question } from './questions'

const clues: Record<string, string> = {
  s110: '사고 기록 · 23:42:17', s120: '차내 반응 · 승객 1명', s130: '발표표 · 다음 날 06:20',
  s210: '제동 요청 BR-884', s220: '차량 후방 · 두 영상', s230: 'NV-017 · 정비 이력',
  s310: '전날 09:14 이후', s320: '다른 운행 사례', s330: '회신과 해제 기록',
  s410: '3.4와 3.5', s411: '변경 검토 의견', s420: '배차 조건', s430: '사고 조건과 시험표',
  s510: '같은 입력 · 조건 변경', s520: '차내 경고와 감속', s530: '사고 전 귀갓길', s540: '발표표 · 수정 이력',
}

const restoredLeads: Record<string, [string, string]> = {
  s130: ['s110_frames_restored','복원한 장면 목록'],
  s210: ['s220_radar_restored','복원한 전송 기록'],
  s230: ['s220_radar_restored','복원한 전송 기록'],
  s411: ['s430_index_restored','복원한 시험 색인'],
  s420: ['s430_index_restored','복원한 시험 색인'],
}

export function investigationLead(id: string, state: GameState, index: ContentIndex) {
  const child = index.scene(id)
  const completed = state.isSceneCompleted(id)
  const followUp = completed && canPresentRecord(id, state, index)
  const missing = child?.entryConditions.filter(c => !evaluateCondition(c, state, index)) ?? []
  const locked = !child || (!completed && missing.length > 0)
  const prerequisites = missing.map(c => destinations[c.id] ?? index.evidenceDef(c.id)?.title).filter(Boolean)
  const waiting = locked && id === 's411' && state.isTopicVisited('s430_index_restored')
  const record = restoredLeads[id]
  const clue = record && state.isTopicVisited(record[0]) && !state.isTopicVisited('b_' + id + '_restored')
    ? record[1] : clues[id]
  return {
    completed, followUp, locked, clue,
    reason: locked ? (waiting ? '질문 보관 · ' : '먼저 확인 · ') + (prerequisites.join(', ') || '선행 조사') : '',
    text: completed && !followUp ? findings[id] : question(id, state),
  }
}

const hubSources: Record<string, string[]> = {
  s100: ['ev02','ev01'], s200: ['ev08','ev06'], s300: ['ev17','ev01'],
  s400: ['ev10','ev18'], s500: ['ev29','ev30','ev28'],
}

export function notebookQuestion(state: GameState, index: ContentIndex) {
  const id = state.currentSceneId
  if (state.isPuzzleSolved('p02') && !state.isPuzzleSolved('p05')) {
    return { label: '경고가 있었는데 왜 마지막에야 감속을 느꼈을까?', ids: ['ev05','ev08'] }
  }
  const scene = index.scene(id)
  const puzzle = index.puzzle(state.activePuzzleId)
  const ids = puzzle?.requiredEvidenceIds ?? hubSources[id] ?? scene?.requiredReadEvidenceIds ?? []
  if (id === 's400' && state.isTopicVisited('s430_index_restored') && !state.isTopicVisited('b_s411_restored')) {
    return { label: '제외된 시험이 박도윤의 승인 조건과 관련 있을까?', ids: ['ev26','ev23'] }
  }
  if (id === 's200' && state.isPuzzleSolved('p07') && !state.isPuzzleSolved('p06')) {
    return { label: '카메라와 다른 신호가 제동에 쓰였을까?', ids: ['ev14','ev12','ev13'] }
  }
  if (id === 's130') {
    const frame = state.isTopicVisited('s110_frames_restored') && !state.isTopicVisited('b_s130_restored')
    const warning = state.owns('ev05') && !state.isTopicVisited('b_s130_warning')
    return { label: question(id, state), ids: frame ? ['ev03','ev02','ev05'] :
      warning ? ['ev05','ev02','ev03'] : ['ev02','ev05','ev03'] }
  }
  return { label: question(id, state), ids }
}
