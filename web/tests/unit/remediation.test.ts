import { afterEach, describe, expect, it } from 'vitest'
import { GameSession } from '../../src/app/gameSession'
import { Phases } from '../../src/core/state/gameState'
import { RECORDS, recoveryHint } from '../../src/core/puzzles/radarRecovery'
import { allConditionsMet } from '../../src/core/conditions/conditionEvaluator'
import { hearingIssues, evaluatePuzzle } from '../../src/core/puzzles/puzzleEvaluator'
import { SaveService, saveKeyFor } from '../../src/shared/save/saveService'
import { advanceUntilChoiceOrInteraction, ensureInteraction, expectAccepted, finishScene, loadTestContent, solvePuzzle, solveSceneTo } from '../helpers/testContent'

const index = loadTestContent()
const key = saveKeyFor('autosave')
const create = () => new GameSession(index, new SaveService(index.episode.contentVersion, ''), index.episode.contentVersion, '')
function start(id: string) {
  const session = create()
  session.newGame()
  ensureInteraction(session.dispatcher, session.state, id)
  return session
}

afterEach(() => localStorage.clear())

describe('근거별 피드백과 예상 결과', () => {
  it.each([
    ['p04', ['ev07'], '차량이 직접'],
    ['p09', ['ev18'], '회신'],
    ['p18', ['ev29'], '실제로 내린 결정'],
    ['p18', ['ev30'], '위험 보고서'],
    ['p19', ['ev07','ev36'], '공개한 발표표'],
    ['p19', ['ev02','ev36'], '생성 조건'],
    ['p19', ['ev02','ev07'], '누가 승인'],
  ] as const)('%s에서 빠진 한 가지를 짚고 기존 선택은 유지한다 · %s', (id, ids, hint) => {
    const session = start(id)
    session.execute('SelectStatement', { targetId: index.puzzle(id)!.targetStatementId })
    session.execute('SelectEvidence', { ids: [...ids] })
    expect(session.execute('PresentEvidence').message).toContain(hint)
    expect(session.state.getDraft(id, false)?.selectedEvidenceIds).toEqual(ids)
  })

  it('성능 비용만 맞히면 빠진 처리 단계로 안내한다', () => {
    const session = start('p11')
    session.execute('SelectChoice', { targetId: 'snapshot_sync_cost' })
    expect(session.execute('SubmitPuzzle').message).toContain('어떤 단계')
  })

  it('예상은 취소·복귀할 수 있고 실제 시험 결과와 분리된다', () => {
    const session = start('p16')
    const predict = (value: string) => session.execute('PredictCase', { targetId: 'historical', value })
    expect(predict('invalid').status).toBe('Rejected')
    expectAccepted(predict('no_trip'))
    expect(session.loadGame('autosave').loaded).toBe(true)
    const draft = () => session.state.getDraft('p16', false)!
    expect(draft().values).toContainEqual({ key: 'historical', value: 'no_trip' })
    expect(draft().ranCaseIds).toEqual([])
    expectAccepted(predict(''))
    expect(draft().values).toHaveLength(0)
    expectAccepted(predict('no_trip'))
    expectAccepted(session.execute('RunCounterfactualCase', {targetId: 'historical'}))
    expect(predict('collision').status).toBe('Rejected')
    expect(session.loadGame('autosave').loaded).toBe(true)
    expect(draft().values).toContainEqual({ key: 'historical', value: 'no_trip' })
    expect(draft().ranCaseIds).toEqual(['historical'])
    for (const targetId of ['gate_restored', 'dispatch_blocked']) {
      expectAccepted(session.execute('RunCounterfactualCase', { targetId }))
    }
    expect(session.execute('SubmitPuzzle').status).toBe('Solved')
  })
})

