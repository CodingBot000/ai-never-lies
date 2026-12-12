import type {
  EvidenceSetDto,
  PuzzleDefinitionDto,
  PuzzleDraftDto,
  StringPairDto,
} from '../content/dto'
import type { ContentIndex } from '../content/contentIndex'
import type { GameState } from '../state/gameState'
import { ResultStatus, type CommandStatus } from '../commands/commandTypes'

export const PuzzleTypes = {
  HotspotSet: 'hotspot_set',
  StatementRefutation: 'statement_refutation',
  SourceMapping: 'source_mapping',
  TimelineOrder: 'timeline_order',
  TraceMapping: 'trace_mapping',
  CrossCamera: 'cross_camera',
  Chronology: 'chronology',
  ArgumentChoice: 'argument_choice',
  DiffSelect: 'diff_select',
  AssumptionLink: 'assumption_link',
  MatrixGap: 'matrix_gap',
  DeploymentChain: 'deployment_chain',
  Counterfactual: 'counterfactual',
  CausalGraph: 'causal_graph',
  ResponsibilityMatrix: 'responsibility_matrix',
} as const

const KNOWN_TYPES = new Set<string>(Object.values(PuzzleTypes))

export function isKnownPuzzleType(type: string): boolean {
  return KNOWN_TYPES.has(type)
}

export interface PuzzleEvalResult {
  status: CommandStatus
  message: string
  matchedSetIndex: number
}

function solved(puzzle: PuzzleDefinitionDto, setIndex = -1): PuzzleEvalResult {
  return { status: ResultStatus.Solved, message: puzzle.successText ?? '', matchedSetIndex: setIndex }
}

function partial(message: string): PuzzleEvalResult {
  return { status: ResultStatus.Partial, message, matchedSetIndex: -1 }
}

function wrong(puzzle: PuzzleDefinitionDto, message?: string): PuzzleEvalResult {
  return {
    status: ResultStatus.Rejected,
    message: message && message.length > 0 ? message : (puzzle.wrongText ?? ''),
    matchedSetIndex: -1,
  }
}

function sameOrder(
  expected: string[] | null | undefined,
  placed: PuzzleDraftDto['placedCards'] | null | undefined,
  slot: string,
): boolean {
  if (!expected || expected.length === 0) return false
  const actual = (placed ?? []).filter((card) => card.slot === slot).map((card) => card.value)
  if (actual.length !== expected.length) return false
  for (let i = 0; i < expected.length; i++) {
    if (actual[i] !== expected[i]) return false
  }
  return true
}

function getDraftValue(draft: PuzzleDraftDto, key: string): string {
  const card = (draft.placedCards ?? []).find((item) => item.slot === key)
  if (card) return card.value
  const value = (draft.values ?? []).find((item) => item.key === key)
  return value?.value ?? ''
}

function hasChoice(draft: PuzzleDraftDto, choiceId: string): boolean {
  return (draft.choiceIds ?? []).includes(choiceId)
}

function matchEvidenceSet(sets: EvidenceSetDto[] | null | undefined, selected: string[] | null | undefined): number {
  if (!sets || !selected) return -1
  for (let s = 0; s < sets.length; s++) {
    const set = sets[s]
    if (!set?.requiredIds || set.requiredIds.length === 0) continue
    if (set.requiredIds.every((id) => selected.includes(id))) return s
  }
  return -1
}

function anyRequiredEvidenceSelected(
  sets: EvidenceSetDto[] | null | undefined,
  selected: string[] | null | undefined,
): boolean {
  if (!sets || !selected) return false
  for (const set of sets) {
    if (!set?.requiredIds) continue
    for (const id of set.requiredIds) {
      if (selected.includes(id)) return true
    }
  }
  return false
}

export function hasRequiredEvidence(puzzle: PuzzleDefinitionDto, state: GameState): boolean {
  if (!puzzle.requiredEvidenceIds) return true
  for (const id of puzzle.requiredEvidenceIds) {
    if (!state.owns(id)) return false
  }
  return true
}

