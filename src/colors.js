export const COLOR_PRESETS = [
  '#f43f5e',
  '#ef4444',
  '#f97316',
  '#f59e0b',
  '#eab308',
  '#84cc16',
  '#22c55e',
  '#10b981',
  '#14b8a6',
  '#06b6d4',
  '#0ea5e9',
  '#3b82f6',
  '#6366f1',
  '#8b5cf6',
  '#a855f7',
  '#d946ef',
  '#ec4899',
  '#64748b',
];

export const COLOR_NAME_TO_HEX = {
  red: '#ef4444',
  orange: '#f97316',
  green: '#22c55e',
  slate: '#64748b',
};

export function resolveNodeColor(node) {
  if (!node || !node.color || node.color === 'default') {
    return null;
  }
  return COLOR_NAME_TO_HEX[node.color] || node.color;
}