describe('저장 복귀', () => {
  it('타이틀의 빈 상태가 직전 저장을 덮지 않는다', () => {
    const active = create()
    active.newGame()
    expect(active.saveManual('slot_01')).toBe(true)
    const before = localStorage.getItem(saveKeyFor('slot_01'))
    const title = create()
    expect(title.saveManual('slot_01')).toBe(false)
    expect(localStorage.getItem(saveKeyFor('slot_01'))).toBe(before)
  })

  it('이미 찾은 제동 핀은 다시 찾으라고 안내하지 않는다', () => {
    const session = start('p05')
    session.execute('PlaceCard', {slot: 'offset', value: '0'})
    session.execute('PlaceCard', {slot: 'pin_weak_apply', value: 'weak_apply'})
    expect(session.hints.resolve(session.state).levels[2]?.text).toContain('가파른 구간')
    expect(session.hints.resolve(session.state).levels[2]?.text).not.toContain('완만한 구간')
    session.execute('PlaceCard', {slot: 'pin_strong_apply', value: 'strong_apply'})
    expect(session.hints.resolve(session.state).levels[2]?.text).toContain('수첩에 붙이기')
  })
  it('쓰기 실패 시 기존 자동 저장과 현재 편집을 보존하고 다시 시도한다', () => {
    const storage = new Map<string, string>()
    let full = false
    const saves = new SaveService(index.episode.contentVersion, '', {
      getItem: (id) => storage.get(id) ?? null,
      setItem: (id, value) => {
        if (full && id === key) throw new Error('quota')
        storage.set(id, value)
      },
      removeItem: (id) => { storage.delete(id) },
    })
    const session = new GameSession(index, saves, index.episode.contentVersion, '')
    session.newGame()
    const original = storage.get(key)
    full = true
    session.execute('AdvanceDialogue')
    expect(session.saveWarning).toContain('실패')
    expect(session.state.dialogueCursor).toBe(1)
    expect(storage.get(key)).toBe(original)
    full = false
    session.autoSave()
    expect(session.saveWarning).toBe('')
    expect(saves.load('autosave').snapshot?.dialogueCursor).toBe(1)
  })

  it('정렬과 핀을 즉시 보관하고 같은 핀을 다시 눌러도 백업을 바꾸지 않는다', () => {
    const session = start('p05')
    for (const [slot, value] of [['offset', '0'], ['pin_strong_apply', 'strong_apply'], ['pin_weak_apply', 'weak_apply']] as const) {
      session.execute('PlaceCard', { slot, value })
      const saved = localStorage.getItem(key)
      const original = session.state.getDraft('p05', false)
      session.execute('PlaceCard', { slot, value })
      expect(localStorage.getItem(key)).toEqual(saved)
      expect(session.loadGame('autosave').loaded).toBe(true)
      expect(session.state.currentSceneId).toBe('s160')
      expect(session.state.getDraft('p05', false)).toEqual(original)
    }
    expect(session.execute('SubmitPuzzle').status).toBe('Solved')
  })

  it('다른 탭이 진행하면 현재 자동 저장을 덮지 않고 수동 저장을 허용한다', () => {
    const first = create()
    first.newGame()
    const other = create()
    expect(other.loadGame('autosave').loaded).toBe(true)
    first.execute('AdvanceDialogue')
    const latest = localStorage.getItem(key)
    other.execute('AdvanceDialogue')
    expect(other.saveWarning).toContain('다른 탭')
    expect(localStorage.getItem(key)).toBe(latest)
    expect(other.saveManual('slot_01')).toBe(true)
  })

  it('손상된 본체로 정상 백업을 덮지 않는다', () => {
    const session = create()
    session.newGame()
    session.execute('AdvanceDialogue')
    const backup = localStorage.getItem(key + '.bak')
    expect(backup).toBeTruthy()
    localStorage.setItem(key, 'corrupt')
    expect(session.loadGame('autosave').loaded).toBe(true)
    expect(session.saveWarning).toContain('백업')
    session.execute('AdvanceDialogue')
    expect(localStorage.getItem(key + '.bak')).toBe(backup)
  })
})