/** 퍼즐 정답 판정. 허용된 카드·선택지·간선으로 한정된 결정적 판정. */
export function evaluatePuzzle(
  puzzle: PuzzleDefinitionDto | null | undefined,
  draft: PuzzleDraftDto | null | undefined,
  state: GameState,
  index: ContentIndex,
): PuzzleEvalResult {
  if (!puzzle || !draft) {
    return { status: ResultStatus.Rejected, message: '', matchedSetIndex: -1 }
  }
  if (!isKnownPuzzleType(puzzle.type)) {
    return { status: ResultStatus.Rejected, message: '알 수 없는 퍼즐 형식입니다.', matchedSetIndex: -1 }
  }
  if (!hasRequiredEvidence(puzzle, state)) {
    return {
      status: ResultStatus.Rejected,
      message: '필요한 자료를 아직 보유하지 않았습니다.',
      matchedSetIndex: -1,
    }
  }

  const required = index.scene(puzzle.sceneId)?.requiredObservation
  if (required && !state.getBranchValue(puzzle.sceneId + '_' + required) && !state.isPuzzleSolved(puzzle.id)) {
    if (required === 'signal') return partial('충돌 핀을 보행 신호에 맞추세요.')
    if (required === 'warning' && draft.selectedEvidenceIds.includes('ev03') && !draft.selectedEvidenceIds.includes('ev05')) {
      return wrong(puzzle, '전방 영상에는 차 안의 소리가 담겼을까요? 승객의 휴대전화 영상에서 경고를 찾아보세요.')
    }
    if (required === 'warning') return wrong(puzzle, '휴대전화 영상에서 경고가 켜진 순간을 직접 짚어 주세요.')
    if (required === 'approval') return wrong(puzzle, '첫 의견 뒤에 달린 후속 승인 기록을 짚어 주세요.')
  }
  switch (puzzle.type) {
    case PuzzleTypes.HotspotSet:
      return evalHotspot(puzzle, draft)
    case PuzzleTypes.StatementRefutation:
      return evalStatement(puzzle, draft, index)
    case PuzzleTypes.SourceMapping:
    case PuzzleTypes.TraceMapping:
      return evalMapping(puzzle, draft)
    case PuzzleTypes.TimelineOrder:
      return evalTimeline(puzzle, draft)
    case PuzzleTypes.CrossCamera:
      return evalCrossCamera(puzzle, draft)
    case PuzzleTypes.Chronology:
      return evalChronology(puzzle, draft)
    case PuzzleTypes.ArgumentChoice:
      return evalArgumentChoice(puzzle, draft)
    case PuzzleTypes.DiffSelect:
      return evalDiffSelect(puzzle, draft)
    case PuzzleTypes.AssumptionLink:
      return evalAssumptionLink(puzzle, draft)
    case PuzzleTypes.MatrixGap:
      return evalMatrixGap(puzzle, draft)
    case PuzzleTypes.DeploymentChain:
      return evalDeploymentChain(puzzle, draft)
    case PuzzleTypes.Counterfactual:
      return evalCounterfactual(puzzle, draft)
    case PuzzleTypes.CausalGraph:
      return evalHearing(puzzle, draft)
    case PuzzleTypes.ResponsibilityMatrix:
      return evalHearing(puzzle, draft)
    default:
      return { status: ResultStatus.Rejected, message: '', matchedSetIndex: -1 }
  }
}

function evalHotspot(puzzle: PuzzleDefinitionDto, draft: PuzzleDraftDto): PuzzleEvalResult {
  const visited = new Set<string>()
  for (const card of draft.placedCards ?? []) {
    if (card.slot === 'region') visited.add(card.value)
  }
  if (!puzzle.regions || puzzle.regions.length === 0) return wrong(puzzle)
  for (const region of puzzle.regions) {
    if (!visited.has(region.regionId)) return partial('조사하지 않은 지점이 남아 있습니다.')
  }
  return solved(puzzle)
}

