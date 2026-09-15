import { test, expect } from '@playwright/test';

test.describe('tour', () => {
  test.beforeEach(async ({ page }) => {
    // Clear the seen flag before each test
    await page.goto('/?test=1');
    await page.evaluate(() => localStorage.removeItem('mindloom_tour_seen'));
    await page.reload();
    await page.locator('.mm-node.level-0').first().waitFor();
  });

  test('opens via the help button', async ({ page }) => {
    await page.locator('#tourBtn').click();
    await expect(page.locator('.driver-popover')).toBeVisible();
    await expect(page.locator('.driver-popover-title')).toContainText('Welcome');
  });

  test('advances to the next step', async ({ page }) => {
    await page.locator('#tourBtn').click();
    await page.locator('.driver-popover-next-btn').click();
    await expect(page.locator('.driver-popover-title')).toContainText('maps live here');
  });

  test('skip via the × closes the tour', async ({ page }) => {
    await page.locator('#tourBtn').click();
    await page.locator('.driver-popover-close-btn').click();
    await expect(page.locator('.driver-popover')).toHaveCount(0);
  });

  test('prompt is suppressed in test mode on first visit', async ({ page }) => {
    // In test mode, shouldAutoStartTour() returns false — the prompt must NOT appear
    await expect(page.locator('.tour-prompt-overlay')).toHaveCount(0);
    await page.waitForTimeout(1000); // past the 500ms auto-start delay
    await expect(page.locator('.tour-prompt-overlay')).toHaveCount(0);
  });
});
