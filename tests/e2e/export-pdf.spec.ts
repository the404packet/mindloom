import { test, expect } from '@playwright/test';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('PDF export', () => {
  let ml: MindloomPage;
  test.beforeEach(async ({ page }) => {
    ml = await freshPage(page);
  });

  test('clicking Export → PDF navigates to export.html', async ({ page }) => {
    await page.locator('#exportBtn').click();
    await page.locator('[data-export="pdf"]').click();
    await expect(page).toHaveURL(/export.*map=/);
  });

  test('export page renders the settings + preview', async ({ page }) => {
    await page.locator('#exportBtn').click();
    await page.locator('[data-export="pdf"]').click();
    await expect(page.locator('.export-page-settings')).toBeVisible();
    await expect(page.locator('#exportPreview')).not.toBeEmpty();
  });

  test('preview updates only after clicking Refresh', async ({ page }) => {
    await page.locator('#exportBtn').click();
    await page.locator('[data-export="pdf"]').click();
    await expect(page.locator('#exportPreview')).not.toBeEmpty();

    // Initially, the index page is visible
    await expect(page.locator('#exportPreview .index-page')).toBeVisible();

    // Uncheck "Include index" — the preview should NOT change yet
    await page.locator('#optIncludeIndex').uncheck();
    await expect(page.locator('#exportPreview .index-page')).toBeVisible();
    await expect(page.locator('#previewStale')).toBeVisible();

    // Now click Refresh — the index should disappear
    await page.locator('#previewRefreshBtn').click();
    await expect(page.locator('#exportPreview .index-page')).toHaveCount(0);
    await expect(page.locator('#previewStale')).toBeHidden();
  });

  test('back button returns to the canvas', async ({ page }) => {
    await page.locator('#exportBtn').click();
    await page.locator('[data-export="pdf"]').click();
    await page.locator('#exportPageBack').click();
    await expect(page).not.toHaveURL(/export/);
    await expect(page.locator('#canvasViewport')).toBeVisible();
  });

  test('description persists back to the canvas page', async ({ page }) => {
    await page.locator('#exportBtn').click();
    await page.locator('[data-export="pdf"]').click();
    await page.locator('#optDescription').fill('A test description');
    await page.locator('#exportPageBack').click();
    await expect(page).not.toHaveURL(/export/);
    await page.locator('.mm-node.level-0').first().waitFor();

    // Read straight from localStorage — no dependence on window.__ml
    const description = await page.evaluate(() => {
      const raw = localStorage.getItem('mindloom_state_v1');
      if (!raw) return null;
      const state = JSON.parse(raw);
      const activeId = state.activeMapId;
      return state.maps.find((m: any) => m.id === activeId)?.description ?? null;
    });

    expect(description).toBe('A test description');
  });
});
