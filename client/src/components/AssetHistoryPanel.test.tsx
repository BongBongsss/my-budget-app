import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AssetHistoryPanel from './AssetHistoryPanel';

vi.mock('react-chartjs-2', () => ({ Line: ({ data }: any) => <div data-testid="graph">{data.labels.join(', ')}</div> }));

const record = (yearMonth: string, netAssets: number) => ({ yearMonth, totalAssets: netAssets, totalLiabilities: 0, netAssets });

describe('자산 변화', () => {
  it('연도별 마지막 기록에서 월별 기록으로 전환하고 같은 데이터를 그래프와 표에 표시한다', () => {
    render(<AssetHistoryPanel history={[record('2024-12', 100), record('2026-03', 150), record('2026-11', 200)]} />);
    expect(screen.getByTestId('graph')).toHaveTextContent('2024년, 2026년');
    expect(screen.queryByText('2026-03 기준')).not.toBeInTheDocument();
    expect(screen.getByText('2026-11 기준')).toBeInTheDocument();
    expect(screen.getByText('순자산 변화 +100원')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '월별' }));
    expect(screen.getByTestId('graph')).toHaveTextContent('2024-12, 2026-03, 2026-11');
    expect(screen.getByText('2026-03 기준')).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /2026-11 기준/ })).getByText(/2026-03 기준/)).toBeInTheDocument();
  });

  it('이력 저장 버튼 없이 빈 이력의 자동 반영을 안내한다', () => {
    render(<AssetHistoryPanel history={[]} />);
    expect(screen.queryByRole('button', { name: '이력 저장' })).not.toBeInTheDocument();
    expect(screen.getByText(/이력이 자동으로 표시됩니다/)).toBeInTheDocument();
  });
});
