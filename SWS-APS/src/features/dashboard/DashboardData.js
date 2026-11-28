import { api } from '../../api/client';
import { daysAgo, toInputDate } from '../../components/format';

// Figures of the days from..to (YYYY-MM-DD); the API takes today when they are empty.
export const getDashboard = ({ from, to }) => api(`/dashboard?from=${encodeURIComponent(from || '')}&to=${encodeURIComponent(to || '')}`);

export const todayRange = () => ({ from: toInputDate(), to: toInputDate() });

// Quick choices next to "Từ ngày / Đến ngày".
export const RANGE_PRESETS = [
  { key: 'today', label: 'Hôm nay', range: () => todayRange() },
  { key: 'yesterday', label: 'Hôm qua', range: () => ({ from: toInputDate(daysAgo(1)), to: toInputDate(daysAgo(1)) }) },
  { key: 'week', label: '7 ngày', range: () => ({ from: toInputDate(daysAgo(6)), to: toInputDate() }) },
  {
    key: 'month',
    label: 'Tháng này',
    range: () => { const d = new Date(); return { from: toInputDate(new Date(d.getFullYear(), d.getMonth(), 1)), to: toInputDate() }; }
  }
];

export const presetOf = (range) => RANGE_PRESETS.find((p) => {
  const r = p.range();
  return r.from === range.from && r.to === range.to;
})?.key || '';

const dmy = (text) => { const [y, m, d] = String(text).split('-'); return `${d}/${m}/${y}`; };

// "hôm nay", "ngày 05/11/2026" or "01/11/2026 – 07/11/2026".
export function rangeLabel({ from, to }) {
  if (!from || !to) return '';
  if (from === to) return from === toInputDate() ? 'hôm nay' : `ngày ${dmy(from)}`;
  return `${dmy(from)} – ${dmy(to)}`;
}

// Highest bar of the chart, rounded up so the bars keep some headroom.
export function chartMax(buckets) {
  const max = Math.max(1, ...buckets.map((b) => Math.max(b.in, b.out)));
  return Math.ceil(max * 1.15);
}

// One axis label every n buckets so they never overlap.
export function axisStep(unit, count) {
  if (unit === 'hour') return 3;
  return Math.max(1, Math.ceil(count / 12));
}

export const CHART_TITLE = { hour: 'Lượt cân theo giờ', day: 'Lượt cân theo ngày', month: 'Lượt cân theo tháng' };
