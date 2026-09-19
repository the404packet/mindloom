import { test, expect, Page } from '@playwright/test';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('PDF export', () => {
  let ml: MindloomPage;
  let exportPage: Page;

  test.beforeEach(async ({ page, context }) => {
    ml = await freshPage(page);

    await page.locator('#exportBtn').click();
    [exportPage] = await Promise.all([
      context.waitForEvent('page'),
      page.locator('[data-export="pdf"]').click(),
    ]);
    await exportPage.waitForLoadState('domcontentloaded');
    await expect(exportPage.locator('#exportPreview')).not.toBeEmpty();
  });

  test('opens export.html in a new tab', async () => {
    expect(exportPage.url()).toMatch(/export/);
  });

  test('export page renders the settings + preview', async () => {
    await expect(exportPage.locator('.export-page-settings')).toBeVisible();
    await expect(exportPage.locator('#exportPreview')).not.toBeEmpty();
  });

  test('preview updates only after clicking Refresh', async () => {
    await expect(exportPage.locator('#exportPreview .index-page')).toBeVisible();

    await exportPage.locator('#optIncludeIndex').uncheck();
    await expect(exportPage.locator('#exportPreview .index-page')).toBeVisible();
    await expect(exportPage.locator('#previewStale')).toBeVisible();

    await exportPage.locator('#previewRefreshBtn').click();
    await expect(exportPage.locator('#exportPreview .index-page')).toHaveCount(0);
    await expect(exportPage.locator('#previewStale')).toBeHidden();
  });

  test('back button returns to the canvas', async () => {
    await exportPage.locator('#exportPageBack').click();
    await expect(exportPage).not.toHaveURL(/export/);
    await expect(exportPage.locator('#canvasViewport')).toBeVisible();
  });

  test('description persists back to the canvas page', async ({ page }) => {
    await exportPage.locator('#optDescription').fill('A test description');
    await exportPage.locator('#exportPageBack').click();
    await expect(exportPage).not.toHaveURL(/export/);
    await exportPage.locator('.mm-node.level-0').first().waitFor();

    const description = await exportPage.evaluate(() => {
      const raw = localStorage.getItem('mindloom_state_v1');
      if (!raw) return null;
      const state = JSON.parse(raw);
      return state.maps.find((m: any) => m.id === state.activeMapId)?.description ?? null;
    });

    expect(description).toBe('A test description');
  });
});
