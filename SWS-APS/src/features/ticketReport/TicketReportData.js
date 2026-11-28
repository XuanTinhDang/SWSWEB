import { api } from '../../api/client';
import { fmtDateTime, toInputDate } from '../../components/format';

// "Danh sách cân xe" (frmSWS_ListReportWeight of the desktop).
export const listWeighing = (f) => api('/weighing-list', { query: { from: f.from, to: f.to, status: f.status, registerId: f.registerId.trim(), plate: f.plate.trim() } });
export const getWeighingDetail = (registerId) => api(`/weighing-list/${encodeURIComponent(registerId)}`);
export const getPictures = (registerId) => api(`/registers/${encodeURIComponent(registerId)}/pictures`);

// InitForm: from the first to the last day of the month, every status.
export function defaultFilters() {
  const now = new Date();
  return {
    from: toInputDate(new Date(now.getFullYear(), now.getMonth(), 1)),
    to: toInputDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
    status: '',
    registerId: '',
    plate: ''
  };
}

// The weight of the goods only means something once the truck is weighed out.
export const netOf = (r) => (Number(r.W2_Weight) > 0 && Number(r.W1_Weight) > 0 ? r.WeightNet : null);

// Columns and captions of the grid of the desktop (+ Trạng thái).
export const COLUMNS = [
  { key: 'VTNumber', label: 'Số phiếu cân', kind: 'code' },
  { key: 'Driver', label: 'Tài xế', kind: 'wrap' },
  { key: 'LicensePlateNumber', label: 'Biển số xe', kind: 'plate' },
  { key: 'W1_Weight', label: 'T/lượng cân vào (kg)', kind: 'num' },
  { key: 'W1_StartDate', label: 'Thời gian cân vào', kind: 'datetime' },
  { key: 'W1_OperatorName', label: 'Nhân viên cân vào', fallback: 'W1_Operator' },
  { key: 'W2_Weight', label: 'T/lượng cân ra (kg)', kind: 'num' },
  { key: 'W2_StartDate', label: 'Thời gian cân ra', kind: 'datetime' },
  { key: 'W2_OperatorName', label: 'Nhân viên cân ra', fallback: 'W2_Operator' },
  { key: 'WeightNet', label: 'T/lượng hàng (kg)', kind: 'net' },
  { key: 'TypeName', label: 'Loại phiếu' },
  { key: 'RegisterId', label: 'Số đăng tài', kind: 'code' },
  { key: 'QTare', label: 'Trọng lượng bì (kg)', kind: 'num' },
  { key: 'StatusName', label: 'Trạng thái', kind: 'status' },
  { key: 'Description', label: 'Ghi chú', kind: 'wrap' }
];

const plainValue = (c, r) => {
  if (c.kind === 'net') return netOf(r);
  if (c.kind === 'datetime') return r[c.key] ? fmtDateTime(r[c.key]) : '';
  return r[c.key] || (c.fallback ? r[c.fallback] : '') || '';
};
// Excel (Untils.ExportData(View, "Danh sách cân xe")): numbers without separators.
export const CSV_COLUMNS = COLUMNS.map((c) => ({ label: c.label, csv: (r) => plainValue(c, r) ?? '' }));

export function totalsOf(rows) {
  const out = rows.filter((r) => netOf(r) !== null);
  return {
    count: rows.length,
    weighedOut: out.length,
    waiting: rows.filter((r) => Number(r.Status) === 0 || Number(r.Status) === 10).length,
    cancelled: rows.filter((r) => Number(r.Status) === 30).length,
    net: out.reduce((sum, r) => sum + (Number(r.WeightNet) || 0), 0)
  };
}

// "09/11 09:14" (the year only when it is not this year): compact times of the grid.
export function fmtShortTime(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const two = (n) => String(n).padStart(2, '0');
  const year = d.getFullYear() === new Date().getFullYear() ? '' : `/${String(d.getFullYear()).slice(2)}`;
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}${year} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

// Name of the weigher, else the employee code.
export const operatorOf = (r, stage) => r[`W${stage}_OperatorName`] || r[`W${stage}_Operator`] || '';

// GetListDetail: one line -> QNet, several lines -> Qty.
export const lineWeight = (line, lines) => (lines.length === 1 ? line.QNet : line.Qty);

