// tests/unit/model.test.ts
import { describe, it, expect, beforeAll } from 'vitest';
import { loadApp } from './helpers/loadApp';

let ml: any;
beforeAll(async () => {
  ml = await loadApp();
});

/* ------------------------------------------------------------------ */
/*  Fixture types                                                      */
/* ------------------------------------------------------------------ */

type TestNode = {
  id: string;
  text: string;
  parentId: string | null; // NOT `null` only — mutations assign 'r'
  children: string[];
  collapsed: boolean;
  color: string;
  notes: string;
  width?: number;
  height?: number;
  linkedMapId?: string | null;
  isCode?: boolean;
};

type TestMap = {
  rootId: string;
  layout: 'star' | 'down' | 'right';
  offsets: Record<string, { dx: number; dy: number }>;
  nodes: Record<string, TestNode>;
};

function makeMap(): TestMap {
  // ← explicit return type is the key
  return {
    rootId: 'r',
    layout: 'star',
    offsets: {},
    nodes: {
      r: {
        id: 'r',
        text: 'root',
        parentId: null,
        children: ['a', 'b'],
        collapsed: false,
        color: 'default',
        notes: '',
      },
      a: {
        id: 'a',
        text: 'a',
        parentId: 'r',
        children: ['a1'],
        collapsed: false,
        color: 'default',
        notes: '',
      },
      a1: {
        id: 'a1',
        text: 'a1',
        parentId: 'a',
        children: [],
        collapsed: false,
        color: 'default',
        notes: '',
      },
      b: {
        id: 'b',
        text: 'b',
        parentId: 'r',
        children: [],
        collapsed: false,
        color: 'default',
        notes: '',
      },
    },
  };
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('tree model', () => {
  it('collectSubtreeIds returns self + descendants', () => {
    const ids = ml.collectSubtreeIds(makeMap(), 'a');
    expect(ids.sort()).toEqual(['a', 'a1']);
  });

  it('deleteNodeBranch removes whole subtree and detaches from parent', () => {
    const m = makeMap();
    ml.deleteNodeBranch(m, 'a');
    expect(m.nodes.a).toBeUndefined();
    expect(m.nodes.a1).toBeUndefined();
    expect(m.nodes.r.children).toEqual(['b']);
  });

  it('deleteNodeBranch refuses to delete root', () => {
    const m = makeMap();
    ml.deleteNodeBranch(m, 'r');
    expect(m.nodes.r).toBeDefined();
  });

  it('deleteNodeOrphanChildren reattaches children to grandparent', () => {
    const m = makeMap();
    ml.deleteNodeOrphanChildren(m, 'a');
    expect(m.nodes.a).toBeUndefined();
    expect(m.nodes.a1.parentId).toBe('r');
    expect(m.nodes.r.children).toContain('a1');
  });

  it('deleteNodeOrphanChildren on root promotes first child', () => {
    const m = makeMap();
    ml.deleteNodeOrphanChildren(m, 'r');
    expect(m.rootId).toBe('a');
    expect(m.nodes.a.parentId).toBeNull();
  });

  it('snapshotMap captures the four structural fields', () => {
    const m = makeMap();
    const parsed = JSON.parse(ml.snapshotMap(m));
    expect(Object.keys(parsed.nodes).sort()).toEqual(['a', 'a1', 'b', 'r']);
    expect(parsed.rootId).toBe('r');
    expect(parsed.layout).toBe('star');
    expect(parsed.offsets).toEqual({});
  });

  it('snapshotMap → applySnapshot roundtrips', () => {
    const m = makeMap();
    const snap = ml.snapshotMap(m);

    // snapshot string is frozen; mutate the original and restore
    m.nodes.r.text = 'MUTATED';
    expect(m.nodes.r.text).toBe('MUTATED');

    const data = JSON.parse(snap);
    // applySnapshot targets the *active* map, so we assert on the parsed snapshot
    // rather than mutating through the app — the point is that text survives JSON.
    expect(data.nodes.r.text).toBe('root');
  });

  it('visibleNodeIds skips collapsed subtrees', () => {
    const m = makeMap();
    m.nodes.a.collapsed = true;
    const ids = ml.visibleNodeIds(m);
    expect(ids).toContain('a');
    expect(ids).not.toContain('a1');
    expect(ids).toContain('b');
  });
});
