import { expect, test, type Page } from '@playwright/test'
import { ensureInteraction, finishScene, freshDispatcher, loadTestContent, send, solvePuzzle, solveSceneTo } from '../helpers/testContent'
import type { GameState } from '../../src/core/state/gameState'
import { saveKeyFor, SaveService } from '../../src/shared/save/saveService'

const index = loadTestContent()

// Use a valid save reached through the same scene commands as the normal keyboard route.
async function resume(page: Page, puzzle: string) {
  const { state, dispatcher } = freshDispatcher(index)
  ensureInteraction(dispatcher, state, puzzle)
  await loadSaved(page, state)
}

async function loadSaved(page: Page, state: GameState, size = '100') {
  const values = new Map<string, string>()
  const saves = new SaveService(index.episode.contentVersion, '', {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value) },
    removeItem: (key) => { values.delete(key) },
  })
  expect(saves.save(state, 'autosave')).toBe(true)
  const autosave = saveKeyFor('autosave')
  await page.addInitScript(({ key, value, textSize }) => {
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, value)
      localStorage.setItem('anl.ep01.settings', JSON.stringify({ textSpeed: 'instant', reducedMotion: true, textSize }))
    }
  }, { key: autosave, value: values.get(autosave)!, textSize: size })
  await page.goto('/')
  await load(page)
}

async function load(page: Page) {
  await page.getByRole('button', { name: /이어하기/ }).click()
  await page.getByRole('button', { name: '불러오기' }).first().click()
}

for (const id of ['p08', 'p10', 'p11']) {
  test(id + ' 보조 비교를 바꿔도 새로고침 뒤 같은 위치에서 이어간다', async ({ page }) => {
    await resume(page, id)
    const puzzle = page.locator('[data-puzzle-id="' + id + '"]')
    const toggle = page.getByRole('button', { name: '사고 조건 겹쳐 보기' })
    const slider = puzzle.getByRole('slider')
    if (id === 'p08') {
      for (const ev of index.puzzle(id)!.orderedIds) await puzzle.locator('[data-value="' + ev + '"]').click()
      await slider.press('ArrowRight')
    } else if (id === 'p10') {
      await toggle.click()
    } else {
      await page.getByRole('button', { name: '처리 순서 겹치기', exact: true }).click()
      await slider.press('ArrowLeft')
    }
    await page.reload()
    await load(page)
    if (id === 'p10') {
      await expect(toggle).toHaveAttribute('aria-pressed', 'true')
      await expect(puzzle).toContainText('함께 겪은 횟수 · 미집계')
      await toggle.click()
    } else {
      await expect(slider).toHaveValue(id === 'p08' ? '1' : '99')
      await slider.press('Home')
    }
    await page.reload()
    await load(page)
    if (id === 'p10') await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    else await expect(slider).toHaveValue('0')
  })
}

test('버전 비교 막대를 놓는 순간에만 새 위치를 저장한다', async ({ page }) => {
  await resume(page, 'p11')
  const slider = page.getByRole('slider', { name: '두 버전의 처리 순서 겹치기' })
  await slider.scrollIntoViewIfNeeded()
  const rect = (await slider.boundingBox())!
  const y = rect.y + rect.height / 2
  const saved = () => page.evaluate(key => localStorage.getItem(key), saveKeyFor('autosave'))
  const before = await saved()
  await page.mouse.move(rect.x + 7, y)
  await page.mouse.down()
  await page.mouse.move(rect.x + rect.width * 0.7, y, { steps: 8 })
  const value = await slider.inputValue()
  expect(Number(value)).toBeGreaterThan(50)
  expect(await saved()).toEqual(before)
  await page.mouse.up()
  expect(await saved()).not.toEqual(before)
  await page.reload()
  await load(page)
  await expect(slider).toHaveValue(value)
})

test.describe('작은 가로 화면의 면담', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 320 } })

  test('150%에서 복원한 신호를 제시하고 박도윤의 자료를 인계받는다', async ({ page }) => {
    const { state, dispatcher } = freshDispatcher(index)
    solveSceneTo(dispatcher, state, 's200')
    finishScene(dispatcher, state)
    send(dispatcher, 'EnterScene', { targetId: 's220' })
    solvePuzzle(dispatcher, state, 'p07')
    finishScene(dispatcher, state)
    await loadSaved(page, state, '150')
    await page.addStyleTag({ content: ':root { --anl-safe-left: 59px; --anl-safe-right: 59px; --anl-safe-bottom: 21px; }' })
    await page.getByRole('button', { name: /블록 맞춰/ }).tap()
    for (let i = 0; i < 3; i++) {
      await page.getByRole('button', { name: '힌트', exact: true }).tap()
      const pair = page.locator('.radar-block[data-hint="true"]')
      await expect(pair).toHaveCount(2)
      for (const tile of await pair.all()) await tile.tap()
    }
    await page.getByRole('button', { name: '면담 선택하기' }).tap()
    await page.locator('[data-lead-scene="s210"]').tap()
    const next = page.locator('.anl-dialogue__next')
    for (let i = 0; i < 20 && await next.count(); i++) await next.tap()
    await page.locator('[data-branch-id="b_s210_restored"]').tap()
    for (let i = 0; i < 20 && await next.count(); i++) await next.tap()
    await page.locator('[data-action="continue-branches"]').tap({ timeout: 5000 })
    await expect(page.locator('[data-puzzle-id="p06"]')).toBeVisible()
  })
})

