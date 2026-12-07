import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';

const database = vi.hoisted(() => ({ client: null as unknown as import('@prisma/client').PrismaClient }));
vi.mock('../db', () => ({ get default() { return database.client; } }));
import { addAsset, deleteAsset, updateAsset } from './assetService';
import { restoreTransactionFromAuditLog } from './auditLogService';

const testUrl = process.env.BUDGET_TEST_DATABASE_URL;
describe.skipIf(!testUrl)('asset history with isolated local PostgreSQL', () => {
  let admin: PrismaClient;
  const schema = `budget_asset_test_${randomUUID().replace(/-/g, '')}`;
  beforeAll(async () => {
    const url = new URL(testUrl!);
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('Integration tests require a local database');
    admin = new PrismaClient({ datasources: { db: { url: url.toString() } } });
    await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
    url.searchParams.set('schema', schema);
    database.client = new PrismaClient({ datasources: { db: { url: url.toString() } } });
    const baseline = fs.readFileSync(path.resolve('prisma/baseline/20260813_initial_schema.sql'), 'utf8');
    for (const statement of baseline.split(';').filter(sql => sql.trim())) await database.client.$executeRawUnsafe(statement);
    await database.client.assetType.createMany({ data: [{ id: 'bank', name: 'Bank' }, { id: 'loan', name: 'Loan', isLiability: true }] });
  }, 30000);
  afterAll(async () => {
    if (database.client) await database.client.$disconnect();
    if (admin) {
      if (!/^budget_asset_test_[a-f0-9]{32}$/.test(schema)) throw new Error('Unsafe cleanup schema');
      await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.$disconnect();
    }
  });

  it('updates monthly totals after asset edits and restores without changing earlier months', async () => {
    await database.client.assetHistory.create({ data: { yearMonth: '2001-01', totalAssets: 10, totalLiabilities: 2, netAssets: 8 } });
    const bank = await addAsset({ name: 'Test bank', type: 'bank', balance: 1000, member: '효' });
    const loan = await addAsset({ name: 'Test loan', type: 'loan', balance: 300, member: '공동' });
    await updateAsset(bank.id, { balance: 1500 });
    const histories = await database.client.assetHistory.findMany({ orderBy: { yearMonth: 'asc' } });
    expect(histories).toHaveLength(2);
    expect(histories[0]).toMatchObject({ yearMonth: '2001-01', totalAssets: 10, totalLiabilities: 2, netAssets: 8 });
    expect(histories[1]).toMatchObject({ totalAssets: 1500, totalLiabilities: 300, netAssets: 1200 });
    await deleteAsset(loan.id);
    const deletion = await database.client.auditLog.findFirstOrThrow({ where: { entityId: loan.id, action: 'delete' } });
    expect((await database.client.assetHistory.findMany({ orderBy: { yearMonth: 'asc' } }))[1]).toMatchObject({ totalLiabilities: 0, netAssets: 1500 });
    await restoreTransactionFromAuditLog(deletion.id, { role: 'admin' });
    expect((await database.client.assetHistory.findMany({ orderBy: { yearMonth: 'asc' } }))[1]).toMatchObject({ totalLiabilities: 300, netAssets: 1200 });
  });

  it('rolls back an asset edit and audit record if writing history fails', async () => {
    const asset = await database.client.asset.findFirstOrThrow({ where: { name: 'Test bank' } });
    const auditCount = await database.client.auditLog.count();
    await database.client.$executeRawUnsafe(`CREATE FUNCTION reject_asset_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test history failure'; END; $$`);
    await database.client.$executeRawUnsafe(`CREATE TRIGGER reject_asset_history BEFORE UPDATE ON "AssetHistory" FOR EACH ROW EXECUTE FUNCTION reject_asset_history()`);
    try {
      await expect(updateAsset(asset.id, { balance: 9999 })).rejects.toThrow();
      expect(await database.client.asset.findUnique({ where: { id: asset.id } })).toMatchObject({ balance: asset.balance });
      expect(await database.client.auditLog.count()).toBe(auditCount);
    } finally {
      await database.client.$executeRawUnsafe(`DROP TRIGGER reject_asset_history ON "AssetHistory"`);
      await database.client.$executeRawUnsafe(`DROP FUNCTION reject_asset_history()`);
    }
  });
});
