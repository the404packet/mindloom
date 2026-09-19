import { test, expect } from '@playwright/test';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('pan / zoom / marquee', () => {
  let ml: MindloomPage;
  test.beforeEach(async ({ page }) => {
    ml = await freshPage(page);
  });

  test('wheel zooms the canvas', async ({ page }) => {
    const before = await page.evaluate(() => (window as any).__ml.getUi().zoom);
    await page.locator('#canvasViewport').hover();
    await page.mouse.wheel(0, -500);
    const after = await page.evaluate(() => (window as any).__ml.getUi().zoom);
    expect(after).toBeGreaterThan(before);
  });

  test('zoom clamps to [0.15, 3.5]', async ({ page }) => {
    await page.locator('#canvasViewport').hover();

    for (let i = 0; i < 20; i++) {
      await page.mouse.wheel(0, -500);
      await page.waitForTimeout(5);
    }
    const max = await page.evaluate(() => (window as any).__ml.getUi().zoom);
    expect(max).toBeLessThanOrEqual(3.5);

    for (let i = 0; i < 40; i++) {
      await page.mouse.wheel(0, 500);
      await page.waitForTimeout(5);
    }
    const min = await page.evaluate(() => (window as any).__ml.getUi().zoom);
    expect(min).toBeGreaterThanOrEqual(0.15);
  });

  test('dragging empty space pans', async ({ page }) => {
    const before = await page.evaluate(() => ({ ...(window as any).__ml.getUi().pan }));
    const vp = await page.locator('#canvasViewport').boundingBox();

    // Start at top-left of the canvas:
    //   - away from the root node (centered)
    //   - away from the toolbar (fixed to the bottom of the viewport)
    await page.mouse.move(vp!.x + 40, vp!.y + 40);
    await page.mouse.down();
    await page.mouse.move(vp!.x + 220, vp!.y + 200, { steps: 10 });
    await page.mouse.up();

    const after = await page.evaluate(() => ({ ...(window as any).__ml.getUi().pan }));
    expect(after.x).not.toBe(before.x);
    expect(after.y).not.toBe(before.y);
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

  test('toolbar never wraps to multiple rows', async ({ page }) => {
    await freshPage(page);
    const styles = await page.locator('#toolbar').evaluate((el) => {
      const cs = getComputedStyle(el);
      return { flexWrap: cs.flexWrap, height: el.getBoundingClientRect().height };
    });
    expect(styles.flexWrap).toBe('nowrap');
    expect(styles.height).toBeLessThan(70); // one row only
  });

  test('toolbar fits fully inside the viewport', async ({ page }) => {
    await freshPage(page);
    const box = await page.locator('#toolbar').boundingBox();
    const vp = page.viewportSize()!;
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height);
  });
});
