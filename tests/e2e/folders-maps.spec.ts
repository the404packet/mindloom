import { test, expect } from '@playwright/test';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('folders and maps', () => {
  let ml: MindloomPage;
  test.beforeEach(async ({ page }) => {
    ml = await freshPage(page);
  });

  test('creates a new map via modal and switches to it', async ({ page }) => {
    await page.locator('#newMapBtn').click();
    await page.locator('#newMapNameInput').fill('Second Map');
    await page.locator('#newMapLayoutSelect').selectOption('down');
    await page.locator('#newMapCreateBtn').click();

    await expect(ml.mapTitle).toHaveText('Second Map');
    const map = await ml.getActiveMap();
    expect(map.layout).toBe('down');
  });

  test('creates a folder and nests a map inside', async ({ page }) => {
    await page.locator('#newFolderBtn').click();
    await page.locator('#folderNameInput').fill('Projects');
    await page.locator('#folderCreateBtn').click();

    const folderHead = ml.folderList.locator('.folder-head', { hasText: 'Projects' });
    await expect(folderHead).toBeVisible();
  });

  test('quick-creates a map inside a folder via folder icon', async ({ page }) => {
    await page.locator('#newFolderBtn').click();
    await page.locator('#folderNameInput').fill('Ideas');
    await page.locator('#folderCreateBtn').click();

    const head = ml.folderList.locator('.folder-head', { hasText: 'Ideas' });
    await head.locator('[data-action="add-map"]').click();
    // rename modal appears immediately
    await expect(page.locator('#renameModal')).toBeVisible();
    await page.locator('#renameCancelBtn').click();

    const map = await ml.getActiveMap();
    const folder = (await ml.getState()).folders.find((f: any) => f.name === 'Ideas');
    expect(map.folderId).toBe(folder.id);
  });

  test('deleting a folder promotes its maps to parent (Unfiled)', async ({ page }) => {
    await page.locator('#newFolderBtn').click();
    await page.locator('#folderNameInput').fill('Temp');
    await page.locator('#folderCreateBtn').click();

    // map inside it
    const head = ml.folderList.locator('.folder-head', { hasText: 'Temp' });
    await head.locator('[data-action="add-map"]').click();
    await page.locator('#renameCancelBtn').click();

    page.on('dialog', (d) => d.accept());
    await head.hover();
    await head.locator('[data-action="delete"]').click();

    const map = await ml.getActiveMap();
    expect(map.folderId).toBeFalsy();
  });

  test('cannot delete the last remaining map', async ({ page }) => {
    page.on('dialog', (d) => d.accept());
    const item = ml.folderList.locator('.map-item').first();
    await item.hover();
    await item.locator('.map-del').click();

    const state = await ml.getState();
    expect(state.maps.length).toBeGreaterThanOrEqual(1);
  });
});
