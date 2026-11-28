import { useCallback, useEffect, useRef, useState } from 'react';
import DashboardPageView from './DashboardPageView';
import { getDashboard, todayRange } from './DashboardData';
import useScales from '../../components/useScales';

// "Tổng quan trạm cân": figures of the days chosen (default: today), waiting trucks of now, live scales.
export default function DashboardPage() {
  const [range, setRange] = useState(todayRange);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(null);
  const scales = useScales();
  const latest = useRef(0);

  const load = useCallback(() => {
    if (!range.from || !range.to) return;
    const call = ++latest.current;
    setLoading(true);
    getDashboard(range)
      .then((d) => { if (call === latest.current) { setData(d); setError(''); setUpdatedAt(new Date()); } })
      .catch((err) => { if (call === latest.current) setError(err.message); })
      .finally(() => { if (call === latest.current) setLoading(false); });
  }, [range]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load]);

  // A "Từ ngày" after "Đến ngày" moves the other day with it, so the range is always valid.
  const changeRange = (patch) => setRange((r) => {
    const next = { ...r, ...patch };
    if (next.from && next.to && next.from > next.to) {
      if (patch.from) next.to = next.from; else next.from = next.to;
    }
    return next;
  });

  return (
    <DashboardPageView data={data} error={error} loading={loading} updatedAt={updatedAt} scales={scales}
      range={range} onRange={changeRange} onPreset={(r) => setRange(r)} onRefresh={load} />
  );
}
