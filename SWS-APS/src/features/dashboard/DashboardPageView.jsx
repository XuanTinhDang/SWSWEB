import Icon from '../../components/icons';
import ScaleBoard from '../../components/ScaleBoard';
import { Loading, PageHeader, StatCard, StatusBadge } from '../../components/ui';
import { fmtDateTime, fmtDuration, fmtKg, fmtTime, fmtTon } from '../../components/format';
import { CHART_TITLE, RANGE_PRESETS, axisStep, chartMax, presetOf, rangeLabel } from './DashboardData';

// Weighings in / out per hour (one day), per day (up to two months) or per month.
function WeighChart({ chart, label }) {
  const { unit, buckets } = chart;
  const max = chartMax(buckets);
  const step = axisStep(unit, buckets.length);
  const columns = { gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))`, gap: buckets.length > 40 ? 1 : 3 };
  return (
    <>
      <div className="hour-chart" style={columns} role="img" aria-label={`${CHART_TITLE[unit]} ${label}`}>
        {buckets.map((b) => (
          <div key={b.key} className="hour-col" data-tip={`${b.label}: ${b.in} vào · ${b.out} ra`}>
            <i className="in" style={{ height: `${(b.in / max) * 100}%` }} />
            <i className="out" style={{ height: `${(b.out / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="hour-axis" style={columns}>{buckets.map((b, i) => <span key={b.key}>{i % step === 0 ? (unit === 'hour' ? b.key : b.label) : ''}</span>)}</div>
    </>
  );
}

// "Từ ngày / Đến ngày" and the quick choices.
function RangeFilter({ range, onRange, onPreset, loading }) {
  const active = presetOf(range);
  return (
    <div className="dash-range" role="group" aria-label="Khoảng ngày">
      <div className="dash-presets">
        {RANGE_PRESETS.map((p) => (
          <button key={p.key} type="button" className={active === p.key ? 'active' : ''} onClick={() => onPreset(p.range())}>{p.label}</button>
        ))}
      </div>
      <label>Từ ngày<input type="date" value={range.from} max={range.to || undefined} onChange={(e) => onRange({ from: e.target.value })} /></label>
      <label>Đến ngày<input type="date" value={range.to} min={range.from || undefined} onChange={(e) => onRange({ to: e.target.value })} /></label>
      {loading && <Icon name="refresh" size={15} className="spin dash-range-busy" />}
    </div>
  );
}

