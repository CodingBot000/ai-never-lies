import type { HintDefinitionDto, PuzzleDefinitionDto } from '../content/dto'
import type { ContentIndex } from '../content/contentIndex'
import { GameState, Phases } from '../state/gameState'
import { PUZZLE_OBJECTIVES } from './puzzleObjectives'

export interface HintContext {
  scopeType: string
  scopeId: string
  title: string
  sceneTip: string
  nextAction: string
  levels: HintDefinitionDto[]
}

// 같은 퍼즐의 같은 힌트 단계를 유지하면서 이미 끝낸 조작만 건너뛴다.
function remainingHints(puzzle: PuzzleDefinitionDto, state: GameState): string[] | undefined {
  const draft = state.getDraft(puzzle.id, false)
  if (!draft) return
  const has = (id: string) => draft.selectedEvidenceIds.includes(id)
  if (puzzle.id === 'p01' && puzzle.regions.every(region =>
    draft.placedCards.some(card => card.slot === 'region' && card.value === region.regionId))) {
    return ['세 곳을 모두 확인했습니다. 남은 건 시각 대조입니다.', '충돌 핀과 보행 허용 구간을 겹쳐 보세요.', '‘영상 시각 겹치기’를 누르세요. 충돌은 17초대입니다.']
  }
  if (puzzle.id === 'p05' && draft.placedCards.some(card => card.slot === 'offset' && card.value === '0')) {
    const weak = draft.placedCards.some(card => card.value === 'weak_apply')
    const strong = draft.placedCards.some(card => card.value === 'strong_apply')
    if (weak && strong) return ['두 구간을 모두 표시했습니다.', '이제 표시한 두 시각을 수첩에 남기세요.', '‘감속 구간을 수첩에 붙이기’를 누르세요.']
    const part = weak ? '가파른 구간' : strong ? '완만한 구간' : '완만한 구간과 가파른 구간'
    return ['두 시각이 일치합니다. 속도선의 기울기를 살펴보세요.',
      weak ? '감속이 더 강해지는 지점을 찾아보세요.' : strong ? '앞쪽에서도 속도는 조금씩 줄어듭니다.' : '감속의 세기가 바뀌는 지점을 찾아보세요.',
      '속도선에서 ' + part + '을 누르세요.']
  }
  if (puzzle.id === 'p07' && draft.comparisonWindowId === puzzle.correctChoiceIds[0]) {
    if (has('ev12') && has('ev13')) return ['두 차로를 확인했습니다.', '두 시야를 레이더와 대조할 수 있습니다.', '‘대조 기록 만들기’를 누르세요.']
    const where = has('ev12') ? '교차로 CCTV' : has('ev13') ? '차량 후방 카메라' : '두 영상'
    return ['시각이 일치합니다. 사고 차량의 뒤쪽을 보세요.', where + '에 남은 조사 표시를 살펴보세요.', where + '에서 테두리 안의 차로를 누르세요.']
  }
  const warning = puzzle.id === 'p02'
  if ((warning && state.getBranchValue('s120_warning')) ||
      (puzzle.id === 'p12' && state.getBranchValue('s411_approval'))) {
    const source = warning ? 'ev05' : 'ev23'
    const attached = has(source)
    const target = draft.selectedStatementId === puzzle.targetStatementId
    const detail = warning ? '차내 경고는' : '후속 승인은'
    const steps = []
    if (!target) steps.push('두 번째 증언을 선택하세요.')
    if (!attached) steps.push('‘증거 선택’에서 ' + source + '을 붙이세요.')
    if (!warning && !puzzle.correctChoiceIds.some(id => draft.choiceIds.includes(id))) steps.push('승인 조건의 이행 확인이 남은 결론을 고르세요.')
    steps.push('‘증거 제시’를 누르세요.')
    return [detail + ' 이미 수첩에 있습니다.',
      !attached ? '확인한 자료를 진술에 다시 붙이면 됩니다.' : !target ? '자료는 그대로 두고 모순되는 진술을 찾아보세요.' : '진술과 근거를 연결했습니다.',
      steps.join(' ')]
  }
}

/** 현재 문맥의 잠금된 힌트만 반환한다. 미래 정답을 전체 검색해 노출하지 않는다. */
export class HintService {
  private readonly index: ContentIndex

  constructor(index: ContentIndex) {
    this.index = index
  }

  resolve(state: GameState): HintContext {
    const context: HintContext = {
      scopeType: 'scene',
      scopeId: state.currentSceneId,
      title: '',
      sceneTip: '',
      nextAction: '',
      levels: [],
    }
    const scene = this.index.scene(state.currentSceneId)
    context.title = scene ? scene.id : ''
    context.sceneTip = scene ? '대화를 읽고 새로 확인한 사실을 살펴보세요.' : '새 조사를 시작하거나 저장된 사건을 이어가세요.'

    switch (state.phase) {
      case Phases.Interaction: {
        const puzzle = this.index.puzzle(state.activePuzzleId)
        if (puzzle) {
          context.scopeType = 'puzzle'
          context.scopeId = puzzle.id
          context.title = puzzle.id
          context.sceneTip = PUZZLE_OBJECTIVES[puzzle.id] ?? '현재 조사에서 필요한 근거를 연결하세요.'
          const remaining = remainingHints(puzzle, state)
          for (const hint of this.index.allHints()) {
            if (hint.scopeType !== 'puzzle' || hint.scopeId !== puzzle.id) continue
            const text = remaining?.[hint.level - 1]
            context.levels.push(text ? { ...hint, text } : hint)
          }
          context.levels.sort((a, b) => a.level - b.level)
        }
        break
      }
      case Phases.HubActive: {
        context.sceneTip = '해결하고 싶은 질문에 해당하는 조사 장소를 고르세요.'
        const hub = this.index.scene(state.currentSceneId)
        if (hub?.childSceneIds) {
          for (const childId of hub.childSceneIds) {
            if (!state.isSceneCompleted(childId)) {
              const child = this.index.scene(childId)
              context.nextAction = child ? child.id : childId
              break
            }
          }
        }
        break
      }
      case Phases.ReadCheck: {
        context.sceneTip = '증거책에서 아직 읽지 않은 필수 자료를 열어 보세요.'
        const current = this.index.scene(state.currentSceneId)
        if (current?.requiredObservation === 'revision') context.sceneTip = '가림막을 밀거나 초안 보기를 눌러 발표문의 차이를 찾으세요.'
        if (current?.requiredReadEvidenceIds) {
          for (const evidenceId of current.requiredReadEvidenceIds) {
            if (!state.hasRead(evidenceId)) {
              const evidence = this.index.evidenceDef(evidenceId)
              context.nextAction = evidence ? evidence.title : evidenceId
              break
            }
          }
        }
        break
      }
      case Phases.BranchChoice: {
        context.sceneTip = '확인하고 싶은 질문이나 답변을 고르세요.'
        break
      }
      case Phases.ReadyToExit:
      case Phases.Completed: {
        context.sceneTip = '확인한 내용을 정리하고 다음 단계로 이동하세요.'
        break
      }
      default:
        context.nextAction = state.currentSceneId
        break
    }
    return context
  }

  sceneHint(sceneId: string): HintDefinitionDto | null {
    for (const hint of this.index.allHints()) {
      if (hint.scopeType === 'scene' && hint.scopeId === sceneId && hint.level === 1) return hint
    }
    return null
  }
}
