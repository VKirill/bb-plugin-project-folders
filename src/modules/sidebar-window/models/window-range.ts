export const WINDOW_ROW_THRESHOLD = 40;
export const DEFAULT_ROW_HEIGHT_PX = 32;
export const DEFAULT_WINDOW_OVERSCAN = 8;

export interface WindowRangeInput {
  readonly total: number;
  readonly rowHeight: number;
  readonly listTop: number;
  readonly viewportTop: number;
  readonly viewportBottom: number;
  readonly overscan?: number;
  readonly pinnedIndices?: readonly number[];
}

export interface WindowRangeResult {
  readonly windowed: boolean;
  readonly from: number;
  readonly to: number;
  readonly beforePinned: readonly number[];
  readonly afterPinned: readonly number[];
  readonly topSpacerPx: number;
  readonly bottomSpacerPx: number;
}

export function computeWindowRange({
  total,
  rowHeight,
  listTop,
  viewportTop,
  viewportBottom,
  overscan = DEFAULT_WINDOW_OVERSCAN,
  pinnedIndices = [],
}: WindowRangeInput): WindowRangeResult {
  const safeRowHeight = rowHeight > 0 ? rowHeight : DEFAULT_ROW_HEIGHT_PX;
  const viewportHeight = viewportBottom - viewportTop;

  if (total <= WINDOW_ROW_THRESHOLD || viewportHeight <= 0) {
    return {
      windowed: false,
      from: 0,
      to: total,
      beforePinned: [],
      afterPinned: [],
      topSpacerPx: 0,
      bottomSpacerPx: 0,
    };
  }

  const visibleTop = viewportTop - listTop;
  const visibleBottom = viewportBottom - listTop;
  const rawFrom = Math.floor(visibleTop / safeRowHeight) - overscan;
  const rawTo = Math.ceil(visibleBottom / safeRowHeight) + overscan;

  const from = Math.max(0, Math.min(total, rawFrom));
  const to = Math.max(from, Math.min(total, rawTo));

  const seen = new Set<number>();
  const beforePinned: number[] = [];
  const afterPinned: number[] = [];
  for (const idx of pinnedIndices) {
    if (idx < 0 || idx >= total || seen.has(idx)) continue;
    seen.add(idx);
    if (idx < from) beforePinned.push(idx);
    else if (idx >= to) afterPinned.push(idx);
  }
  beforePinned.sort((a, b) => a - b);
  afterPinned.sort((a, b) => a - b);

  const hiddenBefore = Math.max(0, from - beforePinned.length);
  const hiddenAfter = Math.max(0, total - to - afterPinned.length);

  return {
    windowed: true,
    from,
    to,
    beforePinned,
    afterPinned,
    topSpacerPx: Math.round(hiddenBefore * safeRowHeight),
    bottomSpacerPx: Math.round(hiddenAfter * safeRowHeight),
  };
}
