// "Cân xe vào" (frmSWS_WeightIn): API and rules of the page.
import { api } from '../../api/client';

export const listPending = (q) => api('/weighing/queue', { query: { mode: 'in', q } });
// Register of the truck: RFID card / register id (by=auto) or plate (by=plate).
export const lookupRegister = (code, by = 'auto') => api('/weighing/lookup', { query: { mode: 'in', code, by } });
export const listCameras = (scaleId) => api('/camera-feeds', { query: { scaleId } });
export const reconnectCameras = (scaleId) => api('/camera-feeds/reconnect', { method: 'POST', body: { scaleId } });
export const captureWeight = (scaleId) => api('/weighing/capture', { method: 'POST', body: { scaleId, mode: 'in' } });
export const saveWeighIn = (registerId, body) => api(`/weighing/${encodeURIComponent(registerId)}/in`, { method: 'POST', body });
export const reconnectScales = () => api('/scale/reconnect', { method: 'POST' });
export const getLight = (scaleId) => api('/weighing/light', { query: { scaleId } });
export const setLight = (scaleId, color) => api('/weighing/light', { method: 'POST', body: { scaleId, color } });

export const normalizePlate = (value) => String(value || '').toUpperCase().replace(/[\s.-]/g, '');

// frmSWS_WeightIn.CheckDataIsValid, with the messages of the desktop (plates are typed: no plate recognition).
export function validateWeighIn({ register, capture, frontLPN, behindLPN }) {
  if (!register) return { field: 'code', message: 'Quét thẻ từ để chọn phiếu đăng tài' };
  if (!capture || !(capture.weight > 0)) return { field: 'capture', message: 'Trọng lượng cân phải lớn hơn 0: bấm "Tiến hành cân xe"' };
  if (!normalizePlate(frontLPN)) return { field: 'frontLPN', message: 'Nhập bảng số xe phía trước (xem ảnh camera trước)' };
  if (!normalizePlate(behindLPN)) return { field: 'behindLPN', message: 'Nhập bảng số xe phía sau (xem ảnh camera sau)' };
  return null;
}

// Warnings shown before saving (the operator can still save).
export function weighInWarnings({ register, capture, frontLPN }) {
  const warnings = [];
  if (!register) return warnings;
  const plate = normalizePlate(register.LicensePlateNumber);
  const front = normalizePlate(frontLPN);
  if (front && front !== plate) warnings.push(`Bảng số trước ${front} khác số xe đăng tài ${plate}.`);
  const empty = Number(register.EstWeight) || 0;
  const maxLoad = Number(register.WeightNet) || 0;
  const weight = capture?.weight || 0;
  if (weight && empty && weight < empty - 500) {
    warnings.push(`Khối lượng cân (${weight.toLocaleString('vi-VN')} kg) thấp hơn trọng lượng xe không tải đã khai báo (${empty.toLocaleString('vi-VN')} kg).`);
  }
  if (weight && empty && maxLoad && weight - empty > maxLoad) {
    warnings.push(`Hàng trên xe khoảng ${(weight - empty).toLocaleString('vi-VN')} kg, vượt tải trọng tối đa (${maxLoad.toLocaleString('vi-VN')} kg).`);
  }
  // The behind plate is often the one of the trailer (60H14458 / 60R06521 in the data): not compared.
  return warnings;
}

// "Mời xe qua" after saving (VoidAI.ReadText of the desktop).
export function speak(text) {
  if (!('speechSynthesis' in window)) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'vi-VN';
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith('vi'));
  if (voice) utterance.voice = voice;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

export const fieldId = (field) => `wi-${field}`;
export function focusField(field) {
  const el = document.getElementById(fieldId(field));
  if (el) { el.focus(); if (el.select) el.select(); }
}
