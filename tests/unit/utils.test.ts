import { describe, it, expect, beforeAll } from 'vitest';
import { loadApp } from './helpers/loadApp';

let ml: any;
beforeAll(async () => {
  ml = await loadApp();
});

describe('utils', () => {
  it('clamp', () => {
    expect(ml.clamp(5, 0, 10)).toBe(5);
    expect(ml.clamp(-1, 0, 10)).toBe(0);
    expect(ml.clamp(11, 0, 10)).toBe(10);
  });

  it('escapeHtml', () => {
    expect(ml.escapeHtml('<a>&"')).toBe('&lt;a&gt;&amp;"');
    expect(ml.escapeHtml(null)).toBe('');
  });

  it('uid uniqueness', () => {
    const set = new Set();
    for (let i = 0; i < 1000; i++) set.add(ml.uid());
    expect(set.size).toBe(1000);
  });
});

// tests/unit/utils.test.ts
describe('resolveNodeColor', () => {
  it('returns null for default/empty', () => {
    expect(ml.resolveNodeColor({ color: 'default' })).toBeNull();
    expect(ml.resolveNodeColor({ color: null })).toBeNull();
    expect(ml.resolveNodeColor({})).toBeNull();
  });

  it('maps legacy names to hex', () => {
    expect(ml.resolveNodeColor({ color: 'red' })).toBe('#ef4444');
    expect(ml.resolveNodeColor({ color: 'orange' })).toBe('#f97316');
  });

  it('passes through hex unchanged', () => {
    expect(ml.resolveNodeColor({ color: '#a855f7' })).toBe('#a855f7');
  });
});
