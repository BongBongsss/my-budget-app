import { describe, expect, it } from 'vitest';
import { getYearlyAssetHistory } from './assetYearlyHistory';

describe('annual asset history', () => {
  it('keeps the last recorded month of each year without inventing missing years', () => {
    const record = (yearMonth: string, netAssets: number) => ({ yearMonth, netAssets, totalAssets: netAssets, totalLiabilities: 0 });
    expect(getYearlyAssetHistory([record('2026-03', 20), record('2024-12', 10), record('2026-11', 30), record('2026-04', 25)]))
      .toEqual([record('2024-12', 10), record('2026-11', 30)]);
  });
});
