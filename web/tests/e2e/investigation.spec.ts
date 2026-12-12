import { expect, test, type Page } from '@playwright/test'
import { ensureInteraction, freshDispatcher, loadTestContent } from '../helpers/testContent'
import { saveKeyFor, SaveService } from '../../src/shared/save/saveService'

const index = loadTestContent()

// Use a valid save reached through the same scene commands as the normal keyboard route.
async function resume(page: Page, puzzle: string) {
  const { state, dispatcher } = freshDispatcher(index)
  ensureInteraction(dispatcher, state, puzzle)
  const values = new Map<string, string>()
  const saves = new SaveService(index.episode.contentVersion, '', {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value) },
    removeItem: (key) => { values.delete(key) },
  })
  expect(saves.save(state, 'autosave')).toBe(true)
  const autosave = saveKeyFor('autosave')
  await page.addInitScript(({ key, value }) => {
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, value)
      localStorage.setItem('anl.ep01.settings', JSON.stringify({ textSpeed: 'instant', reducedMotion: true }))
    }
  }, { key: autosave, value: values.get(autosave)! })
  await page.goto('/')
  await load(page)
}

async function load(page: Page) {
  await page.getByRole('button', { name: /이어하기/ }).click()
  await page.getByRole('button', { name: '불러오기' }).first().click()
}

for (const graph of [true, false]) {
  test(`${graph ? '인과판' : '보고서'} 초안 삭제를 보존하고 같은 자리에서 고친다`, async ({ page }) => {
    await resume(page, graph ? 'p17' : 'p20')
    if (graph) {
      for (const from of ['n_gate_removed', 'n_false_rear', 'n_trusted_rear', 'n_onroad', 'n_brake_limit']) {
        await page.locator(`[data-join="${from}"]`).click()
      }
    } else {
      await page.locator('[data-review="postIncident"]').click()
      await page.locator('[data-review="limit"]').click()
    }
    const count = page.locator('.hearing-columns > section:first-child > strong')
    await page.reload()
    await load(page)
    await expect(count).toContainText(graph ? '8 / 8' : '9 / 9')
    await page.getByRole('button', { name: '직접 편집' }).click()
    if (graph) await page.locator('.anl-edge-list li').first().locator('button').last().click()
    else await page.locator('.anl-report__sections [data-report-item="unsafe_brake_limiting"]').click()
    await page.reload()
    await load(page)
    await page.getByRole('button', { name: '쟁점별로 보기' }).click()
    await expect(count).toContainText(graph ? '7 / 8' : '8 / 9')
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
