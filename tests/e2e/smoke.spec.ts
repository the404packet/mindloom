import { test, expect } from '@playwright/test';
import { freshPage } from './helpers/MindloomPage';

test.describe('smoke', () => {
  test('loads without console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    await freshPage(page);
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('seeds a starter map on first visit', async ({ page }) => {
    await page.goto('/?test=1');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const ml = new (await import('./helpers/MindloomPage')).MindloomPage(page);
    await ml.root().waitFor();

    const map = await ml.getActiveMap();
    expect(map.name).toBe('My First Mind Map');
    expect(Object.keys(map.nodes).length).toBeGreaterThanOrEqual(3);
  });

  test('renders connections as SVG paths', async ({ page }) => {
    const ml = await freshPage(page);
    const paths = ml.connectionsLayer.locator('path');
    await expect(paths).not.toHaveCount(0);
  });
});
