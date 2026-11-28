import { api } from '../../api/client';
import { fmtDateTime, fmtKg } from '../../components/format';
import { fmtDate, toInputDateTime } from '../reports/ReportsData';

export { searchPartners } from '../reports/ReportsData';

// Analysis reports of the menu "Báo cáo" (after "Báo cáo tổng hợp"): one page per report. The API computes the rows and sends the columns
// (SWS-API/services/analyticsService.js); this list holds what the page shows before the first answer: the menu label,
// the explanation, the grouping choices and the threshold. perm: right of the report in SystemPermission (same names as
// SWS-API/services/analyticsService.js), inherited from "Báo cáo" (bbiSWSReport) until set for the group.
const G = (value, label) => ({ value, label });

export const ANALYSIS = [
  {
    type: 7, key: 'analysis-documents', perm: 'bbiSWSAnalysisDocuments', menu: 'Chênh lệch chứng từ', icon: 'weight', defaultDays: 30, partner: true,
    name: 'Chênh lệch cân và chứng từ',
    hint: 'Khối lượng tịnh cân được so với số lượng trên đơn SO / PO của chuyến: phát hiện hao hụt, giao thiếu, giao thừa.',
    groups: [G('ticket', 'Từng phiếu lệch'), G('partner', 'Tổng hợp theo khách hàng / NCC'), G('item', 'Tổng hợp theo mặt hàng')],
    threshold: { label: 'Ngưỡng lệch (%)', step: 0.1 }
  },
  {
    type: 8, key: 'analysis-anomalies', perm: 'bbiSWSAnalysisAnomalies', menu: 'Phiếu bất thường', icon: 'alert', defaultDays: 7,
    name: 'Phiếu bất thường',
    hint: 'Hủy sau khi đã cân vào, sửa bì tay, biển số cân ra khác cân vào, biển số đăng tài không có trên xe, gõ tay biển số.',
    groups: [G('serious', 'Phiếu – lỗi nghiêm trọng'), G('all', 'Phiếu – tất cả lỗi'), G('employee', 'Tổng hợp theo nhân viên cân')]
  },
  {
    type: 9, key: 'analysis-waiting', perm: 'bbiSWSAnalysisWaiting', menu: 'Xe chờ quá lâu', icon: 'clock', noRange: true,
    name: 'Xe trong nhà máy quá lâu / phiếu treo',
    hint: 'Xe đã đăng tài mà chưa cân vào, hoặc đã cân vào mà chưa cân ra, quá số giờ chọn. Tính đến thời điểm hiện tại.',
    threshold: { label: 'Chờ quá (giờ)', step: 0.5 }
  },
  {
    type: 10, key: 'analysis-turnaround', perm: 'bbiSWSAnalysisTurnaround', menu: 'Thời gian quay vòng', icon: 'refresh', defaultDays: 30,
    name: 'Thời gian quay vòng theo khung giờ',
    hint: 'Thời gian chờ cân vào, thời gian trong nhà máy và tổng thời gian của xe, theo giờ, thứ, mặt hàng, khách hàng hoặc loại phiếu.',
    groups: [G('hour', 'Theo giờ trong ngày'), G('heat', 'Bảng nhiệt giờ × thứ'), G('weekday', 'Theo thứ trong tuần'),
      G('item', 'Theo mặt hàng'), G('partner', 'Theo khách hàng / NCC'), G('type', 'Theo loại phiếu')],
    threshold: { label: 'Ngưỡng thời gian (giờ)', step: 0.5 }
  },
  {
    type: 11, key: 'analysis-productivity', perm: 'bbiSWSAnalysisProductivity', menu: 'Năng suất ca & NV cân', icon: 'users', defaultDays: 7,
    name: 'Năng suất ca và nhân viên cân',
    hint: 'Số lượt cân vào / ra, số tấn, thời gian thao tác, số lần gõ tay biển số và sửa bì của từng ca, từng nhân viên.',
    groups: [G('employee', 'Theo nhân viên'), G('shift', 'Theo ca'), G('employee_shift', 'Theo nhân viên và ca'), G('day_shift', 'Theo ngày và ca')]
  },
  {
    type: 12, key: 'analysis-volume', perm: 'bbiSWSAnalysisVolume', menu: 'Sản lượng so sánh kỳ', icon: 'database', defaultDays: 30, partner: true,
    name: 'Sản lượng theo kỳ, có so sánh',
    hint: 'Tấn nhập / xuất của kỳ chọn so với kỳ ngay trước (cùng độ dài): tăng giảm, tỷ trọng, xếp hạng.',
    groups: [G('partner', 'Theo khách hàng / NCC'), G('item', 'Theo mặt hàng'), G('type', 'Theo loại phiếu'), G('truck', 'Theo xe')]
  },
  {
    type: 13, key: 'analysis-tare', perm: 'bbiSWSAnalysisTare', menu: 'Bì khai báo & thực tế', icon: 'truck', defaultDays: 90,
    name: 'Bì khai báo và bì thực tế',
    hint: 'Trọng lượng xe rỗng cân được so với bì trong danh mục xe và bì khai báo khi đăng tài; đề xuất cập nhật danh mục.',
    groups: [G('combo', 'Theo xe + rơ moóc'), G('plate', 'Theo số xe')],
    threshold: { label: 'Ngưỡng lệch bì (kg)', step: 50 }
  },
  {
    type: 14, key: 'analysis-scales', perm: 'bbiSWSAnalysisScales', menu: 'Đối chiếu Cân 1 & 2', icon: 'scale', defaultDays: 180,
    name: 'Đối chiếu Cân 1 và Cân 2',
    hint: 'Cùng một xe rỗng cân ở cân vào (Cân 1) và cân ra (Cân 2): lệch đều một chiều là dấu hiệu cầu cân bị trôi, cần kiểm định.',
    threshold: { label: 'Ngưỡng lệch (kg)', step: 10 }
  },
  {
    type: 15, key: 'analysis-offenders', perm: 'bbiSWSAnalysisOffenders', menu: 'Xe & tài xế vi phạm', icon: 'ban', defaultDays: 30,
    name: 'Xe và tài xế vi phạm nhiều lần',
    hint: 'Vượt tải, đăng tài quá 2 lần một ngày và phiếu bất thường, cộng dồn theo xe hoặc theo tài xế.',
    groups: [G('plate', 'Theo xe'), G('driver', 'Theo tài xế')],
    threshold: { label: 'Số vi phạm tối thiểu', step: 1 }
  }
];
export const analysisOf = (type) => ANALYSIS.find((a) => a.type === type);

