// "Dữ liệu cầu cân" (ribbon groups "Dữ liệu cân 1" / "Dữ liệu cân 2" of frmMain): scales, LED boards, lights.
import { api } from '../../api/client';

export const getDiagnostics = () => api('/scale/diagnostics');
export const reconnectScales = () => api('/scale/reconnect', { method: 'POST' });

const two = (n) => String(n).padStart(2, '0');
export function fmtClock(value) {
  if (!value) return '—';
  const d = new Date(value);
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}`;
}

export function fmtAgo(ms) {
  if (ms === null || ms === undefined) return 'chưa nhận';
  if (ms < 1000) return 'vừa xong';
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} giây trước` : `${Math.round(s / 60)} phút trước`;
}

// Tone and text of the scale indicator.
export function scaleStatus(d) {
  if (d.source === 'demo') return { tone: 'violet', text: 'Giả lập' };
  if (d.status === 'ok') return { tone: 'success', text: 'Đang nhận dữ liệu' };
  if (d.status === 'nodata') return { tone: 'warning', text: 'Đã kết nối, chưa có số cân' };
  if (!d.configured) return { tone: 'neutral', text: 'Chưa cấu hình' };
  return { tone: 'danger', text: 'Không kết nối được' };
}

export function ledStatus(led) {
  if (!led?.enabled) return { tone: 'neutral', text: 'Tắt' };
  if (!led.configured) return { tone: 'neutral', text: 'Chưa cấu hình' };
  if (led.connected) return { tone: 'success', text: 'Đã kết nối' };
  return { tone: 'danger', text: 'Không kết nối được' };
}

export function lightStatus(light) {
  if (!light?.color) return { tone: 'neutral', text: 'Chưa điều khiển' };
  const failed = (light.lights || []).filter((l) => !l.ok && !l.skipped);
  if (failed.length) return { tone: 'danger', text: failed.map((l) => `${l.name}: ${l.error}`).join('; ') };
  return light.color === 'red' ? { tone: 'danger', text: 'Đỏ (xe dừng)' } : { tone: 'success', text: 'Xanh (xe đi)' };
}

export const FORMAT_TEXT = { stx: 'Khung STX (đầu cân)', text: 'Dữ liệu chữ' };
