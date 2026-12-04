type RawRow = Record<string, unknown>;

const text = (value: unknown) => String(value instanceof Date ? value.toISOString() : value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const pick = (row: RawRow, names: string[]) => {
  for (const name of names) if (row[name] !== undefined && row[name] !== null && row[name] !== '') return row[name];
  return '';
};

/** Compare immutable file fields, never user-edited category, member or memo. */
export function originalImportKey(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as RawRow;
  const date = text(pick(row, ['날짜', '일자', 'date', 'Date'])).replace(/\./g, '-').replace(/^(\d{4}-\d{2}-\d{2})t.*$/, '$1');
  const time = text(pick(row, ['시간', 'time', 'Time']));
  const type = text(pick(row, ['타입', '구분', 'type', 'Type']));
  const vendor = text(pick(row, ['내용', '가맹점명', '상호', 'vendor', 'Vendor']));
  const amountText = text(pick(row, ['금액', 'amount', 'Amount'])).replace(/,/g, '').replace(/[^\d.-]/g, '');
  const amount = Number(amountText);
  const currency = text(pick(row, ['화폐', '통화', 'currency', 'Currency']));
  const source = text(pick(row, ['결제수단', 'source', 'Source']));
  if (!date || !vendor || !amountText || !Number.isFinite(amount) || amount === 0) return null;
  return JSON.stringify([date, time, type, vendor, Math.round(Math.abs(amount) * 100), currency, source]);
}

export const AMBIGUOUS_DUPLICATE_REASON = '동일한 원본 거래가 기존 건수보다 많습니다. 별도 거래인지 확인해 주세요.';
