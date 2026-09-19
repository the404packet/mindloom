export const DEFAULT_STYLE = {
  font: 'Outfit',
  baseFontSize: 11,
  lineHeight: 1.5,
  textColor: '#18181b',
  headingWeight: '700',
  headingsBold: true,
  bodyItalic: false,
  codeFontSize: 10,
  codeBorder: true,
  includeIndex: true,
  indexLevels: [1, 2],
  includeMetadata: true,
  pageBreakPerH1: false,
  emptyLeaves: 'exclude',
  emptyLeavesIncluded: [],
  description: '',
};

export function headingScale(depth) {
  const scales = [1.9, 1.5, 1.25, 1.1, 1.0, 1.0];
  return scales[Math.min(depth, scales.length - 1)];
}

export function hexToRgb(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return { r: 0, g: 0, b: 0 };
  return {
    r: parseInt(m[1], 16) / 255,
    g: parseInt(m[2], 16) / 255,
    b: parseInt(m[3], 16) / 255,
  };
}