describe('필수 관찰', () => {
  it.each([0,1,2,3,4,5,6,7])('선택 복원 조합 %i에서 같은 결론과 독립된 문답을 보장한다', (mask) => {
    const session = create()
    session.newGame()
    const records = Object.values(RECORDS)
    for (const [position, record] of records.entries()) {
      solvePuzzle(session.dispatcher, session.state, record.puzzle)
      finishScene(session.dispatcher, session.state)
      if (mask & (1 << position)) {
        for (let i = 0; i < 3 && !session.state.isTopicVisited(record.topic); i++) {
          const draft = session.state.getDraft(record.puzzle, false)!
          const [a,b] = recoveryHint(draft.radarGrid ?? record.grid, draft.radarFields ?? '')!
          expectAccepted(session.execute('SwapRadarBlocks', { targetId: String(a), numeric: b }))
        }
      }
      expect(session.state.isTopicVisited(record.topic)).toBe(Boolean(mask & (1 << position)))
    }
    solveSceneTo(session.dispatcher, session.state, 's710')
    finishScene(session.dispatcher, session.state)
    expect(session.state.solvedPuzzles).toHaveLength(20)
    expect(session.state.isSceneCompleted('s710')).toBe(true)
    expect(session.state.ownedEvidence).toHaveLength(34)
    for (const branch of index.branches.values()) {
      if (!branch.id.endsWith('_restored')) continue
      const requirement = branch.condition.find((condition) => condition.kind === 'TopicVisited')!
      const enabled = allConditionsMet(branch.condition, session.state, index)
      const expected = records.findIndex((record) => record.topic === requirement.id)
      expect(enabled).toBe(Boolean(mask & (1 << expected)))
    }
  })
  it('현장 세 지점 조사만으로는 완료되지 않는다', () => {
    const session = start('p01')
    for (const region of index.puzzle('p01')!.regions) session.execute('InspectRegion', { targetId: region.regionId })
    expect(session.state.isPuzzleSolved('p01')).toBe(false)
    expect(session.execute('MarkObservation', { targetId: 'signal', numeric: 6 }).status).toBe('Rejected')
    session.execute('ReturnToHub')
    expect(session.state.isSceneCompleted('s110')).toBe(false)
    session.execute('EnterScene', { targetId: 's110' })
    expect(session.execute('MarkObservation', { targetId: 'signal', numeric: 17 }).status).toBe('Solved')
  })

  it.each([['p02', 'warning', 'warning_display', 'ev05'], ['p12', 'approval', 'conditional_approval', 'ev23']])(
    '%s 자료 제목만 붙이면 거절하고, 관찰 후 자료를 떼도 관찰은 남는다', (id, targetId, value, evidence) => {
      const session = start(id)
      const puzzle = index.puzzle(id)!
      session.execute('SelectStatement', { targetId: puzzle.targetStatementId })
      session.execute('SelectEvidence', { ids: [evidence] })
      for (const choice of puzzle.correctChoiceIds) session.execute('SelectChoice', { targetId: choice })
      expect(session.execute('PresentEvidence').status).toBe('Rejected')
      expectAccepted(session.execute('MarkObservation', { targetId, value }))
      session.execute('SelectEvidence', { ids: [] })
      session.loadGame('autosave')
      expect(session.execute('PresentEvidence').status).not.toBe('Solved')
      session.execute('SelectEvidence', { ids: [evidence] })
      expect(session.execute('PresentEvidence').status).toBe('Solved')
    })

  it('발표문 원문 열람만으로는 초안 대조를 대신할 수 없다', () => {
    const session = create()
    session.newGame()
    solveSceneTo(session.dispatcher, session.state, 's540')
    advanceUntilChoiceOrInteraction(session.dispatcher, session.state)
    session.execute('OpenEvidence', { targetId: 'ev36' })
    expect(session.execute('ContinueScene').status).toBe('Rejected')
    session.execute('ReturnToHub')
    expect(session.state.isSceneCompleted('s540')).toBe(false)
    session.execute('EnterScene', { targetId: 's540' })
    expect(session.state.phase).toBe(Phases.ReadCheck)
    session.execute('MarkObservation', { targetId: 'revision', value: 'draft' })
    session.execute('ContinueScene')
    expect(session.state.isSceneCompleted('s540')).toBe(true)
  })

  it.each([['s210','ev10','ev11','p06'], ['s230','ev15','ev17','p08']])(
    '%s 제시한 기록 먼저, 나머지 자료는 퍼즐 시작 때 인계한다', (scene, first, later, puzzle) => {
      const session = create()
      session.newGame()
      solveSceneTo(session.dispatcher, session.state, 's200')
      finishScene(session.dispatcher, session.state)
      session.execute('EnterScene', {targetId:'s220'})
      solvePuzzle(session.dispatcher, session.state, 'p07')
      finishScene(session.dispatcher, session.state)
      session.execute('ContinueScene')
      session.execute('EnterScene', {targetId: scene})
      advanceUntilChoiceOrInteraction(session.dispatcher, session.state)
      expect(session.state.owns(first)).toBe(false)
      expectAccepted(session.execute('ChooseBranch', {targetId:'b_' + scene + '_crosscheck'}))
      expect(session.state.owns(first)).toBe(true)
      expect(session.state.owns(later)).toBe(false)
      ensureInteraction(session.dispatcher, session.state, puzzle)
      expect(session.state.owns(later)).toBe(true)
    })
})

describe.each(['p17','p20'])('심리 초안 %s', (id) => {
  it('완성 후 각 항목과 근거를 하나씩 제거하면 그 위치만 지목한다', () => {
    const session = start(id)
    solvePuzzle(session.dispatcher, session.state, id)
    const puzzle = index.puzzle(id)!
    const full = session.state.getDraft(id, false)!
    expect(hearingIssues(puzzle, full)).toEqual([])
    for (const field of ['edges', 'edgeProofs', 'reportPlacements', 'reportEvidence'] as const) {
      for (let i = 0; i < full[field].length; i++) {
        const draft = structuredClone(full)
        draft[field].splice(i, 1)
        const issues = hearingIssues(puzzle, draft)
        expect(issues).toHaveLength(1)
        expect(issues[0]?.problem).toBe(field === 'edges' || field === 'reportPlacements' ? 'missing' : 'proof')
        expect(evaluatePuzzle(puzzle, draft, session.state, index).status).not.toBe('Solved')
      }
    }
  })
  it('쟁점별 보기와 직접 편집에서 삭제한 자료를 다시 가져오지 않는다', () => {
    const session = start(id)
    session.execute('ImportInvestigation', { value: 'prepare' })
    session.execute('SetReviewMode', { value: 'manual' })
    const draft = session.state.getDraft(id, false)!
    if (id === 'p17') {
      const edge = draft.edges[0]!
      session.execute('RemoveEdge', {ids:[edge.from,edge.to]})
      expect(draft.edgeProofs.some((proof)=>proof.from===edge.from && proof.to===edge.to)).toBe(false)
    } else {
      const item = draft.reportPlacements[0]!
      session.execute('RemoveCard', {slot:item.section,value:item.item})
    }
    session.loadGame('autosave')
    session.execute('ImportInvestigation', { value: 'prepare' })
    expect(session.state.getDraft(id, false)).toEqual(draft)
  })
})
