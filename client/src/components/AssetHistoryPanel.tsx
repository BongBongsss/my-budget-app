import { useState } from 'react';
import { Line } from 'react-chartjs-2';
import { AssetHistoryRecord, getYearlyAssetHistory } from './assetYearlyHistory';
import './AssetHistoryPanel.css';

type Props = { history: AssetHistoryRecord[] };

export default function AssetHistoryPanel({ history }: Props) {
  const [period, setPeriod] = useState<'year' | 'month'>('year');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const years = getYearlyAssetHistory(history);
  const records = period === 'year' ? years : [...history].sort((a, b) => a.yearMonth.localeCompare(b.yearMonth));
  const first = years.find(item => item.yearMonth.slice(0, 4) === from) || years[0];
  const last = years.find(item => item.yearMonth.slice(0, 4) === to) || years[years.length - 1];
  const signed = (amount: number) => `${amount > 0 ? '+' : ''}${amount.toLocaleString()}원`;
  const graph = {
    labels: records.map(item => period === 'year' ? item.yearMonth.slice(0, 4) + '년' : item.yearMonth),
    datasets: [
      { label: '총 자산', data: records.map(item => item.totalAssets), borderColor: '#10b981', tension: 0.1 },
      { label: '총 부채', data: records.map(item => item.totalLiabilities), borderColor: '#ef4444', tension: 0.1 },
      { label: '순자산', data: records.map(item => item.netAssets), borderColor: '#3b82f6', tension: 0.1 },
    ],
  };

  return <section className="asset-history-panel" aria-label="자산 변화">
    <div className="asset-history-chart-card card-form shadow-md">
    <div className="asset-history-heading">
      <h3>자산 변화</h3>
    <div className="asset-history-tabs" role="group" aria-label="자산 이력 기간">
      <button type="button" aria-pressed={period === 'year'} className={period === 'year' ? 'is-active' : ''} onClick={() => setPeriod('year')}>연도별</button>
      <button type="button" aria-pressed={period === 'month'} className={period === 'month' ? 'is-active' : ''} onClick={() => setPeriod('month')}>월별</button>
    </div>
    </div>
    {records.length === 0 ? <p className="asset-history-empty">자산을 등록하거나 수정하면 이력이 자동으로 표시됩니다.</p> : <>
      <div className="asset-history-graph"><Line data={graph} options={{ maintainAspectRatio: false, plugins: { datalabels: { display: false } }, scales: { y: { ticks: { callback: value => `${(Number(value) / 100000000).toFixed(1)}억` } } } }} /></div>
      {period === 'year' && first && last && <div className="asset-history-compare">
        <label>기준 <select aria-label="비교 시작 연도" value={first.yearMonth.slice(0, 4)} onChange={event => setFrom(event.target.value)}>{years.map(item => <option key={item.yearMonth} value={item.yearMonth.slice(0, 4)}>{item.yearMonth.slice(0, 4)}년</option>)}</select></label>
        <span aria-hidden="true">→</span>
        <label>비교 <select aria-label="비교 종료 연도" value={last.yearMonth.slice(0, 4)} onChange={event => setTo(event.target.value)}>{years.map(item => <option key={item.yearMonth} value={item.yearMonth.slice(0, 4)}>{item.yearMonth.slice(0, 4)}년</option>)}</select></label>
        <strong>순자산 변화 {signed(last.netAssets - first.netAssets)}</strong>
      </div>}
    </>}
    </div>
    {records.length > 0 && <div className="asset-history-table-wrap card-form shadow-md"><table className="asset-history-table">
        <thead><tr><th>기준</th><th>총 자산</th><th>총 부채</th><th>순자산</th><th>이전 기록 대비</th></tr></thead>
        <tbody>{records.map((entry, index) => {
          const previous = records[index - 1];
          return <tr key={entry.yearMonth}><td>{entry.yearMonth} 기준</td><td>{entry.totalAssets.toLocaleString()}원</td><td>{entry.totalLiabilities.toLocaleString()}원</td><td>{entry.netAssets.toLocaleString()}원</td><td>{previous ? <>{signed(entry.netAssets - previous.netAssets)}<small>({previous.yearMonth} 기준)</small></> : '기록 없음'}</td></tr>;
        }).reverse()}</tbody>
      </table></div>}
  </section>;
}
