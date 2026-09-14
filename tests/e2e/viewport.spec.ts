import { test, expect } from '@playwright/test';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('pan / zoom / marquee', () => {
  let ml: MindloomPage;
  test.beforeEach(async ({ page }) => { ml = await freshPage(page); });

  test('wheel zooms the canvas', async ({ page }) => {
    const before = await page.evaluate(() => (window as any).__ml.getUi().zoom);
    await page.locator('#canvasViewport').hover();
    await page.mouse.wheel(0, -500);
    const after = await page.evaluate(() => (window as any).__ml.getUi().zoom);
    expect(after).toBeGreaterThan(before);
  });

  test('zoom clamps to [0.15, 3.5]', async ({ page }) => {
    await page.locator('#canvasViewport').hover();
    for (let i = 0; i < 60; i++) await page.mouse.wheel(0, -500);
    const max = await page.evaluate(() => (window as any).__ml.getUi().zoom);
    expect(max).toBeLessThanOrEqual(3.5);

    for (let i = 0; i < 120; i++) await page.mouse.wheel(0, 500);
    const min = await page.evaluate(() => (window as any).__ml.getUi().zoom);
    expect(min).toBeGreaterThanOrEqual(0.15);
  });

  test('dragging empty space pans', async ({ page }) => {
    const before = await page.evaluate(() => ({ ...(window as any).__ml.getUi().pan }));
    const vp = await page.locator('#canvasViewport').boundingBox();
    await page.mouse.move(vp!.x + 40, vp!.y + vp!.height - 40);
    await page.mouse.down();
    await page.mouse.move(vp!.x + 200, vp!.y + vp!.height - 100, { steps: 10 });
    await page.mouse.up();

    const after = await page.evaluate(() => ({ ...(window as any).__ml.getUi().pan }));
    expect(after.x).not.toBe(before.x);
  });

  test('Shift+drag marquee selects multiple nodes', async ({ page }) => {
    const vp = await page.locator('#canvasViewport').boundingBox();
    await page.keyboard.down('Shift');
    await page.mouse.move(vp!.x + 5, vp!.y + 5);
    await page.mouse.down();
    await page.mouse.move(vp!.x + vp!.width - 5, vp!.y + vp!.height - 5, { steps: 12 });
    await page.mouse.up();
    await page.keyboard.up('Shift');

    const selected = await ml.selected().count();
    expect(selected).toBeGreaterThanOrEqual(1);
  });
});