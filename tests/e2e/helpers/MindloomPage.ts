// tests/e2e/helpers/MindloomPage.ts
import { Page, Locator, expect } from '@playwright/test';

type Modifier = 'Alt' | 'Control' | 'Meta' | 'Shift';

export class MindloomPage {
  readonly page: Page;
  readonly nodesLayer: Locator;
  readonly connectionsLayer: Locator;
  readonly folderList: Locator;
  readonly toolbar: Locator;
  readonly mapTitle: Locator;

  constructor(page: Page) {
    this.page = page;
    this.nodesLayer = page.locator('#nodesLayer');
    this.connectionsLayer = page.locator('#connectionsLayer');
    this.folderList = page.locator('#folderList');
    this.toolbar = page.locator('#toolbar');
    this.mapTitle = page.locator('#mapTitle');
  }

  // ---- lifecycle ----
  async goto() {
    await this.page.goto('/?test=1');
    await this.page.waitForSelector('.mm-node.level-0');
  }

  /** Wipe localStorage, reload, expect fresh seed map. */
  async reset() {
    await this.page.goto('/?test=1');
    await this.page.evaluate(() => localStorage.clear());
    await this.page.reload();
    await this.page.waitForSelector('.mm-node.level-0');
  }

  // ---- locators ----
  node(id: string): Locator {
    return this.page.locator(`.mm-node[data-id="${id}"]`);
  }
  nodeByText(text: string): Locator {
    return this.page.locator('.mm-node', { hasText: text });
  }
  root(): Locator {
    return this.page.locator('.mm-node.level-0').first();
  }
  selected(): Locator {
    return this.page.locator('.mm-node.selected');
  }
  collapseToggles(): Locator {
    return this.page.locator('.node-toggle');
  }

  // ---- interaction ----
  async clickNode(id: string, options?: { modifiers?: Modifier[] }) {
    await this.node(id).click(options);
  }

  async dblclickNode(id: string) {
    await this.node(id).dblclick({ delay: 60 });
  }

  async editNodeInline(id: string, text: string) {
    // Select first (app is guaranteed to be in display mode here)
    await this.clickNode(id);

    // F2 is bound to startEdit() in setupKeyboard()
    await this.page.keyboard.press('F2');

    const input = this.page.locator(`.mm-node[data-id="${id}"] .node-edit-input`);
    await input.waitFor({ state: 'visible' });
    await input.fill(text);
    await input.press('Enter');
  }

  async addSubtopicViaToolbar() {
    await this.page.locator('#tbAddSub').click();
  }
  async addSiblingViaToolbar() {
    await this.page.locator('#tbAddSibling').click();
  }
  async deleteSelected() {
    await this.page.locator('#tbDelete').click();
  }
  async undo() {
    await this.page.locator('#undoBtn').click();
  }
  async redo() {
    await this.page.locator('#redoBtn').click();
  }

  // ---- state introspection ----
  async getState() {
    return this.page.evaluate(() => (window as any).__ml.getState());
  }
  async getActiveMap() {
    return this.page.evaluate(() => (window as any).__ml.getActiveMap());
  }
  async getHistory() {
    return this.page.evaluate(() => (window as any).__ml.getHistory());
  }
  async getVisibleNodeIdsFromState(): Promise<string[]> {
    return this.page.evaluate(() =>
      (window as any).__ml.visibleNodeIds((window as any).__ml.getActiveMap())
    );
  }
  async getNodeIdsFromDom(): Promise<string[]> {
    return this.page.$$eval('.mm-node', (els) => els.map((e) => (e as HTMLElement).dataset.id!));
  }
  async getRootId(): Promise<string> {
    return this.page.evaluate(() => (window as any).__ml.getActiveMap().rootId);
  }

  /** Look up a node id by its text. Returns null if not found. */
  async findNodeIdByText(text: string): Promise<string | null> {
    return this.page.evaluate((t) => {
      const m = (window as any).__ml.getActiveMap();
      const n = Object.values<any>(m.nodes).find((n: any) => n.text === t);
      return n ? n.id : null;
    }, text);
  }

  // ---- assertions ----
  async expectNodeCount(n: number) {
    await expect(this.nodesLayer.locator('.mm-node')).toHaveCount(n);
  }
  async expectNodeText(id: string, text: string) {
    await expect(this.node(id)).toContainText(text);
  }
  async expectSelected(ids: string[]) {
    await expect(this.selected()).toHaveCount(ids.length);
  }
}

/** Fresh page with clean localStorage + seed map, per test. */
export async function freshPage(page: Page): Promise<MindloomPage> {
  const ml = new MindloomPage(page);
  await ml.reset();
  return ml;
}
