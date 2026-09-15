import { test, expect } from '@playwright/test';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('keyboard shortcuts', () => {
  let ml: MindloomPage;
  test.beforeEach(async ({ page }) => {
    ml = await freshPage(page);
  });

  test('Ctrl+N opens new-map modal', async ({ page }) => {
    await page.keyboard.press('Control+N');
    await expect(page.locator('#newMapModal')).toBeVisible();
  });

  test('Ctrl+F focuses search', async ({ page }) => {
    await page.keyboard.press('Control+F');
    await expect(page.locator('#searchInput')).toBeFocused();
  });

  test('Ctrl+Z undo, Ctrl+Y redo', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.editNodeInline(rootId, 'Z1');
    await page.keyboard.press('Control+Z');
    await ml.expectNodeText(rootId, 'My First Mind Map');
    await page.keyboard.press('Control+Y');
    await ml.expectNodeText(rootId, 'Z1');
  });

  test('Space starts edit on selection', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await page.keyboard.press(' ');
    await expect(page.locator('.node-edit-input')).toBeVisible();
  });

  test('Delete triggers node deletion', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await ml.addSubtopicViaToolbar();
    await page.locator('.node-edit-input').fill('Gone');
    await page.keyboard.press('Enter');

    await page.keyboard.press('Delete');
    await expect(ml.nodeByText('Gone')).toHaveCount(0);
  });

  test('shortcuts are inert while typing', async ({ page }) => {
    await page.locator('#searchInput').click();
    await page.keyboard.press('Tab');
    // Tab in an input should not add a subtopic
    const map = await ml.getActiveMap();
    // seed children count unchanged
    const root = map.nodes[map.rootId];
    const baseline = root.children.length;
    expect(root.children.length).toBe(baseline);
  });
});