export default function DashboardPageView({ data, error, loading, updatedAt, scales, range, onRange, onPreset, onRefresh }) {
  const label = rangeLabel(data?.range || range);
  return (
    <div className="ui-page ui-page-scroll">
      <section className="ui-panel ui-panel-stack">
        <PageHeader title="Tổng quan trạm cân"
          subtitle={updatedAt ? `Số liệu ${label} · cập nhật lúc ${fmtTime(updatedAt)} · tự làm mới mỗi 30 giây` : 'Đang tải...'}
          actions={(
            <>
              <RangeFilter range={range} onRange={onRange} onPreset={onPreset} loading={loading} />
              <button type="button" className="ui-btn" onClick={onRefresh}><Icon name="refresh" size={16} />Làm mới</button>
            </>
          )} />

        {error && <div className="ui-alert ui-tone-danger"><Icon name="alert" size={16} />{error}</div>}
        {data?.truncated && (
          <div className="ui-alert ui-tone-warning"><Icon name="alert" size={16} />Khoảng ngày có quá nhiều phiếu: số liệu chỉ tính 20.000 phiếu, hãy chọn khoảng ngắn hơn.</div>
        )}
        {!data ? <Loading /> : (
          <>
            <div className="ui-stats-grid">
              <StatCard icon="register" tone="info" label="Chờ cân vào (hiện tại)" value={data.waitingIn} hint={`${data.registered} phiếu đăng tài ${label}`} />
              <StatCard icon="truck" tone="warning" label="Xe đang trong nhà máy" value={data.inPlant} hint="Hiện tại: đã cân vào, chờ cân ra" />
              <StatCard icon="check" tone="success" label={`Hoàn tất ${label}`} value={data.done} hint={data.cancelled ? `${data.cancelled} phiếu hủy` : 'Không có phiếu hủy'} />
              <StatCard icon="weight" tone="violet" label={`Khối lượng hàng ${label}`} value={fmtTon(data.net)} hint={`${fmtKg(data.net)} kg`} />
            </div>

            <div className="dash-scales">
              {scales.map((s) => <ScaleBoard key={s.id} scales={[s]} scaleId={s.id} compact />)}
            </div>

            <div className="dash-grid">
              <div className="ui-section">
                <div className="ui-section-head">
                  <h2 className="ui-section-title">{CHART_TITLE[data.chart.unit]} ({label})</h2>
                  <div className="legend">
                    <span><i style={{ background: 'var(--ui-primary-soft)' }} />Cân vào</span>
                    <span><i style={{ background: 'var(--ui-primary)' }} />Cân ra</span>
                  </div>
                </div>
                <WeighChart chart={data.chart} label={label} />
              </div>
              <div className="ui-section">
                <div className="ui-section-head"><h2 className="ui-section-title">Khối lượng theo loại phiếu ({label})</h2></div>
                {data.byType.length === 0 ? <p className="ui-section-note">Không có xe hoàn tất {label}.</p> : (
                  <div className="type-bars">
                    {data.byType.map((t) => (
                      <div key={t.name} className="type-bar-row">
                        <span title={t.name} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</span>
                        <span className="track"><i style={{ width: `${(t.net / Math.max(1, data.byType[0].net)) * 100}%` }} /></span>
                        <b>{fmtTon(t.net)} · {t.trucks} xe</b>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="dash-grid">
              <div className="ui-section">
                <div className="ui-section-head">
                  <h2 className="ui-section-title">Xe chưa hoàn tất (hiện tại)</h2>
                  <a className="ui-btn ui-btn-sm" href="#/weigh-out">Đến cân xe ra</a>
                </div>
                <div className="ui-table-wrap" style={{ maxHeight: 360 }}>
                  <table className="ui-table">
                    <thead><tr><th>Biển số</th><th>Tài xế</th><th>Loại phiếu</th><th>Trạng thái</th><th>Thời gian chờ</th></tr></thead>
                    <tbody>
                      {data.pending.length === 0 && <tr><td colSpan={5} className="ui-empty">Không có xe đang chờ.</td></tr>}
                      {data.pending.map((r) => (
                        <tr key={r.RegisterId}>
                          <td><span className="plate">{r.LicensePlateNumber}</span></td>
                          <td>{r.Driver}</td>
                          <td>{r.TypeName}</td>
                          <td><StatusBadge code={r.Status} name={r.StatusName} /></td>
                          <td>{fmtDuration(r.W1_EndDate || r.RegisterDate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="ui-section">
                <div className="ui-section-head"><h2 className="ui-section-title">Hoạt động gần đây ({label})</h2></div>
                <div className="ui-table-wrap" style={{ maxHeight: 360 }}>
                  <table className="ui-table">
                    <thead><tr><th>Biển số</th><th>Trạng thái</th><th className="num">KL hàng (kg)</th><th>Cập nhật</th></tr></thead>
                    <tbody>
                      {data.recent.length === 0 && <tr><td colSpan={4} className="ui-empty">Không có hoạt động {label}.</td></tr>}
                      {data.recent.map((r) => (
                        <tr key={r.RegisterId}>
                          <td><span className="plate">{r.LicensePlateNumber}</span></td>
                          <td><StatusBadge code={r.Status} name={r.StatusName} /></td>
                          <td className="num">{fmtKg(r.NetWeight)}</td>
                          <td>{fmtDateTime(r.W2_EndDate || r.W1_EndDate || r.RegisterDate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
