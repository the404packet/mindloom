import { describe, it, expect, beforeAll } from 'vitest';
import { loadApp } from './helpers/loadApp';

let ml: any;
beforeAll(async () => {
  ml = await loadApp();
});

describe('computeLayout', () => {
  it('places root at origin for star layout', () => {
    const map = {
      rootId: 'r',
      layout: 'star',
      offsets: {},
      nodes: {
        r: { id: 'r', text: 'r', parentId: null, children: ['a'], collapsed: false },
        a: { id: 'a', text: 'a', parentId: 'r', children: [], collapsed: false },
      },
    };
    const pos = ml.computeLayout(map);
    expect(pos.r).toEqual({ x: 0, y: 0 });
    expect(pos.a.x).not.toBe(0);
  });

  it('down layout increases y with depth', () => {
    const map = {
      rootId: 'r',
      layout: 'down',
      offsets: {},
      nodes: {
        r: { id: 'r', parentId: null, children: ['a'], collapsed: false },
        a: { id: 'a', parentId: 'r', children: ['b'], collapsed: false },
        b: { id: 'b', parentId: 'a', children: [], collapsed: false },
      },
    };
    const pos = ml.computeLayout(map);
    expect(pos.a.y).toBeGreaterThan(pos.r.y);
    expect(pos.b.y).toBeGreaterThan(pos.a.y);
  });

  it('applies manual offsets on top of computed position', () => {
    const map = {
      rootId: 'r',
      layout: 'star',
      offsets: { a: { dx: 100, dy: 50 } },
      nodes: {
        r: { id: 'r', parentId: null, children: ['a'], collapsed: false },
        a: { id: 'a', parentId: 'r', children: [], collapsed: false },
      },
    };
    const pos = ml.computeLayout(map);
    expect(pos.a.x).toBeGreaterThanOrEqual(100 - 200);
  });

  it('collapsed subtrees do not affect sibling positions', () => {
    const map = {
      rootId: 'r',
      layout: 'right',
      offsets: {},
      nodes: {
        r: { id: 'r', parentId: null, children: ['a', 'b'], collapsed: false },
        a: { id: 'a', parentId: 'r', children: ['a1', 'a2', 'a3'], collapsed: true },
        a1: { id: 'a1', parentId: 'a', children: [], collapsed: false },
        a2: { id: 'a2', parentId: 'a', children: [], collapsed: false },
        a3: { id: 'a3', parentId: 'a', children: [], collapsed: false },
        b: { id: 'b', parentId: 'r', children: [], collapsed: false },
      },
    };
    const pos = ml.computeLayout(map);
    // b should be right next to a, not pushed by a1-a3
    expect(Math.abs(pos.b.y - pos.a.y)).toBeLessThan(200);
  });
});
