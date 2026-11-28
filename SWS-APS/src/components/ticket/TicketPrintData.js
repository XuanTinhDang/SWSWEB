import { api } from '../../api/client';

// "PHIẾU CÂN XE" of the desktop: rptSWS_WeighOrderA4 / A5 (receipts, with the tare) and rptSWS_WeighOrderDeliveryA4 / A5.
export const getTicketPrint = (registerId) => api(`/registers/${encodeURIComponent(registerId)}/ticket-print`);

// GenerateReport: 3 copies, one page each.
export const COPIES = ['(Liên 1: Lưu trữ)', '(Liên 2: Kế toán)', '(Liên 3: NCC/KH)'];

const isSales = (type) => Number(type) === 200 || Number(type) === 201;
const num = (v) => Number(v) || 0;

// btnSaveEnd_Click / frmSWS_ListReportWeight: sales -> delivery form; receipts -> the form with the tare when no line has
// a bag size, else the delivery form. More than 4 lines -> A4 (portrait), else A5 (landscape).
export function ticketLayout(register, lines) {
  const kind = isSales(register.RegisterType) || lines.some((l) => num(l.BagSize) > 0) ? 'delivery' : 'receipt';
  return { kind, paper: lines.length > 4 ? 'A4' : 'A5' };
}

// cellWeight: one line -> QNet when the item has no bag size (and is not counted in pieces on the receipt form), else Qty.
export function lineWeight(line, lines, kind) {
  if (lines.length !== 1) return line.Qty;
  const noBag = num(line.BagSize) === 0;
  const pieces = String(line.UOM || '').trim().toUpperCase() === 'CAI';
  return (kind === 'receipt' ? noBag && !pieces : noBag) ? line.QNet : line.Qty;
}

// Weights of the ticket: in, out, tare (sum of the lines), goods = |in - out - tare|.
export function weightsOf(register, lines) {
  const w1 = num(register.W1_Weight);
  const w2 = num(register.W2_Weight);
  const tare = lines.reduce((sum, l) => sum + num(l.QTare), 0);
  return { w1, w2, tare, goods: w1 > 0 ? Math.abs(w1 - w2 - tare) : null };
}

const two = (n) => String(n).padStart(2, '0');
const date = (v) => (v ? new Date(v) : null);
export const fmtDay = (v) => { const d = date(v); return d ? `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}` : ''; };
export const fmtDayTime = (v) => { const d = date(v); return d ? `${fmtDay(d)} ${two(d.getHours())}:${two(d.getMinutes())}` : ''; };
export const fmtWeight = (v) => (v === null || v === undefined || v === '' ? '' : new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Number(v)));

// cellQRCode: "ID:<register>;Date:dd/MM/yy;In:<weight in>;Out:<weight out>".
export function qrText(register) {
  const d = date(register.RegisterDate);
  const day = d ? `${two(d.getDate())}/${two(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)}` : '';
  return `ID:${register.RegisterId};Date:${day};In:${num(register.W1_Weight)};Out:${num(register.W2_Weight)}`;
}

// cellSign: "<city>, ngày dd tháng MM năm yyyy" (weigh-out day).
export function signLine(company, register) {
  const d = date(register.W2_EndDate) || new Date();
  return `${company?.Address2 || ''}, ngày ${two(d.getDate())} tháng ${two(d.getMonth() + 1)} năm ${d.getFullYear()}`.replace(/^, /, '');
}

export function companyPhone(company) {
  const parts = [];
  if (company?.PhoneNo) parts.push(`Điện thoại: ${company.PhoneNo}`);
  if (company?.FaxNo) parts.push(`Fax: ${company.FaxNo}`);
  return parts.join('   ');
}
