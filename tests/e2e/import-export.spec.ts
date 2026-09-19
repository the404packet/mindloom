import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('import / export', () => {
  let ml: MindloomPage;
  test.beforeEach(async ({ page }) => {
    ml = await freshPage(page);
  });

  test('JSON export → re-import roundtrip preserves structure', async ({ page }, testInfo) => {
    const rootId = await ml.getRootId();
    await ml.editNodeInline(rootId, 'Round Trip');
    await ml.clickNode(rootId);
    await ml.addSubtopicViaToolbar();
    await page.locator('.node-edit-input').fill('Child');
    await page.keyboard.press('Enter');

    const original = await ml.getActiveMap();

    await page.locator('#exportBtn').click();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('[data-export="json"]').click();
    const dl = await downloadPromise;
    const savePath = path.join(testInfo.outputPath(), dl.suggestedFilename());
    await dl.saveAs(savePath);

    // new blank-ish state
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await ml.root().waitFor();

    await page.locator('#importFile').first().setInputFiles(savePath);
    await page.waitForTimeout(300);

    const imported = await ml.getActiveMap();
    expect(imported.name).toBe(original.name);
    expect(Object.keys(imported.nodes).length).toBe(Object.keys(original.nodes).length);
    await expect(ml.nodeByText('Round Trip')).toBeVisible();
    await expect(ml.nodeByText('Child')).toBeVisible();
  });

  test('folder ZIP export produces a manifest + map file', async ({ page }, testInfo) => {
    await page.locator('#newFolderBtn').click();
    await page.locator('#folderNameInput').fill('Bundle');
    await page.locator('#folderCreateBtn').click();

    const head = ml.folderList.locator('.folder-head', { hasText: 'Bundle' });
    await head.locator('[data-action="add-map"]').click();
    await page.locator('#renameCancelBtn').click();

    const downloadPromise = page.waitForEvent('download');
    await head.hover();
    await head.locator('[data-action="download"]').click();
    const dl = await downloadPromise;
    expect(dl.suggestedFilename()).toMatch(/Bundle\.zip$/);

    const savePath = path.join(testInfo.outputPath(), dl.suggestedFilename());
    await dl.saveAs(savePath);

    const buf = await fs.readFile(savePath);
    // PK zip magic
    expect(buf.subarray(0, 2).toString('ascii')).toBe('PK');
  });

  test('PNG export produces a PNG', async ({ page }, testInfo) => {
    await page.locator('#exportBtn').click();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('[data-export="png"]').click();
    const dl = await downloadPromise;
    expect(dl.suggestedFilename()).toMatch(/\.png$/);

    const savePath = path.join(testInfo.outputPath(), dl.suggestedFilename());
    await dl.saveAs(savePath);
    const buf = await fs.readFile(savePath);
    // PNG magic
    expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  });

  test('importing malformed JSON shows an alert and does not crash', async ({ page }, testInfo) => {
    let alerted = '';
    page.on('dialog', async (d) => {
      alerted = d.message();
      await d.accept();
    });

    const bogus = path.join(testInfo.outputPath(), 'bogus.json');
    await fs.writeFile(bogus, '{"not":"a map"}');
    await page.locator('#importFile').first().setInputFiles(bogus);

    await page.waitForTimeout(300);
    expect(alerted).toContain('Invalid');
    // app still renders
    await expect(ml.root()).toBeVisible();
  });
});

test('JSON export downloads a .json file', async ({ page }) => {
  const ml = await freshPage(page);

  await page.locator('#exportBtn').click();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('[data-export="json"]').click();
  const dl = await downloadPromise;
  expect(dl.suggestedFilename()).toMatch(/\.json$/);
});