for (const graph of [true, false]) {
  test(`${graph ? '인과판' : '보고서'} 초안 삭제를 보존하고 같은 자리에서 고친다`, async ({ page }) => {
    await resume(page, graph ? 'p17' : 'p20')
    const footer = page.locator('.hearing-submit')
    await expect(footer).toHaveAttribute('data-ready', 'false')
    if (graph) {
      for (const from of ['n_gate_removed', 'n_false_rear', 'n_trusted_rear', 'n_onroad', 'n_brake_limit']) {
        await page.locator(`[data-join="${from}"]`).click()
      }
    } else {
      await expect(footer).toContainText('2개')
      await page.locator('[data-review="postIncident"]').click()
      await expect(footer).toContainText('1개')
      await page.locator('[data-review="limit"]').click()
    }
    const count = page.locator('.hearing-columns > section:first-child > strong')
    await page.reload()
    await load(page)
    await expect(count).toContainText(graph ? '8 / 8' : '9 / 9')
    await expect(footer).toHaveAttribute('data-ready', 'true')
    await page.getByRole('button', { name: '직접 편집' }).click()
    if (graph) await page.locator('.anl-edge-list li').first().locator('button').last().click()
    else await page.locator('.anl-report__sections [data-report-item="unsafe_brake_limiting"]').click()
    await page.reload()
    await load(page)
    await page.getByRole('button', { name: '쟁점별로 보기' }).click()
    await expect(count).toContainText(graph ? '7 / 8' : '8 / 9')
    await expect(footer).toHaveAttribute('data-ready', 'false')
    const submit = page.locator('[data-action="submit-puzzle"]')
    await submit.click()
    await expect(page.locator('.anl-shell')).toHaveAttribute('data-last-result', 'Partial')
    await page.locator('.anl-toast button').click()
    await page.locator('[data-action="repair-review"]').click()
    await expect(count).toContainText(graph ? '8 / 8' : '9 / 9')
    await submit.click()
    await expect(page.locator('.anl-shell')).toHaveAttribute('data-last-result', 'Solved')
  })
}

test('제동 핀 하나와 두 개를 자동 저장에서 복구한다', async ({ page }) => {
  await resume(page, 'p05')
  await page.getByRole('button', {name:'두 충돌 지점 맞추기'}).click()
  for (const pin of ['strong_apply','weak_apply']) {
    const segment = page.locator(`[data-pin="${pin}"]`)
    await segment.click()
    await page.reload()
    await load(page)
    await expect(segment).toHaveAttribute('aria-pressed','true')
  }
  await page.locator('[data-action="submit-puzzle"]').click()
  await expect(page.locator('.anl-shell')).toHaveAttribute('data-last-result', 'Solved')
})

test('초안 보기를 건너뛰면 허브에 미확인 상태로 돌아온다', async ({ page }) => {
  await resume(page, 'p16')
  for (const id of ['historical','gate_restored','dispatch_blocked']) await page.locator(`[data-case-id="${id}"]`).click()
  await page.locator('[data-action="submit-puzzle"]').click()
  const advance = async () => {
    for (let i = 0; i < 12 && await page.locator('[data-action="advance-dialogue"]').count(); i++) await page.keyboard.press('Space')
  }
  await advance()
  await page.locator('[data-follow="s540"]').click()
  await advance()
  await page.locator('[data-action="continue-scene"]').click()
  const card = page.locator('[data-scene-id="s540"]')
  await expect(card).toContainText('초안 대조 남음')
  await expect(page.locator('[data-action="continue-hub"]')).toBeDisabled()
  await card.click()
  await page.getByRole('button', {name:'초안 보기'}).click()
  await page.locator('[data-action="continue-scene"]').click()
  await expect(card).toHaveAttribute('data-completed', 'true')
  await expect(page.locator('[data-action="continue-hub"]')).toBeEnabled()
})