export const getAnalysis = (type, p) => api(`/reports/${type}`, {
  query: { from: p.from, to: p.to, truckNo: p.truckNo, businessNo: p.businessNo, group: p.group, threshold: p.threshold }
});

// Quick ranges of the parameters: [label, from, to] of today.
const dayAt = (offset, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); d.setHours(h, m, 0, 0); return d; };
export function quickRanges() {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59);
  return [
    ['Hôm nay', dayAt(0, 0), dayAt(0, 23, 59)],
    ['7 ngày', dayAt(-6, 0), dayAt(0, 23, 59)],
    ['30 ngày', dayAt(-29, 0), dayAt(0, 23, 59)],
    ['Tháng này', monthStart, dayAt(0, 23, 59)],
    ['Tháng trước', lastMonthStart, lastMonthEnd],
    ['90 ngày', dayAt(-89, 0), dayAt(0, 23, 59)]
  ].map(([label, from, to]) => ({ label, from: toInputDateTime(from), to: toInputDateTime(to) }));
}

export function defaultParams(report) {
  return {
    from: toInputDateTime(dayAt(-((report.defaultDays || 1) - 1), 0)),
    to: toInputDateTime(dayAt(0, 23, 59)),
    truckNo: '', businessNo: '', partnerText: '',
    group: report.groups?.[0].value || '',
    threshold: ''
  };
}

const minutesText = (value) => {
  const minutes = Math.round(Number(value) || 0);
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  if (d) return `${d} ngày ${h} giờ`;
  return h ? `${h} giờ ${m} phút` : `${m} phút`;
};
const secondsText = (value) => {
  const s = Math.round(Number(value) || 0);
  return s >= 60 ? `${Math.floor(s / 60)} phút ${s % 60} giây` : `${s} giây`;
};
const pctFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const empty = (v) => v === null || v === undefined || v === '';

// Text of a cell (screen, print and Excel). Kinds come from the API: text, wrap, wide, code, plate, date, datetime,
// num (kg), signed (kg with its sign), int, pct, minutes, seconds, bool.
export function cellText(column, row) {
  const v = row[column.key];
  if (empty(v)) return column.fallback && row[column.fallback] ? row[column.fallback] : '—';
  switch (column.kind) {
    case 'num': return fmtKg(v);
    case 'signed': return Number(v) > 0 ? `+${fmtKg(v)}` : fmtKg(v);
    case 'int': return String(v);
    case 'pct': return `${column.signed && Number(v) > 0 ? '+' : ''}${pctFormat.format(Number(v))}%`;
    case 'minutes': return minutesText(v);
    case 'seconds': return secondsText(v);
    case 'date': return fmtDate(v);
    case 'datetime': return fmtDateTime(v);
    case 'bool': return v ? 'Có' : '';
    default: return String(v);
  }
}

export const isNumeric = (column) => ['num', 'signed', 'int', 'pct', 'minutes', 'seconds'].includes(column.kind);

// Excel (CSV): numbers without separators, durations in minutes / seconds.
export const csvColumns = (columns) => columns.map((c) => ({
  label: ['minutes'].includes(c.kind) ? `${c.label} (phút)` : c.kind === 'seconds' ? `${c.label} (giây)` : c.label,
  csv: (row) => (isNumeric(c) ? row[c.key] ?? '' : cellText(c, row).replace(/^—$/, ''))
}));

export function paramsText(report, result, partnerText) {
  const parts = [];
  if (!report.noRange) parts.push(`Từ ${fmtDateTime(new Date(result.from))} đến ${fmtDateTime(new Date(result.to))}`);
  const group = report.groups?.find((g) => g.value === result.group);
  if (group && report.groups.length > 1) parts.push(group.label);
  if (result.threshold !== null && result.threshold !== undefined && report.threshold) parts.push(`${report.threshold.label}: ${result.threshold}`);
  if (result.truckNo) parts.push(`Số xe ${result.truckNo}`);
  if (partnerText) parts.push(`Khách hàng / NCC: ${partnerText}`);
  return parts.join(' · ');
}

export const fileNameOf = (report) => {
  const d = new Date();
  return `${report.name} ${d.getDate()}${d.getMonth() + 1}${d.getFullYear()}.csv`;
};
