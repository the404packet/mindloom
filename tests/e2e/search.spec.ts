import { test, expect } from '@playwright/test';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('search', () => {
  let ml: MindloomPage;
  test.beforeEach(async ({ page }) => {
    ml = await freshPage(page);
  });

  test('highlights matches and shows count', async ({ page }) => {
    // seed has "Getting Started" and "Ideas"
    await page.locator('#searchInput').fill('Idea');
    await expect(page.locator('#searchCount')).toHaveText('1/1');
    await expect(ml.page.locator('.mm-node.match-pulse')).toHaveCount(1);
  });

  test('Enter cycles through matches', async ({ page }) => {
    await page.locator('#searchInput').fill('a'); // broad
    const total = await page.locator('.mm-node.match-pulse').count();
    if (total > 1) {
      await page.locator('#searchInput').press('Enter');
      await expect(page.locator('#searchCount')).toContainText('2/');
    }
  });

  test('Escape clears search', async ({ page }) => {
    await page.locator('#searchInput').fill('Getting');
    await page.locator('#searchInput').press('Escape');
    await expect(page.locator('#searchCount')).toHaveText('');
    await expect(ml.page.locator('.mm-node.match-pulse')).toHaveCount(0);
  });
});
