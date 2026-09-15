import { test, expect } from '@playwright/test';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('notes drawer', () => {
  let ml: MindloomPage;
  test.beforeEach(async ({ page }) => {
    ml = await freshPage(page);
  });

  test('opens, saves notes, and shows indicator dot', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await page.locator('#tbNotes').click();

    await expect(page.locator('#notesDrawer')).toHaveClass(/open/);
    await page.locator('#notesTextarea').fill('# Heading\n\nsome **bold** text');
    await page.locator('#notesTitleInput').fill('Root with notes');
    await page.locator('#notesCloseBtn').click();

    const node = (await ml.getActiveMap()).nodes[rootId];
    expect(node.notes).toContain('Heading');
    expect(node.text).toBe('Root with notes');

    await expect(ml.node(rootId).locator('.node-notes-indicator')).toBeVisible();
  });

  test('preview tab renders markdown safely', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await page.locator('#tbNotes').click();
    await page.locator('#notesTextarea').fill('**bold**');
    await page.locator('#notesPreviewTab').click();
    await expect(page.locator('#notesPreview strong')).toHaveText('bold');
  });

  test('XSS in notes does not execute', async ({ page }) => {
    let alerted = false;
    page.on('dialog', (d) => {
      alerted = true;
      d.dismiss();
    });

    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await page.locator('#tbNotes').click();
    await page.locator('#notesTextarea').fill('<img src=x onerror="alert(1)">');
    await page.locator('#notesPreviewTab').click();
    await page.waitForTimeout(400);
    expect(alerted).toBe(false);
  });
});
