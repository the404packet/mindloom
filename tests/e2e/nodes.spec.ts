// tests/e2e/nodes.spec.ts
import { test, expect } from '@playwright/test';
import { freshPage, MindloomPage } from './helpers/MindloomPage';

test.describe('node CRUD', () => {
  let ml: MindloomPage;

  test.beforeEach(async ({ page }) => {
    ml = await freshPage(page);
  });

  test('adds a subtopic via toolbar', async () => {
    const before = (await ml.getActiveMap()).nodes;
    const beforeCount = Object.keys(before).length;

    await ml.clickNode(await ml.getRootId());
    await ml.addSubtopicViaToolbar();

    const input = ml.page.locator('.node-edit-input');
    await expect(input).toBeVisible();
    await input.fill('Alpha');
    await input.press('Enter');

    const after = (await ml.getActiveMap()).nodes;
    expect(Object.keys(after).length).toBe(beforeCount + 1);
    await ml.expectNodeText(await ml.getRootId(), 'My First Mind Map');
    await expect(ml.nodeByText('Alpha')).toBeVisible();
  });

  test('adds a sibling via Tab/Enter flow', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await page.keyboard.press('Tab');
    await page.locator('.node-edit-input').fill('Child A');
    await page.keyboard.press('Enter');

    // now sibling
    await page.keyboard.press('Enter');
    await page.locator('.node-edit-input').fill('Child B');
    await page.keyboard.press('Enter');

    const map = await ml.getActiveMap();
    const root = map.nodes[rootId];

    const childAId = await ml.findNodeIdByText('Child A');
    const childBId = await ml.findNodeIdByText('Child B');
    expect(childAId).toBeTruthy();
    expect(childBId).toBeTruthy();
    expect(childAId).not.toBe(childBId);

    // both are children of root, and both are siblings of each other
    expect(root.children).toContain(childAId);
    expect(root.children).toContain(childBId);
    expect(map.nodes[childAId!].parentId).toBe(rootId);
    expect(map.nodes[childBId!].parentId).toBe(rootId);

    await expect(ml.nodeByText('Child A')).toBeVisible();
    await expect(ml.nodeByText('Child B')).toBeVisible();
  });

  test('edits a node inline via double-click', async () => {
    const rootId = await ml.getRootId();
    await ml.editNodeInline(rootId, 'Renamed Root');
    await ml.expectNodeText(rootId, 'Renamed Root');
  });

  test('Escape cancels inline edit', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.dblclickNode(rootId);
    const input = page.locator('.node-edit-input');
    await input.fill('DISCARDED');
    await input.press('Escape');
    await ml.expectNodeText(rootId, 'My First Mind Map');
    await expect(ml.nodeByText('DISCARDED')).toHaveCount(0);
  });

  test('collapses and expands a subtree', async () => {
    const rootId = await ml.getRootId();
    const before = await ml.getNodeIdsFromDom();

    await ml.node(rootId).locator('.node-toggle').click();
    const afterCollapse = await ml.getNodeIdsFromDom();
    expect(afterCollapse.length).toBe(1);
    expect(afterCollapse[0]).toBe(rootId);

    await ml.node(rootId).locator('.node-toggle').click();
    const afterExpand = await ml.getNodeIdsFromDom();
    expect(afterExpand.sort()).toEqual(before.sort());
  });

  test('cannot delete the root node', async () => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await ml.deleteSelected();
    const map = await ml.getActiveMap();
    expect(map.nodes[rootId]).toBeDefined();
  });

  test('deletes a leaf branch', async () => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await ml.addSubtopicViaToolbar();
    await ml.page.locator('.node-edit-input').fill('Temp');
    await ml.page.keyboard.press('Enter');

    const childId = (await ml.findNodeIdByText('Temp'))!;
    expect(childId).toBeTruthy();

    await ml.clickNode(childId);
    await ml.deleteSelected();

    const map2 = await ml.getActiveMap();
    expect(map2.nodes[childId]).toBeUndefined();
  });

  test('delete-with-children opens modal and "branch" removes whole subtree', async () => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await ml.addSubtopicViaToolbar();
    await ml.page.locator('.node-edit-input').fill('Parent');
    await ml.page.keyboard.press('Enter');
    await ml.addSubtopicViaToolbar();
    await ml.page.locator('.node-edit-input').fill('Grand');
    await ml.page.keyboard.press('Enter');

    const parentId = (await ml.findNodeIdByText('Parent'))!;
    const grandId = (await ml.findNodeIdByText('Grand'))!;
    expect(parentId).toBeTruthy();
    expect(grandId).toBeTruthy();

    await ml.clickNode(parentId);
    await ml.deleteSelected();

    await expect(ml.page.locator('#deleteModal')).toBeVisible();
    await ml.page.locator('#deleteBranchBtn').click();

    const map2 = await ml.getActiveMap();
    expect(map2.nodes[parentId]).toBeUndefined();
    expect(map2.nodes[grandId]).toBeUndefined();
  });

  test('"delete node only" reattaches children to parent', async () => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    await ml.addSubtopicViaToolbar();
    await ml.page.locator('.node-edit-input').fill('Parent');
    await ml.page.keyboard.press('Enter');
    await ml.addSubtopicViaToolbar();
    await ml.page.locator('.node-edit-input').fill('Grand');
    await ml.page.keyboard.press('Enter');

    const parentId = (await ml.findNodeIdByText('Parent'))!;
    const grandId = (await ml.findNodeIdByText('Grand'))!;
    expect(parentId).toBeTruthy();
    expect(grandId).toBeTruthy();

    await ml.clickNode(parentId);
    await ml.deleteSelected();
    await ml.page.locator('#deleteSingleNodeBtn').click();

    const map2 = await ml.getActiveMap();
    expect(map2.nodes[parentId]).toBeUndefined();
    expect(map2.nodes[grandId]).toBeDefined();
    expect(map2.nodes[grandId].parentId).toBe(rootId);
    expect(map2.nodes[rootId].children).toContain(grandId);
  });

  test('node resize changes width/height in state', async ({ page }) => {
    const rootId = await ml.getRootId();
    await ml.clickNode(rootId);
    const handle = ml.node(rootId).locator('.node-resize-handle');
    const box = await handle.boundingBox();
    await page.mouse.move(box!.x + 5, box!.y + 5);
    await page.mouse.down();
    await page.mouse.move(box!.x + 80, box!.y + 40, { steps: 8 });
    await page.mouse.up();

    const node = (await ml.getActiveMap()).nodes[rootId];
    expect(node.width).toBeGreaterThan(90);
    expect(node.height).toBeGreaterThan(40);
  });
});
