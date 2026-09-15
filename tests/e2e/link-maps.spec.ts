// tests/e2e/link-maps.spec.ts
import { test, expect } from '@playwright/test';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('cross-map linking', () => {
  let ml: MindloomPage;
  test.beforeEach(async ({ page }) => {
    ml = await freshPage(page);
  });

  test('link modal lists other maps and links a node', async ({ page }) => {
    // create a second map
    await page.locator('#newMapBtn').click();
    await page.locator('#newMapNameInput').fill('Target');
    await page.locator('#newMapCreateBtn').click();
    const targetId = (await ml.getActiveMap()).id;

    // switch back to first
    await ml.folderList.locator('.map-item').first().click();
    const sourceRootId = await ml.getRootId();

    await ml.clickNode(sourceRootId);
    await page.locator('#tbLink').click();
    await expect(page.locator('#linkModal')).toBeVisible();
    await page.locator('.link-map-option', { hasText: 'Target' }).click();

    const node = (await ml.getActiveMap()).nodes[sourceRootId];
    expect(node.linkedMapId).toBe(targetId);
  });

  test('clicking a linked node navigates to the target map', async ({ page }) => {
    await page.locator('#newMapBtn').click();
    await page.locator('#newMapNameInput').fill('Target');
    await page.locator('#newMapCreateBtn').click();

    await ml.folderList.locator('.map-item').first().click();
    const sourceRootId = await ml.getRootId();
    await ml.clickNode(sourceRootId);
    await page.locator('#tbLink').click();
    await page.locator('.link-map-option', { hasText: 'Target' }).click();

    // plain click navigates — that's the designed behavior
    await ml.clickNode(sourceRootId);
    await expect(ml.mapTitle).toHaveText('Target');
  });

  test('unlink removes the reference', async ({ page }) => {
    await page.locator('#newMapBtn').click();
    await page.locator('#newMapNameInput').fill('Target');
    await page.locator('#newMapCreateBtn').click();
    await ml.folderList.locator('.map-item').first().click();

    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await page.locator('#tbLink').click();
    await page.locator('.link-map-option', { hasText: 'Target' }).click();

    // Node is STILL selected after the modal closes — no need to re-click.
    await page.locator('#tbLink').click();
    await page.locator('#unlinkBtn').click();

    const node = (await ml.getActiveMap()).nodes[rootId];
    expect(node.linkedMapId).toBeFalsy();
  });
});