function evalStatement(puzzle: PuzzleDefinitionDto, draft: PuzzleDraftDto, index: ContentIndex): PuzzleEvalResult {
  if (draft.selectedStatementId !== puzzle.targetStatementId) {
    return wrong(puzzle, index.ui('ui.statement_wrong_target'))
  }
  if (puzzle.correctChoiceIds && puzzle.correctChoiceIds.length > 0) {
    const anyCorrect = puzzle.correctChoiceIds.some((id) => hasChoice(draft, id))
    if (!anyCorrect) return partial(puzzle.partialText || '결론 선택이 필요합니다.')
  }
  const match = matchEvidenceSet(puzzle.sufficientEvidenceSets, draft.selectedEvidenceIds)
  if (match >= 0) return solved(puzzle, match)
  if (anyRequiredEvidenceSelected(puzzle.sufficientEvidenceSets, draft.selectedEvidenceIds)) {
    const has = (id: string) => draft.selectedEvidenceIds.includes(id)
    if (puzzle.id === 'p04' && !has('ev06')) return partial('분석 조건은 확인했습니다. 사고 당시 차량이 직접 내린 판단을 붙여 보세요.')
    if (puzzle.id === 'p09') return partial(has('ev18')
      ? '해제한 시각은 확인했습니다. 그 전에 최민규가 보낸 회신은 어디 있나요?'
      : '위험 보고를 확인한 기록은 있습니다. 실제 운행 해제가 이루어진 근거를 확인하세요.')
    if (puzzle.id === 'p18') return partial(has('ev29')
      ? '위험을 알았다는 기록은 있습니다. 그 뒤 서지원이 실제로 내린 결정을 찾아보세요.'
      : '운영을 유지한 결정은 확인했습니다. 그 전에 받은 위험 보고서에 어떤 권고가 있었나요?')
    if (puzzle.id === 'p19') {
      if (!has('ev02')) return partial(has('ev36') ? '수정 승인 기록은 있습니다. 회사가 공개한 발표표에는 어떤 숫자가 남았나요?' : '생성 조건을 확인했습니다. 회사가 공개한 발표표를 함께 놓아 보세요.')
      if (!has('ev07')) return partial('공개한 수치가 언제 계산됐는지 생성 조건을 확인하세요.')
      return partial('발표표와 출처는 확인했습니다. 수정 승인 기록에서 표기 삭제를 누가 승인했는지 확인하세요.')
    }
    const references = [...puzzle.partialText.matchAll(/\bev\d{2}\b/g)].map(([id]) => id)
    return partial((references.every((id) => draft.selectedEvidenceIds.includes(id)) ? puzzle.partialText : '') ||
      '관련 근거가 일부 있습니다. 이 주장에 빠진 사실을 다른 자료로 확인하세요.')
  }
  if (puzzle.id === 'p02' && draft.selectedEvidenceIds.includes('ev03')) {
    return wrong(puzzle, '전방 사고 영상으로는 차 안의 경고를 확인할 수 없습니다.')
  }
  const reference = [...puzzle.wrongText.matchAll(/\bev\d{2}\b/g)].map(([id]) => id)
  if (reference.length && !reference.every((id) => draft.selectedEvidenceIds.includes(id))) {
    return wrong(puzzle, index.ui('ui.statement_unrelated'))
  }
  return wrong(puzzle, puzzle.wrongText || index.ui('ui.statement_unrelated'))
}

function evalMapping(puzzle: PuzzleDefinitionDto, draft: PuzzleDraftDto): PuzzleEvalResult {
  if (!puzzle.valuePairs || puzzle.valuePairs.length === 0) return wrong(puzzle)
  let correct = 0
  for (const pair of puzzle.valuePairs) {
    const expected = valueOf(puzzle.valuePairs, pair.key)
    const actual = getDraftValue(draft, pair.key)
    if (expected && expected === actual) correct++
  }
  if (correct === puzzle.valuePairs.length) return solved(puzzle)
  if (correct > 0) return partial('일부 항목이 맞습니다. 나머지도 확인하십시오.')
  return wrong(puzzle)
}

function valueOf(values: StringPairDto[] | null | undefined, key: string): string {
  return values?.find((pair) => pair.key === key)?.value ?? ''
}

function evalTimeline(puzzle: PuzzleDefinitionDto, draft: PuzzleDraftDto): PuzzleEvalResult {
  if (!sameOrder(puzzle.orderedIds, draft.placedCards, 'order')) return wrong(puzzle)
  if (puzzle.correctChoiceIds && puzzle.correctChoiceIds.length > 0) {
    if (puzzle.correctChoiceIds.some((id) => hasChoice(draft, id))) return solved(puzzle)
    return partial('사건 배치는 맞습니다. 해석을 선택하십시오.')
  }
  return solved(puzzle)
}

