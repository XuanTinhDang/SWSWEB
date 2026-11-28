// "Cân xe ra" (frmSWS_WeightOut): API and rules of the page.
import { api } from '../../api/client';

export const listPending = (q) => api('/weighing/queue', { query: { mode: 'out', q } });
// Register weighed in: RFID card / register id (by=auto) or plate (by=plate).
export const lookupRegister = (code, by = 'auto') => api('/weighing/lookup', { query: { mode: 'out', code, by } });
export const getWeighInInfo = (registerId) => api(`/weighing/${encodeURIComponent(registerId)}/in-info`);
export const getDetails = (registerId) => api(`/registers/${encodeURIComponent(registerId)}/details`);
export const getPictures = (registerId) => api(`/registers/${encodeURIComponent(registerId)}/pictures`);
export const listCameras = (scaleId) => api('/camera-feeds', { query: { scaleId } });
export const reconnectCameras = (scaleId) => api('/camera-feeds/reconnect', { method: 'POST', body: { scaleId } });
export const reconnectScales = () => api('/scale/reconnect', { method: 'POST' });
export const captureWeight = (scaleId) => api('/weighing/capture', { method: 'POST', body: { scaleId, mode: 'out' } });
export const saveWeighOut = (registerId, body) => api(`/weighing/${encodeURIComponent(registerId)}/out`, { method: 'POST', body });
export const getLight = (scaleId) => api('/weighing/light', { query: { scaleId } });
export const setLight = (scaleId, color) => api('/weighing/light', { method: 'POST', body: { scaleId, color } });

export const normalizePlate = (value) => String(value || '').toUpperCase().replace(/[\s.-]/g, '');

// frmSWS_WeightOut.btnAllowScale_Click: Weight_Remain = |WeightIn - WeightOut - QtyTare|.
export function netWeight(weightIn, weightOut, tare) {
  if (!(weightIn > 0) || !(weightOut > 0)) return null;
  return Math.abs(weightIn - weightOut - (Number(tare) || 0));
}

// Picture of the first weighing for a camera role (pct_Image_In of uscSWS_CameraOut).
// LPN_F / LPN_B: pictures of the plates read at the weigh-in (pctLPN_Front_In / pctLPN_Behind_In).
const IN_FIELD = { F: 'W1_FrontPicture', B: 'W1_BehindPicture', OV: 'W1_OverviewFront', LPN_F: 'W1_FrontPicture_LPN', LPN_B: 'W1_BehindPicture_LPN' };
export const inPictureOf = (pictures, role) => pictures.find((p) => p.field === IN_FIELD[role]) || null;

// frmSWS_WeightOut.CheckDataIsValid, with the messages of the desktop (plates are typed: no plate recognition).
export function validateWeighOut({ register, capture, tare, frontLPN, behindLPN }) {
  if (!register) return { field: 'code', message: 'Quét thẻ từ để chọn phiếu đăng tài' };
  if (!normalizePlate(register.LicensePlateNumber)) return { field: 'code', message: 'Số xe trống' };
  if (!capture || !(capture.weight > 0)) return { field: 'capture', message: 'Trọng lượng cân phải lớn hơn 0: bấm "Tiến hành cân xe"' };
  if (!(netWeight(register.W1_Weight, capture.weight, tare) > 0)) return { field: 'capture', message: 'Trọng lượng hàng phải lớn hơn 0' };
  if (!normalizePlate(frontLPN)) return { field: 'frontLPN', message: 'Nhập bảng số xe ra phía trước (xem ảnh camera trước)' };
  if (!normalizePlate(behindLPN)) return { field: 'behindLPN', message: 'Nhập bảng số xe ra phía sau (xem ảnh camera sau)' };
  return null;
}

// Warnings shown before saving (the operator can still save).
export function weighOutWarnings({ register, inInfo, capture, tare, frontLPN, behindLPN }) {
  const warnings = [];
  if (!register) return warnings;
  const front = normalizePlate(frontLPN);
  const behind = normalizePlate(behindLPN);
  const frontIn = normalizePlate(inInfo?.W1_FrontLPN);
  const behindIn = normalizePlate(inInfo?.W1_BehindLPN);
  if (front && frontIn && front !== frontIn) warnings.push(`Bảng số trước xe ra ${front} khác lúc cân vào ${frontIn}.`);
  if (behind && behindIn && behind !== behindIn) warnings.push(`Bảng số sau xe ra ${behind} khác lúc cân vào ${behindIn}.`);
  const weight = capture?.weight || 0;
  const net = netWeight(register.W1_Weight, weight, tare);
  if (weight && Math.abs((register.W1_Weight || 0) - weight) < 50) warnings.push('Khối lượng cân ra gần bằng cân vào: xe có thể chưa xuống / lên hàng.');
  const maxLoad = Number(register.WeightNet) || 0;
  if (net && maxLoad && net > maxLoad) warnings.push(`Hàng ${net.toLocaleString('vi-VN')} kg vượt tải trọng tối đa đã khai báo (${maxLoad.toLocaleString('vi-VN')} kg).`);
  return warnings;
}

export function speak(text) {
  if (!('speechSynthesis' in window)) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'vi-VN';
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith('vi'));
  if (voice) utterance.voice = voice;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

export const fieldId = (field) => `wo-${field}`;
export function focusField(field) {
  const el = document.getElementById(fieldId(field));
  if (el) { el.focus(); if (el.select) el.select(); }
}
