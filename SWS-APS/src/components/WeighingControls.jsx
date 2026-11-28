// Pieces shared by "Cân xe vào" and "Cân xe ra".
import { useMemo, useState } from 'react';
import Icon from './icons';
import { Modal, SearchBox, StatusBadge } from './ui';
import { fmtDateTime, fmtDuration, fmtKg } from './format';

// "Danh sách phiếu đăng tài" (frmSWS_SelectRegisterOrder): registers waiting for a weighing (status 0 or 10).
// weighedIn: show the first weighing (Cân xe ra).
export function SelectRegisterDialog({ title, empty, rows, weighedIn, onChoose, onClose }) {
  const [q, setQ] = useState('');
  const [index, setIndex] = useState(0);
  const filtered = useMemo(() => {
    const text = q.trim().toLowerCase();
    return text ? rows.filter((r) => [r.RegisterId, r.LicensePlateNumber, r.Driver, r.CitizenId, r.ExternalNumber].some((v) => String(v || '').toLowerCase().includes(text))) : rows;
  }, [rows, q]);
  const current = filtered[Math.min(index, filtered.length - 1)];
  return (
    <Modal title={title} subtitle={`${filtered.length} phiếu · nhấp đúp hoặc bấm Chọn`} size="lg" onClose={onClose}
      footer={(
        <>
          <button type="button" className="ui-btn" onClick={onClose}>Đóng</button>
          <button type="button" className="ui-btn ui-btn-primary" disabled={!current} onClick={() => onChoose(current)}><Icon name="check" size={16} />Chọn</button>
        </>
      )}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <SearchBox value={q} onChange={(v) => { setQ(v); setIndex(0); }} placeholder="Phiếu đăng tài, số xe, tài xế, mã thẻ, CCCD..." />
        <div className="ui-table-wrap" style={{ maxHeight: '55vh' }}>
          <table className="ui-table">
            <thead>
              <tr>
                <th>Phiếu đăng tài</th><th className="num">Số phiếu</th><th>Ngày đăng tài</th><th>Số xe</th><th>GPLX</th><th>CMND/CCCD</th>
                <th>Tài xế</th><th>ĐTDĐ</th><th>Loại phiếu</th><th>Loại hàng</th>{weighedIn && <th className="num">Cân vào (kg)</th>}<th>Trạng thái</th><th>Chờ</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && <tr><td colSpan={12} className="ui-empty">{empty}</td></tr>}
              {filtered.map((r, i) => (
                <tr key={r.RegisterId} className={`clickable ${current?.RegisterId === r.RegisterId ? 'selected' : ''}`}
                  onClick={() => setIndex(i)} onDoubleClick={() => onChoose(r)}>
                  <td className="ui-code">{r.RegisterId}</td>
                  <td className="num">{r.SeqNumber}</td>
                  <td>{fmtDateTime(r.RegisterDate)}</td>
                  <td><span className="plate">{r.LicensePlateNumber}</span></td>
                  <td>{r.OriginNumber || '—'}</td>
                  <td>{r.ExternalNumber || '—'}</td>
                  <td>{r.Driver}</td>
                  <td>{r.Phone || '—'}</td>
                  <td>{r.TypeName}</td>
                  <td className="wrap" style={{ maxWidth: 220 }}>{r.ItemName || '—'}</td>
                  {weighedIn && <td className="num">{fmtKg(r.W1_Weight)}</td>}
                  <td><StatusBadge code={r.Status} name={r.StatusName} /></td>
                  <td>{fmtDuration(weighedIn ? r.W1_EndDate : r.RegisterDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}

// Red / green light of the scale (ShowLight).
export function LightControl({ light, onLight }) {
  const color = light?.color;
  const failed = (light?.lights || []).filter((l) => !l.ok && !l.skipped);
  return (
    <div className="wi-light" title={failed.length ? failed.map((l) => `${l.name}: ${l.error}`).join('\n') : 'Đèn tín hiệu của cân'}>
      <span>Đèn</span>
      <button type="button" className={`wi-lamp red ${color === 'red' ? 'on' : ''}`} onClick={() => onLight('red')} aria-label="Bật đèn đỏ (xe dừng)" />
      <button type="button" className={`wi-lamp green ${color === 'green' ? 'on' : ''}`} onClick={() => onLight('green')} aria-label="Bật đèn xanh (xe đi)" />
      {failed.length > 0 && <Icon name="alert" size={14} className="wi-light-warn" />}
    </div>
  );
}
