// tests/e2e/persistence.spec.ts
import { test, expect } from '@playwright/test';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('persistence', () => {
  test('state survives reload', async ({ page }) => {
    const ml = await freshPage(page);
    const rootId = await ml.getRootId();
    await ml.editNodeInline(rootId, 'Persisted');

    // SAVE_DEBOUNCE_MS is 400ms — wait past it
    await page.waitForTimeout(600);

    await page.reload();
    await ml.root().waitFor();
    await ml.expectNodeText(rootId, 'Persisted');
  });

  test('malformed localStorage does not crash the app', async ({ page }) => {
    const ml = new MindloomPage(page);                 // ← fix: construct ml
    await page.goto('/?test=1');
    await page.evaluate(() => localStorage.setItem('mindloom_state_v1', '}{ not json'));
    await page.reload();
    await ml.root().waitFor();                          // app reseeds cleanly
  });
});