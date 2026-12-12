import { test, expect, type Page } from '@playwright/test'
import type { ProgressSnapshot } from '../../src/core/content/dto'
import { SAVE_KEYS } from '../../src/shared/save/saveKeys'
import { loadTestContent } from '../helpers/testContent'

const index = loadTestContent()

// Each row starts at the title with no save. No fixture loads or test commands.
const routes = [
  { restore: '없음', first: [130,110,120], second: [210,230,220], records: [], family: 'skip' },
  { restore: 'A', first: [110,120,130], second: [220,230,210], records: ['crosscheck'], family: 'accept' },
  { restore: 'B', first: [120,130,110], second: [220,210,230], records: ['crosscheck','restored'], family: 'skip' },
  { restore: 'AB', first: [120,110,130], second: [230,220,210], records: ['restored'], family: 'skip' },
  { restore: 'C', first: [110,130,120], second: [210,220,230], records: ['crosscheck'], family: 'skip' },
  { restore: 'AC', first: [130,120,110], second: [230,210,220], records: ['crosscheck'], family: 'skip' },
  { restore: 'BC', first: [120,130,110], second: [220,230,210], records: ['restored','crosscheck'], family: 'accept' },
  { restore: 'ABC', first: [130,110,120], second: [230,210,220], records: ['restored'], family: 'decline' },
]

async function snapshot(page: Page): Promise<ProgressSnapshot> {
  const raw = await page.evaluate(key => localStorage.getItem(key), SAVE_KEYS.autosave)
  return JSON.parse(JSON.parse(raw!).payloadJson)
}

