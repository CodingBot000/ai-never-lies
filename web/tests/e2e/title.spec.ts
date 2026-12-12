import { expect, test } from '@playwright/test'

test('타이틀이 콘솔 오류 없이 렌더링된다', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(String(error)))

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'AI는 거짓말을 하지 않는다' })).toBeVisible()
  await expect(page.getByRole('button', { name: /새 게임/ })).toBeEnabled()
  await expect(page.getByRole('button', { name: /이어하기/ })).toBeDisabled()
  await expect(page.locator('.anl-menu-button--primary')).toContainText('새 게임')
  expect(errors).toEqual([])
})

test('새 게임을 시작하면 경고 대사가 표시된다', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept())
  await page.goto('/')
  await page.getByRole('button', { name: /새 게임/ }).click()
  await expect(page.getByText('이 작품의 인물·회사·사건·조사기관은 허구입니다.')).toBeVisible()
  await page.reload()
  await expect(page.locator('.anl-menu-button--primary')).toContainText('이어하기')
})

test('모바일 폭에서 가로 오버플로가 없다', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  if (testInfo.project.use.hasTouch) {
    await expect(page.getByRole('heading', { name: '가로 화면으로 돌려주세요' })).toBeVisible()
  } else {
    await expect(page.getByRole('button', { name: /새 게임/ })).toBeVisible()
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(1)
})

test('자동 진행은 직접 켰을 때만 대사를 넘기며 메뉴를 열면 멈춘다', async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: /새 게임/ }).click()
  const line = page.locator('.anl-dialogue__text')
  const first = '이 작품의 인물·회사·사건·조사기관은 허구입니다.'
  await expect(line).toHaveText(first)
  await page.clock.fastForward(10000)
  await expect(line).toHaveText(first)
  const menu = page.getByRole('button', { name: '메뉴', exact: true })
  await menu.click()
  const auto = page.getByRole('checkbox', { name: /대사 자동 진행/ })
  await expect(auto).not.toBeChecked()
  await page.getByRole('radio', { name: '즉시 표시' }).check()
  await auto.check()
  await page.clock.fastForward(10000)
  await expect(line).toHaveText(first)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.clock.fastForward(10000)
  await expect(line).toContainText('교통사고')
  await menu.click()
  await auto.uncheck()
  await page.keyboard.press('Escape')
  await page.clock.fastForward(10000)
  await expect(line).toContainText('교통사고')
})