const two = (n) => String(n).padStart(2, '0');
const validDate = (v) => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) && d.getFullYear() > 2000 ? d : null; };
// Step dates as the desktop (dd/MM/yy HH:mm:ss); the procedures use 01/01/2000 for "not done".
export const fmtStepDate = (v) => {
  const d = validDate(v);
  return d ? `${two(d.getDate())}/${two(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}` : '';
};
export const stepDone = (step) => Boolean(validDate(step.start));
// Compare2DateTime: "25p" up to an hour, else "1h7p".
export function stepDuration(step) {
  const a = validDate(step.start);
  const b = validDate(step.end);
  if (!a || !b) return '';
  const seconds = Math.max(0, Math.round((b - a) / 1000));
  const minutes = Math.floor(seconds / 60);
  if (minutes <= 60) return minutes ? `${minutes}p` : '';
  return `${Math.floor(seconds / 3600)}h${Math.floor((seconds % 3600) / 60)}p`;
}

// Length of time in words: "45 giây", "12 phút 5 giây", "1 giờ 7 phút", "2 ngày 3 giờ".
export function fmtSpan(seconds) {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return '';
  const s = Math.max(0, Math.round(seconds));
  if (s < 1) return 'dưới 1 giây';
  if (s < 60) return `${s} giây`;
  const m = Math.floor(s / 60);
  if (m < 10) return s % 60 ? `${m} phút ${s % 60} giây` : `${m} phút`;
  if (m < 60) return `${m} phút`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} giờ ${m % 60} phút` : `${h} giờ`;
  return h % 24 ? `${Math.floor(h / 24)} ngày ${h % 24} giờ` : `${Math.floor(h / 24)} ngày`;
}

// Timings of the steps (Đăng tài, Cân lần 1, Kho, Cân lần 2): duration of each step (end - start, or up to now while it
// is going on), waiting time before it (start - end of the previous step done), total of the process (first start ->
// end of "Cân lần 2", or now while the truck is still in the process) and time in the plant (Cân lần 1 -> Cân lần 2).
// A cancelled register or a finished process has no step "going on".
export function stepTimings(steps, { status, now = new Date() } = {}) {
  const outStep = steps.find((s) => s.key === 'out');
  const finished = Boolean(outStep && validDate(outStep.start) && validDate(outStep.end));
  const open = !finished && Number(status) !== 30;
  const secondsBetween = (a, b) => (a && b ? Math.round((b - a) / 1000) : null);
  let lastEnd = null;
  const items = steps.map((s) => {
    const start = validDate(s.start);
    const end = validDate(s.end);
    const running = Boolean(start && !end && open);
    const duration = start && end ? Math.max(0, secondsBetween(start, end)) : running ? Math.max(0, secondsBetween(start, now)) : null;
    const wait = start && lastEnd ? Math.max(0, secondsBetween(lastEnd, start)) : null;
    if (end) lastEnd = end;
    return { ...s, started: Boolean(start), done: Boolean(start && end), running, duration, wait };
  });
  const first = items.find((s) => s.started);
  const firstStart = first ? validDate(first.start) : null;
  const totalEnd = finished ? validDate(outStep.end) : open ? now : lastEnd;
  const inStep = items.find((s) => s.key === 'in');
  const inStart = inStep?.started ? validDate(inStep.start) : null;
  return {
    items,
    finished,
    open,
    total: firstStart && totalEnd ? Math.max(0, secondsBetween(firstStart, totalEnd)) : null,
    inPlant: inStart && (finished || open) ? Math.max(0, secondsBetween(inStart, finished ? validDate(outStep.end) : now)) : null
  };
}

// Pictures of the ticket (pct_W1_FrontPicture ... pct_W2_OverviewFront).
export const PICTURE_SLOTS = [
  { field: 'W1_FrontPicture', label: 'Cân vào · trước' },
  { field: 'W1_BehindPicture', label: 'Cân vào · sau' },
  { field: 'W1_OverviewFront', label: 'Cân vào · toàn cảnh' },
  { field: 'W2_FrontPicture', label: 'Cân ra · trước' },
  { field: 'W2_BehindPicture', label: 'Cân ra · sau' },
  { field: 'W2_OverviewFront', label: 'Cân ra · toàn cảnh' }
];
