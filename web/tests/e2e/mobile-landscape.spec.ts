import { expect, test, type Page } from '@playwright/test'

test.use({ hasTouch: true })

async function drainDialogue(page: Page, limit = 60): Promise<void> {
  for (let i = 0; i < limit; i++) {
    const next = page.locator('.anl-dialogue__next')
    if ((await next.count()) === 0) return
    try {
      await next.click({ timeout: 1500 })
    } catch {
      return
    }
  }
}

async function jumpTo(page: Page, sceneId: string): Promise<void> {
  await page.getByRole('button', { name: '메뉴' }).click()
  await page.getByRole('button', { name: '개발 패널' }).click()
  const dialog = page.getByRole('dialog', { name: '개발 패널' })
  await dialog.getByLabel('씬 ID').fill(sceneId)
  await dialog.getByRole('button', { name: '픽스처 불러오기' }).click()
  await dialog.getByRole('button', { name: '닫기' }).click()
}

async function noOverflow(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow, `${label} horizontal overflow`).toBeLessThanOrEqual(1)
}

test('가로 모바일에서 HUD와 본문이 겹치지 않고 진행된다', async ({ page }) => {
  test.setTimeout(180_000)
  page.on('dialog', (dialog) => dialog.accept())
  await page.goto('/')

  // 세로 안내 → 가로 전환 시 해제
  await page.setViewportSize({ width: 412, height: 915 })
  await expect(page.locator('.anl-portrait-notice')).toBeVisible()
  await expect(page.getByRole('heading', { name: '가로 화면으로 돌려주세요' })).toBeVisible()
  await expect(page.locator('.anl-shell')).toHaveAttribute('inert', '')
  const start = page.locator('.anl-menu-button--primary')
  await start.focus()
  await expect(start).not.toBeFocused()
  await page.setViewportSize({ width: 915, height: 412 })
  await expect(page.locator('.anl-portrait-notice')).toHaveCount(0)

  await expect(page.getByRole('button', { name: /새 게임/ })).toBeVisible()
  await noOverflow(page, 'title')
  await page.getByRole('button', { name: /새 게임/ }).click()
  await drainDialogue(page)
  await noOverflow(page, 's010')

  // HUD가 본문 위에 보이고 가려지지 않는다
  const hud = page.locator('.anl-hud')
  await expect(hud).toBeVisible()
  const hudBox = await hud.boundingBox()
  expect(hudBox?.width ?? 0).toBeGreaterThan(0)

  await jumpTo(page, 's110')
  await noOverflow(page, 's110')
  await expect(page.locator('.anl-puzzle')).toBeVisible()
  const header = await page.locator('.anl-puzzle__header h1').boundingBox()
  expect(header?.y ?? 0, 'puzzle header starts below HUD').toBeGreaterThanOrEqual((hudBox?.height ?? 0) - 4)

  await jumpTo(page, 's150')
  await drainDialogue(page)
  await noOverflow(page, 's150')
  await expect(page.locator('.anl-puzzle')).toBeVisible()

  await jumpTo(page, 's640')
  await drainDialogue(page)
  await noOverflow(page, 's640')
})

test('회전 중 입력을 막고 돌아오면 대사·메뉴·초점을 유지한다', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 320 })
  await page.goto('/')
  await page.addStyleTag({ content: ':root { --anl-safe-left: 59px; --anl-safe-right: 59px; --anl-safe-bottom: 21px; }' })
  const start = page.getByRole('button', { name: /새 게임/ })
  const menu = page.getByRole('button', { name: '메뉴', exact: true })
  const line = page.locator('.anl-dialogue__text')
  const warning = '이 작품의 인물·회사·사건·조사기관은 허구입니다.'
  const notice = page.locator('.anl-portrait-notice')
  const safeArea = async (selector: string): Promise<void> => {
    const rect = await page.locator(selector).boundingBox()
    expect(rect?.x).toBeGreaterThanOrEqual(59)
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(844 - 59)
    expect(rect!.y + rect!.height).toBeLessThanOrEqual(320 - 21)
  }
  await expect(start).toBeVisible()
  await safeArea('.anl-menu-button--primary')
  await start.tap()
  await expect(line).toHaveText(warning)
  await safeArea('.anl-hud')
  await safeArea('.anl-dialogue__box')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(notice).toBeVisible()
  await page.touchscreen.tap(315, 782)
  await page.keyboard.press('Space')
  await page.setViewportSize({ width: 844, height: 320 })
  await expect(notice).toHaveCount(0)
  await expect(line).toHaveText(warning)
  await menu.tap()
  await safeArea('.anl-modal__dialog')
  const mute = page.getByRole('checkbox', { name: '전체 음소거' })
  await mute.focus()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(notice).toBeVisible()
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 844, height: 320 })
  await expect(mute).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.locator('.anl-dialogue__next').tap()
  await expect(line).toContainText('교통사고')
})

test('뒤차 단독 체험은 세로 터치 화면에서도 회전 없이 시작한다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?play=rear-camera')
  await expect(page.getByRole('heading', { name: '뒤차가 정말 있었나?' })).toBeVisible()
  await expect(page.locator('.anl-portrait-notice')).toHaveCount(0)
  await page.getByRole('button', { name: '충돌 직전 · 레이더' }).tap()
  const spots = page.getByRole('button', { name: /조사 지점/ })
  await expect(spots).toHaveCount(2)
  for (const spot of await spots.all()) await spot.tap()
  await page.getByRole('button', { name: '대조 기록 만들기' }).tap()
  await page.setViewportSize({ width: 844, height: 320 })
  await page.addStyleTag({ content: ':root { --anl-safe-left: 59px; --anl-safe-right: 59px; --anl-safe-bottom: 21px; }' })
  await page.getByRole('button', { name: /블록 맞춰/ }).tap()
  const tiles = page.locator('.radar-block')
  await expect(tiles).toHaveCount(25)
  const hint = page.getByRole('button', { name: '힌트', exact: true })
  const checkColumns = async (): Promise<void> => {
    const board = (await page.locator('.radar-grid').boundingBox())!
    const controls = (await page.locator('.radar-readout').boundingBox())!
    expect(board.x + board.width).toBeLessThanOrEqual(controls.x)
  }
  await checkColumns()
  await page.setViewportSize({ width: 852, height: 393 })
  await checkColumns()
  await page.setViewportSize({ width: 844, height: 320 })
  await checkColumns()
  for (const item of [tiles.first(), tiles.last(), hint]) {
    await expect(item).toBeInViewport({ ratio: 0.99 })
    const bounds = (await item.boundingBox())!
    expect(bounds.x).toBeGreaterThanOrEqual(59)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(844 - 59)
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(320 - 21)
    expect(bounds.height).toBeGreaterThanOrEqual(44)
  }
  await hint.tap()
  const pair = page.locator('.radar-block[data-hint="true"]')
  await expect(pair).toHaveCount(2)
  for (const tile of await pair.all()) await tile.tap()
  await expect(page.getByText('복원 1 / 3', { exact: true })).toBeVisible()
})
