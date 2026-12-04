import { describe, it, expect, vi, beforeEach } from 'vitest';

// 1. Mocking Prisma (DB 호출을 가짜로 대체하여 실제 DB를 건드리지 않게 합니다)
vi.mock('../db', () => ({
  default: {
    $transaction: vi.fn((callback) => callback({
      transaction: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        createMany: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      auditLog: {
        create: vi.fn(),
        createMany: vi.fn(),
      },
      importRow: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        createMany: vi.fn(),
      },
      importBatch: {
        create: vi.fn(),
      },
      reviewRequest: {
        findMany: vi.fn(),
        updateMany: vi.fn(),
      },
    })),
    transaction: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      createMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
      createMany: vi.fn(),
    },
    importRow: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      createMany: vi.fn(),
    },
    importBatch: {
      create: vi.fn(),
    },
    reviewRequest: {
      findMany: vi.fn(),
    },
    categoryRule: {
      findMany: vi.fn(),
    },
  },
}));

import prisma from '../db';
import { cleanupTransactions, getAllTransactions, deleteTransaction, bulkAddTransactions, bulkUpdateTransactions, verifyTransactions, stageImportRows } from './transactionService';
import { AMBIGUOUS_DUPLICATE_REASON } from './importDuplicateMatching';

describe('TransactionService (Soft Delete Test)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (prisma.categoryRule.findMany as any).mockResolvedValue([]);
    (prisma.importRow.findMany as any).mockResolvedValue([]);
    (prisma.reviewRequest.findMany as any).mockResolvedValue([]);
  });

  it('getAllTransactions는 isDeleted가 false인 데이터만 가져와야 한다', async () => {
    // 가짜 응답 설정
    (prisma.transaction.findMany as any).mockResolvedValue([
      { id: '1', vendor: 'Test Store', isDeleted: false }
    ]);

    await getAllTransactions();

    // 검증: Prisma 호출 시 where 절에 isDeleted: false가 포함되었는가?
    expect(prisma.transaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isDeleted: false, isVerified: true }
      })
    );
  });

  it('deleteTransaction은 데이터를 실제로 지우지 않고 isDeleted를 true로 바꿔야 한다 (Soft Delete)', async () => {
    const targetId = 'test-id';
    const tx = {
      transaction: {
        findUnique: vi.fn().mockResolvedValue({ id: targetId, isDeleted: false }),
        update: vi.fn().mockResolvedValue({ id: targetId, isDeleted: true }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: 'audit-delete-1' }),
      },
    };

    (prisma.$transaction as any).mockImplementationOnce((callback: any) => callback(tx));

    await deleteTransaction(targetId);

    // 검증: delete 대신 update가 호출되었으며, isDeleted를 true로 설정했는가?
    expect(tx.transaction.update).toHaveBeenCalledWith({
      where: { id: targetId },
      data: { isDeleted: true }
    });
    expect(tx.auditLog.create).toHaveBeenCalled();
  });
  it('bulkAddTransactions does not mark repeated rows in the same import batch as duplicates', async () => {
    (prisma.transaction.findMany as any).mockResolvedValue([]);
    const tx = {
      transaction: {
        createMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      auditLog: {
        createMany: vi.fn(),
      },
    };
    (prisma.$transaction as any).mockImplementationOnce((callback: any) => callback(tx));

    const result = await bulkAddTransactions([
      {
        date: '2026-01-13',
        time: '02:28',
        type: 'expense',
        vendor: '카카오페이',
        amount: 10000,
        source: '저축예금',
      },
      {
        date: '2026-01-13',
        time: '02:28',
        type: 'expense',
        vendor: '카카오페이',
        amount: 10000,
        source: '저축예금',
      },
    ] as any);

    expect(result).toHaveLength(2);
    expect(result.every((transaction) => transaction.isDuplicate === false)).toBe(true);
  });

  it('bulkAddTransactions marks rows as duplicates only when they match verified existing transactions including type', async () => {
    (prisma.transaction.findMany as any).mockResolvedValue([
      {
        date: '2026-01-13',
        time: '02:28',
        type: 'expense',
        vendor: '카카오페이',
        amount: 10000,
        source: '저축예금',
      },
    ]);
    const tx = {
      transaction: {
        createMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      auditLog: {
        createMany: vi.fn(),
      },
    };
    (prisma.$transaction as any).mockImplementationOnce((callback: any) => callback(tx));

    const result = await bulkAddTransactions([
      {
        date: '2026-01-13',
        time: '02:28',
        type: 'expense',
        vendor: '카카오페이',
        amount: 10000,
        source: '저축예금',
      },
      {
        date: '2026-01-13',
        time: '02:28',
        type: 'income',
        vendor: '카카오페이',
        amount: 10000,
        source: '저축예금',
      },
    ] as any);

    expect(result[0].isDuplicate).toBe(true);
    expect(result[1].isDuplicate).toBe(false);
  });

  it('bulkUpdateTransactions updates staged import rows by ID', async () => {
    const targetId = 'import-row-id';
    const importBefore = {
      id: targetId,
      status: 'new',
      date: '2026-06-29',
      type: 'expense',
      category: '기타',
      vendor: 'Test Store',
      amount: 1000,
      source: 'file_import',
      member: '미지정',
    };
    const importAfter = { ...importBefore, member: '굥' };
    const tx = {
      transaction: {
        findMany: vi.fn().mockResolvedValue([]),
        updateMany: vi.fn(),
      },
      importRow: {
        findMany: vi.fn().mockResolvedValue([importBefore]),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      auditLog: {
        createMany: vi.fn(),
      },
    };

    (prisma.$transaction as any).mockImplementationOnce((callback: any) => callback(tx));

    const result = await bulkUpdateTransactions([targetId], { member: '굥' } as any);

    expect(importAfter.member).toBe('굥');
    expect(tx.importRow.updateMany).toHaveBeenCalledWith({
      where: { id: { in: [targetId] } },
      data: { member: '굥' },
    });
    expect(tx.auditLog.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.arrayContaining([expect.objectContaining({
        entityType: 'importRow',
        entityId: targetId,
        action: 'update',
      })]),
    }));
    expect(result.count).toBe(1);
  });

  it('claims each import row once before creating a confirmed transaction and audit record', async () => {
    const importRow = {
      id: 'import-row-1',
      status: 'committing',
      date: '2026-08-05',
      time: '10:00',
      type: 'expense',
      category: 'Food',
      subcategory: null,
      vendor: 'Coffee shop',
      amount: 5000,
      currency: 'KRW',
      source: 'card',
      memo: null,
      member: '효',
    };
    const tx = {
      importRow: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findMany: vi.fn().mockResolvedValue([importRow]),
        update: vi.fn().mockResolvedValue({ ...importRow, status: 'committed' }),
      },
      transaction: { createMany: vi.fn().mockResolvedValue({ count: 1 }), updateMany: vi.fn() },
      reviewRequest: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      auditLog: { createMany: vi.fn() },
    };
    (prisma.$transaction as any).mockImplementationOnce((callback: any) => callback(tx));

    const result = await verifyTransactions(['import-row-1', 'import-row-1'], { role: 'admin' });

    expect(tx.importRow.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['import-row-1'] }, status: { in: ['new', 'duplicate'] } },
      data: { status: 'committing' },
    });
    expect(tx.transaction.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: [expect.objectContaining({ vendor: 'Coffee shop', isVerified: true })],
    }));
    expect(tx.auditLog.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.arrayContaining([
        expect.objectContaining({ entityType: 'transaction', action: 'create', actorRole: 'admin' }),
        expect.objectContaining({ entityType: 'importRow', action: 'approve', actorRole: 'admin' }),
      ]),
    }));
    expect(result.count).toBe(1);
    const createdId = (tx.transaction.createMany as any).mock.calls[0][0].data[0].id;
    expect(tx.reviewRequest.updateMany).toHaveBeenCalledWith({
      where: { targetType: 'importRow', targetId: importRow.id },
      data: { targetType: 'transaction', targetId: createdId },
    });
  });

  it('reclassifies staged rows atomically with a restorable audit batch', async () => {
    const importRow = {
      id: 'import-row-2', status: 'new', date: '2026-08-05', time: '10:00', type: 'expense',
      category: 'Food', subcategory: null, vendor: 'Coffee shop', amount: 5000, source: 'card',
    };
    const tx = {
      transaction: {
        findMany: vi.fn().mockResolvedValue([{ ...importRow, isVerified: true, isDeleted: false }]),
      },
      importRow: {
        findMany: vi.fn().mockResolvedValue([importRow]),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      auditLog: { createMany: vi.fn() },
    };
    (prisma.$transaction as any).mockImplementationOnce((callback: any) => callback(tx));

    const result = await cleanupTransactions({ role: 'admin' });

    expect(tx.importRow.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['import-row-2'] } },
      data: { status: 'duplicate', invalidReason: null },
    });
    expect(tx.auditLog.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: [expect.objectContaining({ entityType: 'importRow', action: 'update', batchId: expect.any(String) })],
    }));
    expect(result.updatedCount).toBe(1);
  });

  it('matches original imported rows after edits and stages only the additional distinct rows as new', async () => {
    const raw = (index: number) => ({ 날짜: '2026-11-01', 시간: '12:00', 타입: '지출', 내용: `상점 ${index}`, 금액: '1000', 화폐: 'KRW', 결제수단: '카드' });
    const imported = Array.from({ length: 170 }, (_, i) => ({
      rowNumber: i + 2, rawData: raw(i), invalidReasons: [],
      transaction: { date: '2026-11-01', time: '12:00', type: 'expense', vendor: `상점 ${i}`, amount: 1000, source: '카드', category: '' },
    })) as any;
    (prisma.transaction.findMany as any).mockResolvedValue(Array.from({ length: 150 }, (_, i) => ({
      id: `verified-${i}`, date: '2026-11-01', time: '12:00', type: 'expense', vendor: `수정된 상점 ${i}`, amount: 1000, source: '수정된 수단',
    })));
    (prisma.importRow.findMany as any).mockResolvedValue(Array.from({ length: 150 }, (_, i) => ({ transactionId: `verified-${i}`, rawData: raw(i) })));
    const tx = { importRow: { groupBy: vi.fn().mockResolvedValue([]), updateMany: vi.fn(), createMany: vi.fn() }, importBatch: { create: vi.fn() }, auditLog: { createMany: vi.fn() }, transaction: { updateMany: vi.fn(), update: vi.fn() } };
    (prisma.$transaction as any).mockImplementationOnce((callback: any) => callback(tx));

    const result = await stageImportRows(imported, 'sample.csv');
    expect(result).toMatchObject({ total: 170, duplicateCount: 150, newCount: 20, invalidCount: 0 });
    expect(tx.transaction.updateMany).not.toHaveBeenCalled();
    expect(tx.transaction.update).not.toHaveBeenCalled();
  });

  it('keeps excess identical rows in duplicate review with a warning, without consuming a match for invalid rows', async () => {
    const raw = { 날짜: '2026-11-01', 시간: '12:00', 타입: '지출', 내용: '상점', 금액: '1000', 화폐: 'KRW', 결제수단: '카드' };
    const transaction = { date: '2026-11-01', time: '12:00', type: 'expense', vendor: '상점', amount: 1000, source: '카드', category: '' };
    (prisma.transaction.findMany as any).mockResolvedValue([{ ...transaction, id: 'one' }, { ...transaction, id: 'two' }]);
    (prisma.importRow.findMany as any).mockResolvedValue([{ transactionId: 'one', rawData: raw }, { transactionId: 'two', rawData: raw }]);
    const tx = { importRow: { groupBy: vi.fn().mockResolvedValue([]), updateMany: vi.fn(), createMany: vi.fn() }, importBatch: { create: vi.fn() }, auditLog: { createMany: vi.fn() } };
    (prisma.$transaction as any).mockImplementationOnce((callback: any) => callback(tx));
    const rows = [0, 1, 2, 3].map((i) => ({ rowNumber: i + 2, rawData: raw, transaction, invalidReasons: i === 0 ? ['invalid'] : [] })) as any;

    const result = await stageImportRows(rows);
    const inserted = (tx.importRow.createMany as any).mock.calls[0][0].data;
    expect(result).toMatchObject({ duplicateCount: 3, newCount: 0, invalidCount: 1 });
    expect(inserted.map((row: any) => row.invalidReason)).toEqual(['invalid', null, null, AMBIGUOUS_DUPLICATE_REASON]);
  });

  it('uses current fields only for approved transactions without a usable original and excludes deleted transactions', async () => {
    const transaction = { date: '2026-11-01', time: '12:00', type: 'expense', vendor: '상점', amount: 1000, source: '카드', category: '' };
    const raw = { 날짜: '2026-11-01', 시간: '12:00', 타입: '지출', 내용: '상점', 금액: '1000', 화폐: 'KRW', 결제수단: '카드' };
    (prisma.transaction.findMany as any).mockResolvedValue([{ ...transaction, id: 'legacy' }]);
    (prisma.importRow.findMany as any).mockResolvedValue([]);
    const tx = { importRow: { groupBy: vi.fn().mockResolvedValue([]), updateMany: vi.fn(), createMany: vi.fn() }, importBatch: { create: vi.fn() }, auditLog: { createMany: vi.fn() } };
    (prisma.$transaction as any).mockImplementationOnce((callback: any) => callback(tx));
    const result = await stageImportRows([{ rowNumber: 2, rawData: raw, transaction, invalidReasons: [] }] as any);
    expect(result).toMatchObject({ duplicateCount: 1, newCount: 0 });
    expect(prisma.transaction.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { isVerified: true, isDeleted: false } }));
  });

  it('reclassifies using immutable original data even after the approved transaction was edited', async () => {
    const raw = { 날짜: '2026-11-01', 시간: '12:00', 타입: '지출', 내용: '원본 상점', 금액: '1000', 화폐: 'KRW', 결제수단: '카드' };
    const staged = { id: 'pending', status: 'new', date: '2026-11-01', time: '12:00', type: 'expense', vendor: '원본 상점', amount: 1000, source: '카드', rawData: raw, invalidReason: null };
    const findMany = vi.fn().mockResolvedValueOnce([staged]).mockResolvedValueOnce([{ transactionId: 'confirmed', rawData: raw }]);
    const tx = { transaction: { findMany: vi.fn().mockResolvedValue([{ ...staged, id: 'confirmed', vendor: '수정된 상점' }]) }, importRow: { findMany, updateMany: vi.fn() }, auditLog: { createMany: vi.fn() } };
    (prisma.$transaction as any).mockImplementationOnce((callback: any) => callback(tx));
    const result = await cleanupTransactions();
    expect(result.updatedCount).toBe(1);
    expect(tx.importRow.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['pending'] } }, data: { status: 'duplicate', invalidReason: null } });
  });
});
