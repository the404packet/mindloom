import { test, expect } from '@playwright/test';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('layouts', () => {
  let ml: MindloomPage;
  test.beforeEach(async ({ page }) => {
    ml = await freshPage(page);
  });

  for (const layout of ['star', 'down', 'right'] as const) {
    test(`switch to "${layout}" keeps all nodes visible`, async ({ page }) => {
      const before = await ml.getNodeIdsFromDom();
      await page.locator('#layoutSelect').selectOption(layout);
      const after = await ml.getNodeIdsFromDom();
      expect(after.sort()).toEqual(before.sort());

      const map = await ml.getActiveMap();
      expect(map.layout).toBe(layout);
    });
  }

  test('"down" layout places children below parents', async ({ page }) => {
    await page.locator('#layoutSelect').selectOption('down');
    const map = await ml.getActiveMap();
    const positions = (await page.evaluate(
      (rootId) => (window as any).__ml.computeLayout((window as any).__ml.getActiveMap()),
      map.rootId
    )) as Record<string, { x: number; y: number }>;

    const root = positions[map.rootId];
    for (const childId of map.nodes[map.rootId].children) {
      expect(positions[childId].y).toBeGreaterThan(root.y);
    }
  });
});
