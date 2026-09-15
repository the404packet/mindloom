// tests/e2e/colors.spec.ts
import { test, expect } from '@playwright/test';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('color picker', () => {
  let ml: MindloomPage;
  test.beforeEach(async ({ page }) => {
    ml = await freshPage(page);
  });

  test('opens popover and shows 19 swatches', async ({ page }) => {
    await ml.clickNode(await ml.getRootId());
    await page.locator('#tbColor').click();
    await expect(page.locator('#colorPopover')).toBeVisible();
    await expect(page.locator('#colorGrid .color-swatch')).toHaveCount(19); // 18 + default
  });

  test('picking a preset applies hex to selected node', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await page.locator('#tbColor').click();
    await page.locator('.color-swatch[title="#22c55e"]').click();

    const node = (await ml.getActiveMap()).nodes[rootId];
    expect(node.color).toBe('#22c55e');
  });

  test('custom color input applies to selection', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await page.locator('#tbColor').click();

    const input = page.locator('#colorCustomInput');
    await input.fill('#ff00aa');
    await input.dispatchEvent('input');

    const node = (await ml.getActiveMap()).nodes[rootId];
    expect(node.color).toBe('#ff00aa');
  });

  test('default swatch resets to default', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await page.locator('#tbColor').click();
    await page.locator('.color-swatch[title="#22c55e"]').click();
    await ml.clickNode(rootId);
    await page.locator('#tbColor').click();
    await page.locator('.color-swatch-default').click();

    const node = (await ml.getActiveMap()).nodes[rootId];
    expect(node.color).toBe('default');
  });

  test('legacy named color still renders as correct hex', async ({ page }) => {
    const rootId = await ml.getRootId();

    // Write the legacy color into state AND persist it, then reload.
    await page.evaluate((id) => {
      const app = (window as any).__ml;
      const map = app.getActiveMap();
      map.nodes[id].color = 'red';
      localStorage.setItem('mindloom_state_v1', JSON.stringify(app.getState()));
    }, rootId);

    await page.reload();
    await ml.root().waitFor();

    const hex = await ml.node(rootId).evaluate((el) => el.style.getPropertyValue('--node-color'));
    expect(hex.trim()).toBe('#ef4444');
  });
});
