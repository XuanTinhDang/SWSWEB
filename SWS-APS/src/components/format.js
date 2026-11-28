import { t } from '../i18n';

const kgFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

export const fmtKg = (value) => (value === null || value === undefined || value === '' ? '—' : kgFormat.format(Number(value)));
export const fmtTon = (kg) => `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format((Number(kg) || 0) / 1000)} tấn`;

const two = (n) => String(n).padStart(2, '0');

export function fmtDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export function fmtTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

// Date -> 'YYYY-MM-DD' (local) for <input type="date">.
export function toInputDate(date = new Date()) {
  const d = new Date(date);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
}

// Minutes between two dates as "1 giờ 25 phút".
export function fmtDuration(from, to = new Date()) {
  if (!from) return '—';
  const minutes = Math.max(0, Math.round((new Date(to) - new Date(from)) / 60000));
  const h = Math.floor(minutes / 60);
  return h ? `${h} giờ ${minutes % 60} phút` : `${minutes} phút`;
}

// Status code of SWSRegister -> tone of the badge.
export function statusTone(code) {
  switch (Number(code)) {
    case 0: return 'info';
    case 10: return 'warning';
    case 20: return 'violet';
    case 25: return 'success';
    case 30: return 'danger';
    default: return 'neutral';
  }
}

// Rows -> CSV file download (UTF-8 with BOM so Excel shows Vietnamese correctly).
export function downloadCsv(filename, columns, rows) {
  const escape = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // In the language of the page: headers and texts of the interface (data unchanged, t() leaves it).
  const text = (v) => (typeof v === 'string' ? t(v) : v);
  const lines = [columns.map((c) => escape(text(c.label))).join(',')];
  rows.forEach((row) => lines.push(columns.map((c) => escape(text(c.csv ? c.csv(row) : row[c.key]))).join(',')));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = t(filename);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
