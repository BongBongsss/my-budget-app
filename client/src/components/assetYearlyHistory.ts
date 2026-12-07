export interface AssetHistoryRecord {
  yearMonth: string;
  totalAssets: number;
  totalLiabilities: number;
  netAssets: number;
}

export function getYearlyAssetHistory(history: AssetHistoryRecord[]): AssetHistoryRecord[] {
  const byYear = new Map<string, AssetHistoryRecord>();
  for (const entry of history) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(entry.yearMonth)) continue;
    const year = entry.yearMonth.slice(0, 4);
    if (!byYear.has(year) || entry.yearMonth > byYear.get(year)!.yearMonth) byYear.set(year, entry);
  }
  return [...byYear.values()].sort((a, b) => a.yearMonth.localeCompare(b.yearMonth));
}
