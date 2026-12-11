export const WINDOW_ROW_THRESHOLD = 40;
export const DEFAULT_ROW_HEIGHT_PX = 32;
export const DEFAULT_WINDOW_OVERSCAN = 8;

export interface WindowRangeInput {
  readonly total: number;
  readonly rowHeight: number;
  /** Optional per-row measured heights; unmeasured entries fall back to `rowHeight`. */
  readonly itemHeights?: readonly (number | undefined)[];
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
  itemHeights,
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

  const heightAt = (index: number): number => {
    const measured = itemHeights?.[index];
    return typeof measured === "number" && measured > 0
      ? measured
      : safeRowHeight;
  };

  const visibleTop = viewportTop - listTop;
  const visibleBottom = viewportBottom - listTop;

  let from: number;
  let to: number;

  if (!itemHeights || itemHeights.length === 0) {
    const rawFrom = Math.floor(visibleTop / safeRowHeight) - overscan;
    const rawTo = Math.ceil(visibleBottom / safeRowHeight) + overscan;
    from = Math.max(0, Math.min(total, rawFrom));
    to = Math.max(from, Math.min(total, rawTo));
  } else {
    let cursor = 0;
    let firstVisible = total;
    let lastVisibleExclusive = total;
    let foundEnd = false;
    for (let i = 0; i < total; i++) {
      const h = heightAt(i);
      const next = cursor + h;
      if (firstVisible === total && next > visibleTop) {
        firstVisible = i;
      }
      if (!foundEnd && cursor >= visibleBottom) {
        lastVisibleExclusive = i;
        foundEnd = true;
      }
      cursor = next;
    }
    const totalHeight = cursor;
    if (visibleBottom <= 0) {
      from = 0;
      to = Math.max(
        0,
        Math.min(total, Math.ceil(visibleBottom / safeRowHeight) + overscan),
      );
    } else if (visibleTop >= totalHeight) {
      const rowsPastEnd = Math.floor((visibleTop - totalHeight) / safeRowHeight);
      from = Math.max(0, Math.min(total, total - Math.max(0, overscan - rowsPastEnd)));
      to = total;
    } else {
      from = Math.max(0, Math.min(total, firstVisible - overscan));
      to = Math.max(from, Math.min(total, lastVisibleExclusive + overscan));
    }
  }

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

  let topSpacerPx = 0;
  let bottomSpacerPx = 0;
  if (!itemHeights || itemHeights.length === 0) {
    const hiddenBefore = Math.max(0, from - beforePinned.length);
    const hiddenAfter = Math.max(0, total - to - afterPinned.length);
    topSpacerPx = Math.round(hiddenBefore * safeRowHeight);
    bottomSpacerPx = Math.round(hiddenAfter * safeRowHeight);
  } else {
    const beforeSet = new Set(beforePinned);
    const afterSet = new Set(afterPinned);
    for (let i = 0; i < from; i++) {
      if (!beforeSet.has(i)) topSpacerPx += heightAt(i);
    }
    for (let i = to; i < total; i++) {
      if (!afterSet.has(i)) bottomSpacerPx += heightAt(i);
    }
    topSpacerPx = Math.round(topSpacerPx);
    bottomSpacerPx = Math.round(bottomSpacerPx);
  }

  return {
    windowed: true,
    from,
    to,
    beforePinned,
    afterPinned,
    topSpacerPx,
    bottomSpacerPx,
  };
}
