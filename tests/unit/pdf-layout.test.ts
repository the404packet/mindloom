import { describe, it, expect, beforeAll } from 'vitest';
import { loadApp } from './helpers/loadApp';

let ml: any;
beforeAll(async () => {
  ml = await loadApp();
});

describe('PDF layout', () => {
  it('assigns page numbers to every node', () => {
    const map = {
      rootId: 'r',
      nodes: {
        r: {
          id: 'r',
          text: 'Root',
          parentId: null,
          children: ['a'],
          collapsed: false,
          color: 'default',
          notes: '',
          isCode: false,
        },
        a: {
          id: 'a',
          text: 'A',
          parentId: 'r',
          children: [],
          collapsed: false,
          color: 'default',
          notes: 'Note here',
          isCode: false,
        },
      },
    };
    const plan = ml.computePdfLayout(map, { includeIndex: false, emptyLeaves: 'exclude' });
    expect(plan.nodePages['r']).toBeGreaterThanOrEqual(1);
    expect(plan.nodePages['a']).toBeGreaterThanOrEqual(1);
    expect(plan.totalPages).toBeGreaterThanOrEqual(1);
  });

  it('excludes empty leaves by default', () => {
    const map = {
      rootId: 'r',
      nodes: {
        r: {
          id: 'r',
          text: 'Root',
          parentId: null,
          children: ['a', 'b'],
          collapsed: false,
          color: 'default',
          notes: '',
          isCode: false,
        },
        a: {
          id: 'a',
          text: 'A',
          parentId: 'r',
          children: [],
          collapsed: false,
          color: 'default',
          notes: 'has note',
          isCode: false,
        },
        b: {
          id: 'b',
          text: 'B',
          parentId: 'r',
          children: [],
          collapsed: false,
          color: 'default',
          notes: '',
          isCode: false,
        },
      },
    };
    const plan = ml.computePdfLayout(map, { includeIndex: false, emptyLeaves: 'exclude' });
    expect(plan.outline.some((e: any) => e.id === 'b')).toBe(false);
    expect(plan.outline.some((e: any) => e.id === 'a')).toBe(true);
  });
});
