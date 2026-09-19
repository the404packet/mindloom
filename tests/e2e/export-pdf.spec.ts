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

  test('preview updates when a setting changes', async ({ page }) => {
    await page.locator('#exportBtn').click();
    await page.locator('[data-export="pdf"]').click();
    await expect(page.locator('#exportPreview')).not.toBeEmpty();

    await expect(page.locator('#exportPreview .index-page')).toBeVisible();
    await page.locator('#optIncludeIndex').uncheck();
    await expect(page.locator('#exportPreview .index-page')).toHaveCount(0);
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

    const map = await ml.getActiveMap();
    expect(map.description).toBe('A test description');
  });
});
