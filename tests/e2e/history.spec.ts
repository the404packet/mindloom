import { test, expect } from '@playwright/test';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('undo / redo', () => {
  let ml: MindloomPage;
  test.beforeEach(async ({ page }) => {
    ml = await freshPage(page);
  });

  test('undo reverts node add', async () => {
    const rootId = await ml.getRootId();
    const beforeCount = Object.keys((await ml.getActiveMap()).nodes).length;

    await ml.clickNode(rootId);
    await ml.addSubtopicViaToolbar();
    await ml.page.locator('.node-edit-input').fill('Temp');
    await ml.page.keyboard.press('Enter');
    expect(Object.keys((await ml.getActiveMap()).nodes).length).toBe(beforeCount + 1);

    await ml.undo();
    expect(Object.keys((await ml.getActiveMap()).nodes).length).toBe(beforeCount);
  });

  test('redo restores undone action', async () => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await ml.addSubtopicViaToolbar();
    await ml.page.locator('.node-edit-input').fill('Temp');
    await ml.page.keyboard.press('Enter');
    const afterAdd = Object.keys((await ml.getActiveMap()).nodes).length;

    await ml.undo();
    await ml.redo();
    expect(Object.keys((await ml.getActiveMap()).nodes).length).toBe(afterAdd);
  });

  test('undo reverts a text edit', async () => {
    const rootId = await ml.getRootId();
    await ml.editNodeInline(rootId, 'First rename');
    await ml.editNodeInline(rootId, 'Second rename');
    await ml.undo();
    await ml.expectNodeText(rootId, 'First rename');
    await ml.undo();
    await ml.expectNodeText(rootId, 'My First Mind Map');
  });

  test('Ctrl+Z / Ctrl+Y keyboard works', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.editNodeInline(rootId, 'Changed');
    await page.keyboard.press('Control+Z');
    await ml.expectNodeText(rootId, 'My First Mind Map');
    await page.keyboard.press('Control+Y');
    await ml.expectNodeText(rootId, 'Changed');
  });

  test('history stack caps at 30', async () => {
    await ml.page.evaluate(() => {
      const app = (window as any).__ml;
      const map = app.getActiveMap();
      for (let i = 0; i < 40; i++) {
        map.nodes[map.rootId].text = 'v' + i;
        app.pushHistory();
      }
    });

    const h = await ml.getHistory();
    expect(h.stack.length).toBeLessThanOrEqual(30);
  });
});
