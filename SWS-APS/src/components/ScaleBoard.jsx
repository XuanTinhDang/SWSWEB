// Weighbridge indicator: big weight, stability, choice of the scale.
import Icon from './icons';
import { fmtKg } from './format';
import { scaleState } from './useScales';

const STATE_TEXT = { stable: 'ỔN ĐỊNH', moving: 'ĐANG DAO ĐỘNG', empty: 'CÂN TRỐNG', nodata: 'CHƯA CÓ SỐ CÂN', offline: 'MẤT KẾT NỐI' };
const STATE_HINT = { stable: 'Có thể tiến hành cân', moving: 'Chờ cân ổn định...', empty: 'Chờ xe lên bàn cân', nodata: 'Đã kết nối, đầu cân chưa gửi dữ liệu', offline: 'Kiểm tra kết nối đầu cân' };

// mini: one compact block (name, state, weight, stability bar) for pages that must fit the screen.
export default function ScaleBoard({ scales, scaleId, onScaleChange, compact, mini }) {
  const scale = scales.find((s) => s.id === scaleId) || scales[0];
  const state = scaleState(scale);
  const progress = state === 'stable' || state === 'moving' ? Math.min(100, ((scale?.stableFor || 0) / (scale?.stableMs || 4000)) * 100) : 0;
  return (
    <section className={`scale-board ${mini ? 'mini' : ''}`} aria-label="Đầu cân">
      <div className="scale-board-head">
        {onScaleChange && scales.length > 1 ? (
          <div className="scale-switch" role="tablist">
            {scales.map((s) => (
              <button key={s.id} type="button" className={s.id === scale?.id ? 'active' : ''} onClick={() => onScaleChange(s.id)}>
                Cân {s.id}
              </button>
            ))}
          </div>
        ) : (
          <strong style={{ color: '#fff', fontSize: 14 }}>{scale?.name || 'Đầu cân'}</strong>
        )}
        <span className={`scale-state ${state}`}><Icon name="scale" size={16} />{STATE_TEXT[state]}</span>
      </div>
      <div className={`scale-value ${state}`} style={compact ? { padding: '6px 14px' } : undefined}>
        <strong style={compact ? { fontSize: 44 } : undefined}>{scale ? fmtKg(scale.weight ?? 0) : '-----'}</strong>
        <span>kg</span>
      </div>
      {mini && (state === 'offline' || state === 'nodata') && <p className="scale-mini-error" title={scale?.error}>{scale?.error || STATE_HINT[state]}</p>}
      <div className="stable-bar" aria-hidden="true"><i style={{ width: `${progress}%` }} /></div>
      <div className="scale-meta">
        <span>{scale?.name}{scale?.source === 'demo' ? ' · giả lập' : ''}</span>
        <span>{scale?.error || STATE_HINT[state]}</span>
      </div>
    </section>
  );
}
