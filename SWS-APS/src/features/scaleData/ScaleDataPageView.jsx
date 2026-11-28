// Layout of "Dữ liệu cầu cân": one card per scale (weight, devices, counters, data received).
import Icon from '../../components/icons';
import ScaleBoard from '../../components/ScaleBoard';
import { Loading, PageHeader } from '../../components/ui';
import { fmtDateTime, fmtKg } from '../../components/format';
import { FORMAT_TEXT, fmtAgo, fmtClock, ledStatus, lightStatus, scaleStatus } from './ScaleDataData';

const Badge = ({ tone, children, title }) => <span className={`ui-badge ui-tone-${tone}`} title={title}>{children}</span>;

function ScaleCard({ d, scales }) {
  const s = scaleStatus(d);
  const l = ledStatus(d.led);
  const li = lightStatus(d.light);
  return (
    <section className="ui-section sd-card">
      <ScaleBoard scales={scales.filter((x) => x.id === d.id)} scaleId={d.id} compact />

      <table className="sd-devices">
        <tbody>
          <tr>
            <th>Đầu cân</th>
            <td className="sd-addr">{d.id === 2 ? 'SWS_SCALE_TCPIP_2' : 'SWS_SCALE_TCPIP_1'}</td>
            <td><Badge tone={s.tone}>{s.text}</Badge></td>
          </tr>
          {d.error && <tr className="sd-error"><td colSpan={3}><Icon name="alert" size={14} />{d.error}</td></tr>}
          <tr>
            <th>Bảng LED</th>
            <td className="sd-addr">{d.led?.key || (d.id === 2 ? 'SWS_LED_2' : 'SWS_LED')}</td>
            <td><Badge tone={l.tone}>{l.text}</Badge></td>
          </tr>
          {d.led?.error && <tr className="sd-error"><td colSpan={3}><Icon name="alert" size={14} />{d.led.error}</td></tr>}
          {d.led?.lastSent !== null && d.led?.lastSent !== undefined && (
            <tr className="sd-note"><td colSpan={3}>Đang hiển thị <b>{fmtKg(d.led.lastSent)} kg</b> · {d.led.sentCount} lệnh <code>*[P10]…[!]</code></td></tr>
          )}
          <tr>
            <th>Đèn tín hiệu</th>
            <td className="sd-addr">{d.id === 2 ? 'SWS_LIGHT_FRONT_2 / BEHIND_2' : 'SWS_LIGHT_FRONT / BEHIND'}</td>
            <td><Badge tone={li.tone} title={li.text}>{li.text.length > 26 ? 'Lỗi điều khiển' : li.text}</Badge></td>
          </tr>
        </tbody>
      </table>

      <div className="sd-counters">
        <div><span>Khung hợp lệ</span><strong>{d.frames.toLocaleString('vi-VN')}</strong></div>
        <div><span>Không đọc được</span><strong className={d.invalid ? 'warn' : ''}>{d.invalid.toLocaleString('vi-VN')}</strong></div>
        <div><span>Kết nối lại</span><strong>{d.reconnects}</strong></div>
        <div><span>Dữ liệu cuối</span><strong>{fmtAgo(d.lastDataAgo)}</strong></div>
      </div>
      <p className="sd-meta">
        {d.connectedSince ? `Kết nối từ ${fmtDateTime(d.connectedSince)}` : 'Chưa kết nối'}
        {d.format ? ` · ${FORMAT_TEXT[d.format] || d.format}` : ''}
      </p>

      <div className="sd-log-head">Dữ liệu nhận ({d.log.length} lần gần nhất)</div>
      <div className="sd-log">
        {d.log.length === 0 ? <p className="ui-section-note">Chưa nhận được dữ liệu nào từ đầu cân.</p> : (
          <table>
            <thead><tr><th>Giờ</th><th>Dữ liệu thô</th><th className="num">Số cân (kg)</th></tr></thead>
            <tbody>
              {d.log.map((row, i) => (
                <tr key={`${row.at}-${i}`} className={row.value === null ? 'bad' : ''}>
                  <td>{fmtClock(row.at)}</td>
                  <td className="raw">{row.raw}</td>
                  <td className="num">{row.value === null ? 'không đọc được' : fmtKg(row.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

export default function ScaleDataPageView({ data, scales, paused, onTogglePause, busy, onReconnect }) {
  return (
    <div className="ui-page sd-page">
      <section className="ui-panel ui-panel-stack">
        <PageHeader
          title="Dữ liệu cầu cân"
          subtitle="Đầu cân, bảng LED và đèn tín hiệu của 2 cầu cân, cập nhật mỗi giây"
          actions={(
            <>
              <button type="button" className="ui-btn" onClick={onTogglePause}>
                <Icon name={paused ? 'refresh' : 'clock'} size={16} />{paused ? 'Tiếp tục cập nhật' : 'Tạm dừng nhật ký'}
              </button>
              <button type="button" className="ui-btn ui-btn-primary" onClick={onReconnect} disabled={busy}>
                <Icon name="refresh" size={16} className={busy ? 'spin' : ''} />Kết nối lại
              </button>
            </>
          )}
        />
        {!data ? <Loading /> : (
          <div className="sd-grid">
            {data.map((d) => <ScaleCard key={d.id} d={d} scales={scales} />)}
          </div>
        )}
      </section>
    </div>
  );
}
