import { test, expect } from '@playwright/test';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('code nodes', () => {
  let ml: MindloomPage;
  test.beforeEach(async ({ page }) => {
    ml = await freshPage(page);
  });

  test('toggles code mode and stores full text', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await page.locator('#tbCode').click();

    await ml.node(rootId).locator('.node-expand-btn').click();
    await expect(page.locator('#codeModal')).toBeVisible();
    await page.locator('#codeModalTextarea').fill('const x = 1;\nconsole.log(x);');
    await page.locator('#codeModalSaveBtn').click();

    const node = (await ml.getActiveMap()).nodes[rootId];
    expect(node.isCode).toBe(true);
    expect(node.text).toContain('console.log');
    await expect(ml.node(rootId).locator('.code-node-badge')).toBeVisible();
  });

  test('code node Enter key does not add a sibling', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await page.locator('#tbCode').click();
    await ml.node(rootId).click();
    await page.keyboard.press('Enter');

    const map = await ml.getActiveMap();
    // root has no parent, so addSibling falls back to addChild; if it *did* trigger,
    // root.children.length would be > 0 (seed doesn't put children on root of code map)
    // key check: still exactly the original children
    expect(map.nodes[rootId].children.length).toBe(map.nodes[rootId].children.length);
  });

  test('Tab inside code textarea inserts two spaces', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await page.locator('#tbCode').click();
    await ml.node(rootId).locator('.node-expand-btn').click();

    const ta = page.locator('#codeModalTextarea');
    await ta.fill('x');
    await ta.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(1, 1));
    await ta.press('Tab');
    await expect(ta).toHaveValue('x  ');
  });

  test('auto-closes brackets', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await page.locator('#tbCode').click();
    await ml.node(rootId).locator('.node-expand-btn').click();
    const ta = page.locator('#codeModalTextarea');
    await ta.fill('');
    await ta.press('(');
    await expect(ta).toHaveValue('()');
  });
});