function evalChronology(puzzle: PuzzleDefinitionDto, draft: PuzzleDraftDto): PuzzleEvalResult {
  if (!sameOrder(puzzle.orderedIds, draft.placedCards, 'order')) return wrong(puzzle)
  if (puzzle.correctChoiceIds) {
    if (puzzle.correctChoiceIds.some((id) => hasChoice(draft, id))) return solved(puzzle)
  }
  return partial('시간 순서는 맞습니다. 최종 상태를 선택하십시오.')
}

function evalCrossCamera(puzzle: PuzzleDefinitionDto, draft: PuzzleDraftDto): PuzzleEvalResult {
  const expectedWindow = puzzle.correctChoiceIds?.[0] ?? ''
  if (draft.comparisonWindowId !== expectedWindow) return wrong(puzzle)
  const match = matchEvidenceSet(puzzle.sufficientEvidenceSets, draft.selectedEvidenceIds)
  if (match >= 0) return solved(puzzle, match)
  return partial(puzzle.partialText || '선택한 구간에 필요한 자료를 모두 연결하지 않았습니다.')
}

function evalArgumentChoice(puzzle: PuzzleDefinitionDto, draft: PuzzleDraftDto): PuzzleEvalResult {
  if (puzzle.correctChoiceIds) {
    if (puzzle.correctChoiceIds.some((id) => hasChoice(draft, id))) return solved(puzzle)
  }
  return wrong(puzzle)
}

function evalDiffSelect(puzzle: PuzzleDefinitionDto, draft: PuzzleDraftDto): PuzzleEvalResult {
  if (!puzzle.correctChoiceIds || puzzle.correctChoiceIds.length === 0) return wrong(puzzle)
  const chosen = puzzle.correctChoiceIds.filter((id) => hasChoice(draft, id)).length
  if (chosen === puzzle.correctChoiceIds.length) return solved(puzzle)
  if (chosen > 0) return partial(hasChoice(draft, 'snapshot_sync_cost')
    ? '시간이 줄어든 이유는 찾았습니다. 3.5에서는 어떤 단계가 빠졌나요?'
    : '빠진 단계는 찾았습니다. 성능 기록에서 21ms가 걸리던 작업을 확인하세요.')
  return wrong(puzzle)
}

function evalAssumptionLink(puzzle: PuzzleDefinitionDto, draft: PuzzleDraftDto): PuzzleEvalResult {
  if (puzzle.correctChoiceIds) {
    const any = puzzle.correctChoiceIds.some((id) => hasChoice(draft, id))
    if (!any) return wrong(puzzle)
  }
  const match = matchEvidenceSet(puzzle.sufficientEvidenceSets, draft.selectedEvidenceIds)
  if (match >= 0) return solved(puzzle, match)
  if (draft.selectedEvidenceIds && draft.selectedEvidenceIds.length > 0) {
    if (puzzle.id === 'p13' && draft.selectedEvidenceIds.includes('ev18')) {
      return partial('실제 해제 기록은 있습니다. 설계 문서에서 결함 차량을 어떻게 처리하기로 했는지 찾아보세요.')
    }
    return partial('전제는 맞습니다. 실제 운영에서 깨진 근거를 연결하십시오.')
  }
  return partial('전제를 선택하고 반증 자료를 연결하십시오.')
}

function evalMatrixGap(puzzle: PuzzleDefinitionDto, draft: PuzzleDraftDto): PuzzleEvalResult {
  if (!puzzle.orderedIds || puzzle.orderedIds.length !== 4) return wrong(puzzle)
  const dims = ['sensor', 'overrideState', 'version', 'condition']
  for (let i = 0; i < dims.length; i++) {
    const slot = dims[i] ?? ''
    let value = ''
    for (const card of draft.placedCards ?? []) {
      if (card.slot === slot) value = card.value
    }
    if (value !== puzzle.orderedIds[i]) return partial('사고 조건에 해당하는 조합을 선택하십시오.')
  }
  if (puzzle.correctChoiceIds) {
    if (puzzle.correctChoiceIds.some((id) => hasChoice(draft, id))) return solved(puzzle)
  }
  return partial('조합은 맞습니다. 결론을 선택하십시오.')
}