async function play(page: Page, route: typeof routes[number]) {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({
    textSpeed: 'instant', reducedMotion: true, muted: true,
  })), SAVE_KEYS.settings)
  await page.goto('/')
  await expect(page.locator('.anl-dev-banner')).toHaveCount(0)
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const action = (name: string) => page.locator('[data-action="' + name + '"]')
  const next = () => action('continue-scene').click()
  const hub = () => action('continue-hub').click()
  const card = (id: number) => page.locator('[data-scene-id="s' + id + '"]')
  const choice = (name: string) => page.locator('[data-branch-id="b_s' + name + '"]')
  const drain = async () => {
    const advance = action('advance-dialogue')
    for (let i = 0; i < 50 && await advance.isVisible(); i++) await page.keyboard.press('Space')
    await expect(advance).toHaveCount(0)
  }
  const enter = async (id: number) => {
    if (route.restore === 'ABC' && [210,220,230].includes(id)) {
      await page.locator('[data-vehicle-target="s' + id + '"]').click()
    } else await card(id).click()
    await expect(page.locator('.anl-shell')).toHaveAttribute('data-current-scene', 's' + id)
    await drain()
  }
  const ask = async (name: string) => {
    await choice(name).click()
    await drain()
  }
  const finishQuestions = async () => {
    await action('continue-branches').click()
    await drain()
  }
  const resume = async () => {
    await page.reload()
    await button(/이어하기/).click()
    await button('불러오기').first().click()
  }
  const recover = async (key: string) => {
    if (!route.restore.includes(key)) return
    await button(/블록 맞춰/).click()
    const grid = page.locator('.radar-grid')
    if (key === 'C') await expect(page.locator('.recovery-index [data-match="true"]')).toHaveCount(8)
    for (let i = 0; i < 3 && await grid.isVisible(); i++) {
      await button('힌트').click()
      const pair = grid.locator('[data-hint="true"]')
      await expect(pair).toHaveCount(2)
      for (const block of await pair.all()) await block.click()
      if (i === 0 && route.restore === 'ABC') {
        const fields = page.locator('.radar-recovery')
        const progress = await fields.getAttribute('data-progress')
        await button('닫기').click()
        await resume()
        await button(/복원 이어하기/).click()
        await expect(fields).toHaveAttribute('data-progress', progress!)
      }
    }
    if (key === 'C') {
      await expect(page.locator('.recovery-index [data-match="true"]')).toHaveText('7')
      await expect(page.locator('.recovery-index')).toContainText('시험 결과는 없습니다')
    }
    await button('면담 선택하기').click()
  }

  async function solve(id: string) {
    const puzzle = index.puzzle(id)!
    const root = page.locator('[data-puzzle-id="' + id + '"]')
    await expect(root).toBeVisible()
    const pick = (attr: string, value: string) => root.locator('[data-' + attr + '="' + value + '"]').click()
    if (puzzle.targetStatementId) await pick('statement-id', puzzle.targetStatementId)
    if (id === 'p01') {
      for (const spot of await root.locator('.anl-region').all()) await spot.click()
      await button(/영상 시각 겹치기/).click()
    } else if (id === 'p02') {
      await button('경고음').click()
      await button('경고 화면을 진술에 붙이기').click()
    } else if (id === 'p04' && route.restore === 'A') {
      await pick('source','ev02')
      await button(/수첩의 출처 대조 붙이기/).click()
      const draft = (await snapshot(page)).puzzleDrafts.find(d => d.puzzleId === id)
      expect(draft?.selectedEvidenceIds).toEqual(['ev02','ev06','ev07'])
    } else if (id === 'p05') {
      await button('두 충돌 지점 맞추기').click()
      await pick('pin', 'strong_apply')
      await pick('pin', 'weak_apply')
    } else if (id === 'p07') {
      await button(/충돌 직전 · 레이더/).click()
      for (const spot of await root.locator('.anl-region').all()) await spot.click()
    } else if (id === 'p17') {
      for (const edge of ['n_false_rear','n_gate_removed','n_trusted_rear','n_onroad','n_brake_limit']) await pick('join', edge)
      if (route.restore === 'ABC') {
        const before = await snapshot(page)
        await button('인과 경로 재생').click()
        await button('경로 멈춤').click()
        await pick('path-step','3')
        await expect(root.locator('.hearing-path')).toContainText('대조시험')
        await expect(root.locator('.hearing-path summary').first()).toBeVisible()
        expect(await snapshot(page)).toEqual(before)
      }
    } else if (id === 'p20') {
      await pick('review', 'postIncident')
      await pick('review', 'limit')
    } else {
      if (id === 'p12') await button('후속 기록').click()
      if (['source_mapping','trace_mapping'].includes(puzzle.type)) {
        for (const pair of puzzle.valuePairs) {
          await pick('slot', pair.key)
          await pick('value', pair.value)
        }
      }
      for (const value of puzzle.orderedIds) await pick('value', value)
      if (id === 'p14' && route.restore === '없음') {
        await expect(root.getByRole('status')).toContainText('조건 4 / 4')
        await pick('value','rain_night')
        await expect(root.getByRole('status')).toContainText('조건 3 / 4')
        await pick('value','rain_night')
      }
      if (id === 'p15' && route.restore === '없음') {
        await root.getByText(/조합 시험 보류 · 승인 조건과 시험표 대조/).click()
        await expect(root.getByText(index.evidenceDef('ev26')!.title, { exact:true })).toBeVisible()
      }
      if (id === 'p08' || id === 'p10' || id === 'p11') {
        const compare = {
          p08: ['사고 당일로 넘기기', 'conditional_active', '3'],
          p10: ['사고 조건 겹쳐 보기', 'safe_by_count', 'exposure'],
          p11: ['처리 순서 겹치기', 'scalar_compare_cost_21ms', '100'],
        } as const
        const [label, wrong, position] = compare[id]
        const used = route.restore === 'ABC'
        if (used) await button(label).click()
        if (used || route.restore === '없음') {
          await pick('choice-id', wrong)
          await action('submit-puzzle').click()
          await expect(page.locator('.anl-shell')).toHaveAttribute('data-last-result', /Rejected|Partial/)
          await page.locator('.anl-toast button').click()
          await pick('choice-id', wrong)
        }
        const draft = (await snapshot(page)).puzzleDrafts.find(d => d.puzzleId === id)
        expect(draft?.comparisonWindowId).toBe(used ? position : '')
      }
      for (const answer of puzzle.correctChoiceIds) await pick('choice-id', answer)
      for (const source of puzzle.sufficientEvidenceSets[0]?.requiredIds ?? []) await pick('source', source)
      if (id === 'p16' && route.restore === 'ABC') {
        await root.locator('select').first().selectOption('no_trip')
        await resume()
        await expect(root.locator('select').first()).toHaveValue('no_trip')
      }
      for (const trial of puzzle.requiredCaseIds) await pick('case-id', trial)
      if (id === 'p16' && route.restore === 'ABC') {
        await resume()
        await expect(root.locator('tr').first()).toContainText('내 예상 · 운행 없음')
        await expect(root.locator('tr').first()).toContainText('27.5km/h')
      }
    }
    if (id !== 'p01') await action('submit-puzzle').click()
    await expect(root).toHaveCount(0)
    await drain()
  }

  await button(/새 게임/).click()
  await drain()
  await next()
  await drain()
  await finishQuestions()
  const readPair = async () => {
    const sources = page.locator('.case-paper button')
    await sources.nth(0).click()
    await sources.nth(1).click()
    await next()
    await drain()
  }
  await readPair()
  await expect(card(110)).toContainText('첫 조사 추천')
  const passengerFirst = route.first.indexOf(120) < route.first.indexOf(130)
  const presentEarly = passengerFirst && route.restore !== 'AB' && route.restore !== 'B'
  for (const id of route.first) {
    await enter(id)
    if (id === 110) {
      await solve('p01')
      await recover('A')
    } else if (id === 120) {
      await finishQuestions()
      await solve('p02')
      if (route.restore === 'A') {
        await button('수첩').click()
        const entry = page.locator('.notebook-question')
        await entry.locator('summary').click()
        await expect(entry.locator('[data-record-source="ev05"]')).toBeVisible()
        await expect(entry.locator('[data-region="warning_display"]')).toBeVisible()
        await expect(entry).toContainText('1.79초')
        await button('닫기').click()
      }
    } else {
      await expect(choice('130_warning')).toHaveCount(passengerFirst ? 1 : 0)
      if (presentEarly) await ask('130_warning')
      if (route.restore.includes('A') && route.first.indexOf(110) < route.first.indexOf(130)) await ask('130_restored')
      await ask('130_origin')
    }
    await next()
  }
  const revisitA = route.restore.includes('A') && route.first.indexOf(110) > route.first.indexOf(130)
  if (revisitA || route.restore === 'AB') {
    await expect(card(130)).toContainText('추가 질문')
    await enter(130)
    await expect(choice('130_origin')).toHaveCount(0)
    if (revisitA) await ask('130_restored')
    await ask('130_warning')
    await finishQuestions()
    await next()
  }
  await hub()
  for (const id of ['p03','p04','p05']) {
    await drain()
    await solve(id)
    await next()
  }
  await drain()
  await next()
  await drain()

  const cameraFirst = (id: number) => route.second.indexOf(220) < route.second.indexOf(id)
  async function present(id: number, revisit: boolean) {
    const documents = id === 210 ? ['ev10','ev11'] : ['ev15','ev17','ev16']
    const earned = revisit ? [...documents] : []
    const check = async () => {
      const { ownedEvidenceIds } = await snapshot(page)
      expect(ownedEvidenceIds.filter(ev => documents.includes(ev)).sort()).toEqual([...earned].sort())
    }
    await check()
    if (revisit || cameraFirst(id)) {
      await expect(choice(id + '_restored')).toHaveCount(route.restore.includes('B') ? 1 : 0)
      for (const evidence of route.records) {
        const source = documents[evidence === 'crosscheck' ? 0 : 1]!
        const question = id + '_' + evidence
        await choice(question).click()
        const chip = page.locator('.reply-evidence')
        await expect(chip).toContainText(index.evidenceDef(source)!.title)
        if (route.restore === 'BC' && evidence === 'restored') {
          await action('advance-dialogue').click()
          const before = await snapshot(page)
          expect(before.branchResponseId).toBe('b_s' + question)
          expect(before.dialogueCursor).toBe(1)
          await resume()
          await expect(chip).toContainText(index.evidenceDef(source)!.title)
          await expect(page.locator('.anl-dialogue__text')).toHaveText(index.branch('b_s' + question)!.dialogue[1]!.text)
        }
        await drain()
        if (!revisit) earned.push(source)
        await check()
      }
    } else {
      await expect(choice(id + '_restored')).toHaveCount(0)
      await expect(choice(id + '_crosscheck')).toHaveCount(0)
    }
    await finishQuestions()
    expect((await snapshot(page)).ownedEvidenceIds).toEqual(expect.arrayContaining(documents))
  }

  for (const id of route.second) {
    await enter(id)
    if (id === 220) {
      await finishQuestions()
      await solve('p07')
      await recover('B')
    } else {
      await present(id, false)
      await solve(id === 210 ? 'p06' : 'p08')
    }
    await next()
  }
  for (const id of [210,230]) {
    if (cameraFirst(id) || !route.records.length) continue
    await expect(card(id)).toContainText('추가 질문')
    await enter(id)
    await present(id, true)
    await next()
  }
  await hub()
  await drain()
  await ask('240_request')
  await next()
  await drain()
  await enter(310)
  await solve('p09')
  await next()
  await enter(320)
  await solve('p10')
  await next()
  await enter(330)
  await finishQuestions()
  await next()
  await hub()
  await drain()
  await ask('340_continue')
  await next()
  await drain()

  const lateIndex = route.restore === 'ABC' || route.restore === 'AC'
  const inspectTests = async () => {
    await enter(430)
    await solve('p14')
    await recover('C')
    await next()
  }
  await expect(card(411)).toBeDisabled()
  if (!lateIndex) await inspectTests()
  await expect(card(411)).toBeDisabled()
  if (route.restore === 'C') await expect(card(411)).toContainText('질문 보관')
  await enter(410)
  await solve('p11')
  await next()
  await drain()
  for (const id of [411,420]) {
    if (id === 420) await enter(id)
    if (!lateIndex && route.restore.includes('C')) {
      await ask(id + '_restored')
      await finishQuestions()
    }
    await solve(id === 411 ? 'p12' : 'p13')
    await next()
  }
  if (lateIndex) {
    await inspectTests()
    for (const id of [411,420]) {
      await expect(card(id)).toContainText('추가 질문')
      await enter(id)
      await ask(id + '_restored')
      await finishQuestions()
      await next()
      await expect(card(id)).not.toContainText('추가 질문')
    }
  }

  await hub()
  await drain()
  await solve('p15')
  await ask('440_request')
  await next()
  await drain()
  await readPair()
  await next()
  await drain()
  for (const id of passengerFirst ? [510,540] : [540,510]) {
    await enter(id)
    if (id === 540) await button('초안 보기').click()
    else await solve('p16')
    await next()
  }
  if (route.family !== 'skip') {
    await enter(520)
    await next()
    await enter(530)
    await ask('530_' + route.family)
    await next()
  }
  await hub()
  await drain()
  await ask('550_skip_optional')
  await next()
  await drain()
  await next()
  for (const id of ['p17','p18','p19','p20']) {
    await drain()
    await solve(id)
    await next()
  }
  await drain()
  if (route.restore === 'ABC') {
    const replay = page.locator('.case-replay')
    const before = await snapshot(page)
    await expect(replay).toContainText('47.0 km/h')
    await replay.getByRole('button',{ name: /1.80초/ }).click()
    await expect(replay).toContainText('복원한 전송 기록')
    await replay.getByRole('button',{ name: /0.46초/ }).click()
    await expect(replay).toContainText('37.8 km/h')
    await button('기록 순서대로 재생').click()
    await replay.locator('summary').first().click()
    await expect(button('멈춤')).toHaveCount(0)
    await replay.getByRole('slider').press('End')
    await expect(replay).toContainText('27.5 km/h')
    await expect(replay.locator('.case-frame img')).toHaveCount(0)
    expect(await snapshot(page)).toEqual(before)
  }
  await next()
  await drain()
  await ask(route.family === 'accept' ? '700_prevention' : '700_facts')
  await next()
  await drain()
  await expect(page.locator('.anl-archive')).toBeVisible()
  const save = await snapshot(page)
  const skipped = route.family === 'skip' ? ['s520','s530'] : []
  expect([...save.completedSceneIds].sort()).toEqual([...index.scenes.keys()].filter(s => !skipped.includes(s)).sort())
  expect([...save.solvedPuzzleIds].sort()).toEqual([...index.puzzles.keys()].sort())
  const missing = route.family === 'accept' ? [] : route.family === 'skip' ? ['ev34','ev35'] : ['ev35']
  expect([...save.ownedEvidenceIds].sort()).toEqual([...index.evidence.keys()].filter(ev => !missing.includes(ev)).sort())
  const topics = [
    ...(route.restore.includes('A') ? ['s110_frames_restored','b_s130_restored'] : []),
    ...(route.restore.includes('B') ? ['s220_radar_restored','b_s210_restored','b_s230_restored'] : []),
    ...(route.restore.includes('C') ? ['s430_index_restored','b_s411_restored','b_s420_restored'] : []),
  ]
  expect(save.visitedTopicIds.filter(t => t.endsWith('_restored')).sort()).toEqual(topics.sort())
  expect(save.branchValues.map(pair => pair.key)).toEqual(expect.arrayContaining([
    's110_signal','s120_warning','s411_approval','s540_revision',
  ]))
  await button('타이틀로 돌아가기').click()
  await button(/사건 기록/).click()
  const archive = page.getByRole('dialog', { name: '사건 기록' })
  await archive.getByText('내 조사 순서와 복원 기록').click()
  const pinned = archive.locator('.case-log > details').filter({ hasText: '현장 · 신호 대조' })
  await pinned.locator('summary').first().click()
  await expect(pinned.locator('[data-record-source="ev04"]')).toBeVisible()
  expect(await snapshot(page)).toEqual(save)
  await expect(archive.locator('strong').filter({ hasText: '복원 기록 제시' })).toHaveCount(topics.filter(t => t.startsWith('b_')).length)
  if (presentEarly) await expect(archive).toContainText('차내 경고를 먼저 제시함')
  if (revisitA || route.restore === 'AB') await expect(archive).toContainText('원본을 요청한 뒤 차내 경고를 제시함')
  if (route.restore === 'B') await expect(archive).toContainText('승객에게 받은 영상은 아직 제시하지 않았다')
  await expect(archive.getByText('정비실 · 대조 기록을 제시함')).toHaveCount(route.records.includes('crosscheck') ? 1 : 0)
  await expect(archive).toContainText(route.family === 'accept' ? '동의한 자료를 기록함' :
    route.family === 'decline' ? '대화만 기록함' : '유족 면담 생략')
  expect(errors).toEqual([])
}

for (const route of routes) {
  test('선택 복원 ' + route.restore + ' · ' + route.first.join('→') + ' · ' + route.second.join('→'), async ({page}) => {
    await play(page, route)
  })
}
