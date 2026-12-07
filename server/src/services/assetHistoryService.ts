import { Prisma } from '@prisma/client';

export async function saveAssetHistory(tx: Prisma.TransactionClient) {
  const [assets, liabilityTypes] = await Promise.all([
    tx.asset.findMany({ where: { isDeleted: false } }),
    tx.assetType.findMany({ where: { isDeleted: false, isLiability: true }, select: { id: true } }),
  ]);
  const liabilities = new Set(liabilityTypes.map(type => type.id));
  const totalAssets = assets.reduce((sum, asset) => sum + (liabilities.has(asset.type) ? 0 : asset.balance), 0);
  const totalLiabilities = assets.reduce((sum, asset) => sum + (liabilities.has(asset.type) ? asset.balance : 0), 0);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
  const yearMonth = `${parts.find(part => part.type === 'year')!.value}-${parts.find(part => part.type === 'month')!.value}`;
  const values = { totalAssets, totalLiabilities, netAssets: totalAssets - totalLiabilities };
  return tx.assetHistory.upsert({ where: { yearMonth }, update: values, create: { yearMonth, ...values } });
}