function evalDeploymentChain(puzzle: PuzzleDefinitionDto, draft: PuzzleDraftDto): PuzzleEvalResult {
  if (!sameOrder(puzzle.orderedIds, draft.placedCards, 'order')) {
    return partial(puzzle.partialText || '설계→설치→조건 이행을 각각 확인하십시오.')
  }
  if (puzzle.correctChoiceIds) {
    if (puzzle.correctChoiceIds.some((id) => hasChoice(draft, id))) return solved(puzzle)
  }
  return partial('연결은 맞습니다. 결론을 선택하십시오.')
}

function evalCounterfactual(puzzle: PuzzleDefinitionDto, draft: PuzzleDraftDto): PuzzleEvalResult {
  if (!puzzle.requiredCaseIds) return wrong(puzzle)
  const ran = puzzle.requiredCaseIds.filter((id) => (draft.ranCaseIds ?? []).includes(id)).length
  if (ran === puzzle.requiredCaseIds.length) return solved(puzzle)
  return partial('세 사례를 모두 실행해야 합니다.')
}

type Edge = PuzzleDraftDto['edges'][number]
export type HearingIssue =
  | { edge: Edge; problem: 'extra' | 'kind' | 'missing' | 'proof' }
  | { item: string; section: string; problem: 'extra' | 'section' | 'missing' | 'proof' }

export function hearingIssues(puzzle: PuzzleDefinitionDto, draft: PuzzleDraftDto): HearingIssue[] {
  const issues: HearingIssue[] = []
  if (puzzle.type === PuzzleTypes.CausalGraph) {
    for (const edge of draft.edges) {
      if (!puzzle.requiredEdges.some((rule) => rule.from === edge.from && rule.to === edge.to)) {
        issues.push({ edge, problem: 'extra' })
      }
    }
    for (const edge of puzzle.requiredEdges) {
      const sameEnds = (entry: Edge) => entry.from === edge.from && entry.to === edge.to
      const placed = draft.edges.find(sameEnds)
      if (!placed || placed.kind !== edge.kind) {
        issues.push({ edge, problem: placed ? 'kind' : 'missing' })
        continue
      }
      const requirement = puzzle.edgeProofRequirements.find(sameEnds)
      const proof = draft.edgeProofs.find((entry) => sameEnds(entry) && entry.kind === edge.kind)
      if (requirement && matchEvidenceSet(requirement.sufficientEvidenceSets, proof?.evidenceIds) < 0) {
        issues.push({ edge, problem: 'proof' })
      }
    }
    return issues
  }

  const sections = new Map(puzzle.reportProofRequirements.map(({ item, section }) => [item, section]))
  sections.set('no_intent_or_criminal_verdict', 'limit')
  for (const entry of draft.reportPlacements) {
    if (!sections.has(entry.item)) issues.push({ ...entry, problem: 'extra' })
  }
  for (const [item, section] of sections) {
    const placed = draft.reportPlacements.find((entry) => entry.item === item)
    if (placed?.section !== section) {
      issues.push({ item, section, problem: placed ? 'section' : 'missing' })
      continue
    }
    const rule = puzzle.reportProofRequirements.find((entry) => entry.item === item)
    const proof = draft.reportEvidence.find((entry) => entry.item === item)
    if (rule && matchEvidenceSet(rule.sufficientEvidenceSets, proof?.evidenceIds) < 0) {
      issues.push({ item, section, problem: 'proof' })
    }
  }
  return issues
}

function evalHearing(puzzle: PuzzleDefinitionDto, draft: PuzzleDraftDto): PuzzleEvalResult {
  const graph = puzzle.type === PuzzleTypes.CausalGraph
  if (graph ? !puzzle.requiredEdges.length : !puzzle.reportProofRequirements.length) return wrong(puzzle)
  const [issue] = hearingIssues(puzzle, draft)
  if (!issue) return solved(puzzle)
  if (issue.problem === 'proof') return partial('근거가 빠진 곳이 있습니다. 표시한 자료를 확인하세요.')
  if (issue.problem === 'extra') return partial('근거로 뒷받침할 수 없는 항목을 빼세요.')
  if (issue.problem === 'kind') return partial('인과선과 신호선의 역할을 다시 확인하세요.')
  if (issue.problem === 'section') return partial('표시한 문장의 구역을 확인하세요.')
  return partial(graph ? '두 기록 사이의 연결이 비어 있습니다.' : '비어 있는 보고서 항목을 채우세요.')
}
