import { expect, test } from '@playwright/test';

for (const width of [390, 1440]) {
  test(`자산 변화 월별·연도별 전환 (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/api/**', async route => {
      const path = new URL(route.request().url()).pathname;
      let body: unknown = [];
      if (path.endsWith('/auth-status')) body = { role: 'admin' };
      if (path.endsWith('/chart-statistics-settings')) body = { income: [], expense: [] };
      if (path.endsWith('/asset-types')) body = Array.from({ length: 6 }, (_, index) => ({ id: `type-${index}`, name: `유형 ${index}`, isLiability: false }));
      if (path.endsWith('/assets')) body = Array.from({ length: 6 }, (_, index) => ({ id: `asset-${index}`, name: `자산 ${index}`, type: `type-${index}`, balance: 10000000, member: '공동' }));
      if (path.endsWith('/assets/history')) body = [
        { yearMonth: '2024-12', totalAssets: 200000000, totalLiabilities: 50000000, netAssets: 150000000 },
        { yearMonth: '2026-03', totalAssets: 240000000, totalLiabilities: 40000000, netAssets: 200000000 },
        { yearMonth: '2026-11', totalAssets: 280000000, totalLiabilities: 30000000, netAssets: 250000000 },
      ];
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    });
    await page.goto('/');
    await page.getByRole('button', { name: '자산 관리' }).click();
    const panel = page.getByRole('region', { name: '자산 변화' });
    await expect(panel.getByRole('button', { name: '연도별' })).toHaveAttribute('aria-pressed', 'true');
    await expect(panel.getByText('2026-11 기준', { exact: true })).toBeVisible();
    await expect(panel.getByText('2026-03 기준', { exact: true })).toHaveCount(0);
    const heading = await panel.getByRole('heading', { name: '자산 변화' }).boundingBox();
    const tabs = await panel.getByRole('group', { name: '자산 이력 기간' }).boundingBox();
    const graph = await panel.locator('.asset-history-graph').boundingBox();
    const compare = await panel.locator('.asset-history-compare').boundingBox();
    expect(tabs!.x).toBeGreaterThan(heading!.x);
    expect(compare!.y).toBeGreaterThan(graph!.y + graph!.height - 1);
    if (width >= 768) {
      const left = await page.locator('.asset-desktop-charts > .card-form').boundingBox();
      const right = await panel.locator('.asset-history-chart-card').boundingBox();
      expect(Math.abs(left!.height - right!.height)).toBeLessThan(2);
    }
    await panel.getByRole('button', { name: '월별' }).click();
    await expect(panel.getByText('2026-03 기준', { exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: '이력 저장' })).toHaveCount(0);
    await expect(panel.getByText('전체 가족 이력', { exact: false })).toHaveCount(0);
    const composition = page.locator(width < 768 ? '.mobile-asset-chart' : '.asset-desktop-charts');
    const compositionBox = await composition.boundingBox();
    const graphBox = await panel.locator('.asset-history-chart-card').boundingBox();
    const tableBox = await panel.locator('.asset-history-table-wrap').boundingBox();
    expect(compositionBox && graphBox && tableBox).toBeTruthy();
    if (width < 768) expect(graphBox!.y).toBeGreaterThan(compositionBox!.y);
    else {
      expect(graphBox!.x).toBeGreaterThan(compositionBox!.x + compositionBox!.width - 1);
      expect(Math.abs(graphBox!.y - compositionBox!.y)).toBeLessThan(2);
      expect(Math.abs(graphBox!.height - compositionBox!.height)).toBeLessThan(2);
      expect(tableBox!.width).toBeGreaterThan(graphBox!.width * 1.8);
    }
    expect(tableBox!.y).toBeGreaterThan(graphBox!.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.getByRole('button', { name: '디자인 시안', exact: true })).toHaveCount(0);
  });
}

test('자산 수정 저장 후 자산 이력과 그래프가 새 금액을 표시한다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let balance = 1000;
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let body: unknown = [];
    if (path.endsWith('/auth-status')) body = { role: 'admin' };
    if (path.endsWith('/chart-statistics-settings')) body = { income: [], expense: [] };
    if (path.endsWith('/asset-types')) body = [{ id: 'bank', name: '예금', isLiability: false }];
    if (path.endsWith('/assets')) body = [{ id: 'asset-test', name: '테스트 예금', type: 'bank', balance, member: '효' }];
    if (path.endsWith('/assets/asset-test') && route.request().method() === 'PUT') {
      balance = route.request().postDataJSON().balance;
      body = { id: 'asset-test', name: '테스트 예금', type: 'bank', balance, member: '효' };
    }
    if (path.endsWith('/assets/history')) body = [{ yearMonth: '2026-12', totalAssets: balance, totalLiabilities: 0, netAssets: balance }];
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto('/');
  await page.getByRole('button', { name: '자산 관리' }).click();
  const row = page.locator('.desktop-asset-table tbody tr').first();
  await row.locator('button').first().click();
  await row.locator('input[type=number]').fill('2500');
  await row.locator('button').first().click();
  const historyRow = page.locator('.asset-history-table tbody tr').first();
  await expect(historyRow).toContainText('2,500원');
  await expect(page.locator('.asset-history-graph canvas')).toBeVisible();
  expect(balance).toBe(2500);
});
