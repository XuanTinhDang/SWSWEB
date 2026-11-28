// "Danh sách cân xe" (frmSWS_ListReportWeight): filters, summary, grid of the weighings (the columns of the desktop
// grouped so the whole row is readable), and for the row chosen the steps of the truck, its goods and its pictures.
// The Excel file keeps the columns of the desktop one by one.
import Icon from '../../components/icons';
import TicketPrint from '../../components/TicketPrint';
import { ApiImage, PhotoViewer } from '../../components/CameraViews';
import { Field, Loading, PageHeader, StatusBadge } from '../../components/ui';
import { fmtKg } from '../../components/format';
import { useEffect, useState } from 'react';
import { PICTURE_SLOTS, fmtShortTime, fmtSpan, fmtStepDate, lineWeight, netOf, operatorOf, stepTimings } from './TicketReportData';

// Weight, time and weigher of one weighing (cân vào / cân ra) in one cell.
function WeighCell({ row, stage }) {
  const weight = Number(row[`W${stage}_Weight`]);
  if (!(weight > 0)) return <td className="wl-weigh empty"><span>Chưa cân</span></td>;
  return (
    <td className="wl-weigh">
      <b>{fmtKg(weight)}</b>
      <small title={operatorOf(row, stage)}>{fmtShortTime(row[`W${stage}_StartDate`])}{operatorOf(row, stage) && <span className="wl-op"> · {operatorOf(row, stage)}</span>}</small>
    </td>
  );
}

function Row({ r, index, selected, onSelect, onPrint }) {
  const net = netOf(r);
  return (
    <tr className={`clickable ${selected ? 'selected' : ''} ${Number(r.Status) === 30 ? 'wl-cancelled' : ''}`}
      onClick={() => onSelect(r)} onDoubleClick={() => onPrint(r)} title="Nhấp đúp để in phiếu cân">
      <td className="num wl-index">{index + 1}</td>
      <td className="wl-ticket"><b>{r.VTNumber || '—'}</b><small>{r.RegisterId}</small></td>
      <td className="wl-truck"><span className="plate">{r.LicensePlateNumber}</span><small title={r.Driver}>{r.Driver || '—'}</small></td>
      <WeighCell row={r} stage={1} />
      <WeighCell row={r} stage={2} />
      <td className="wl-net">
        {net !== null ? <b>{fmtKg(net)}</b> : <span className="wl-dash">—</span>}
        {Number(r.QTare) > 0 && <small>bì {fmtKg(r.QTare)}</small>}
      </td>
      <td className="wl-state"><StatusBadge code={r.Status} name={r.StatusName} /><small title={r.TypeName}>{r.TypeName || '—'}</small></td>
      <td className="wl-note wl-col-note" title={r.Description || ''}>{r.Description || ''}</td>
    </tr>
  );
}

function Stat({ label, value, tone = '', hint }) {
  return (
    <div className={`wl-stat ${tone}`}>
      <span>{label}</span>
      <b>{value}</b>
      {hint && <small>{hint}</small>}
    </div>
  );
}

const two = (n) => String(n).padStart(2, '0');
const dateOf = (v) => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };
const dayText = (d) => `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`;
// "08:09" (with the day when it is not the day of the first step).
function stepTime(value, firstDay) {
  const d = dateOf(value);
  if (!d) return '';
  const time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  return firstDay && dayText(d) !== firstDay ? `${two(d.getDate())}/${two(d.getMonth() + 1)} ${time}` : time;
}

// Steps of the truck in a row: name, start time and duration; the waiting time on the line to the next step.
// Exact times and the user are in the tooltip.
function Steps({ timings, firstDay }) {
  return (
    <ol className="wl-hsteps">
      {timings.items.map((s, i) => {
        const next = timings.items[i + 1];
        const state = s.done ? 'done' : s.running ? 'running' : '';
        const tip = s.started ? `${s.name}: ${fmtStepDate(s.start)} → ${fmtStepDate(s.end) || 'chưa xong'}${s.user ? ` · ${s.user}` : ''}` : `${s.name}: chưa thực hiện`;
        const showDuration = s.duration !== null && (s.running || s.duration >= 1);
        return (
          <li key={s.key} className={state} title={tip}>
            <div className="wl-hstep-row">
              <span className="wl-step-dot">{s.done ? <Icon name="check" size={11} strokeWidth={3} /> : s.running ? <i /> : null}</span>
              <b>{s.name}</b>
              <span className="wl-hstep-line" aria-hidden="true">
                {next?.wait > 0 && <small>chờ {fmtSpan(next.wait)}</small>}
              </span>
            </div>
            <span className="wl-hstep-info">
              {s.started ? (
                <>
                  {stepTime(s.start, firstDay)}
                  {showDuration && <> · <strong className={s.running ? 'running' : ''}>{s.running ? 'đang làm ' : ''}{fmtSpan(s.duration)}</strong></>}
                </>
              ) : 'Chưa thực hiện'}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// StepProgressBar of the desktop, under the grid: Đăng tài -> Cân lần 1 -> Kho -> Cân lần 2 of the row chosen, with the
// time of each step, the waiting times and the totals. A process still going on is counted up to now.
function ProgressBar({ selected, detail }) {
  const current = selected && detail?.registerId === selected.RegisterId ? detail : null;
  const [now, setNow] = useState(() => new Date());
  const timings = current?.steps ? stepTimings(current.steps, { status: selected.Status, now }) : null;
  const ticking = Boolean(timings?.open && timings.items.some((s) => s.started));
  useEffect(() => {
    if (!ticking) return undefined;
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, [ticking]);
  if (!selected) return null;
  const first = timings?.items.find((s) => s.started);
  const firstDay = first ? dayText(dateOf(first.start)) : '';
  return (
    <div className="wl-progress" aria-label="Tiến trình">
      <div className="wl-progress-head">
        <b>Tiến trình</b>
        {firstDay && <span>{firstDay}</span>}
        {timings && (
          <span className="wl-progress-totals">
            {Number(selected.Status) === 30 && !timings.finished && <span className="wl-cancel-note">Phiếu đã hủy</span>}
            {timings.total !== null && (timings.finished || timings.open) && (
              <span title="Từ lúc đăng tài đến khi cân lần 2 xong">{timings.finished ? 'Tổng' : 'Đã qua'} <strong>{fmtSpan(timings.total)}</strong></span>
            )}
            {timings.inPlant !== null && (
              <span title="Từ lúc bắt đầu cân lần 1 đến khi cân lần 2 xong">Trong nhà máy <strong>{fmtSpan(timings.inPlant)}</strong></span>
            )}
          </span>
        )}
      </div>
      {!current || (current.loading && !current.steps) ? <p className="wl-muted wl-progress-empty">Đang tải tiến trình...</p>
        : current.error ? <p className="wl-progress-empty">{current.error}</p>
          : <Steps timings={timings} firstDay={firstDay} />}
    </div>
  );
}

// Pictures of one weighing at a time (Cân vào / Cân ra): the front camera large, behind and overview below.
// Pictures are shown whole (not cropped); a click opens them full size.
function Pictures({ registerId, pictures, onPhoto }) {
  const has = (stage) => PICTURE_SLOTS.some((s) => s.field.startsWith(`W${stage}`) && pictures.some((p) => p.field === s.field));
  const [stage, setStage] = useState(() => (has(2) ? 2 : 1));
  useEffect(() => { setStage(has(2) ? 2 : 1); }, [registerId, pictures.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const slots = PICTURE_SLOTS.filter((s) => s.field.startsWith(`W${stage}`));
  const count = (st) => PICTURE_SLOTS.filter((s) => s.field.startsWith(`W${st}`) && pictures.some((p) => p.field === s.field)).length;
  return (
    <section>
      <div className="wl-pic-head">
        <h3 className="wl-subtitle">Hình ảnh</h3>
        <div className="wl-pic-tabs" role="tablist">
          {[1, 2].map((st) => (
            <button key={st} type="button" role="tab" aria-selected={stage === st} className={stage === st ? 'active' : ''} onClick={() => setStage(st)}>
              {st === 1 ? 'Cân vào' : 'Cân ra'} <span>{count(st)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="wl-pics">
        {slots.map((slot, i) => {
          const picture = pictures.find((p) => p.field === slot.field);
          const label = slot.label.split(' · ')[1];
          return (
            <figure key={slot.field} className={i === 0 ? 'main' : ''}>
              {picture
                ? <ApiImage path={picture.url} alt={slot.label} title={`${registerId} · ${slot.label}`} onOpen={onPhoto} />
                : <div className="photo-empty"><Icon name="camera" size={i === 0 ? 22 : 16} strokeWidth={1.4} /><span>Không có ảnh</span></div>}
              <figcaption>{label}</figcaption>
            </figure>
          );
        })}
      </div>
    </section>
  );
}

function DetailPanel({ selected, detail, onPrint, onPhoto, onClose }) {
  const current = detail?.registerId === selected?.RegisterId ? detail : null;
  const lines = current?.lines || [];
  const pictures = current?.pictures || [];
  return (
    <aside className="ui-section wl-detail" aria-label="Chi tiết phiếu cân">
      <div className="wl-detail-head">
        {selected ? (
          <div>
            <h2><span className="plate">{selected.LicensePlateNumber}</span><span>{selected.VTNumber}</span></h2>
            <p>{selected.RegisterId} · {selected.TypeName}</p>
            <p>{selected.Driver}</p>
            {selected.Description && <p className="wl-detail-note">Ghi chú: {selected.Description}</p>}
          </div>
        ) : <p className="ui-section-note">Chọn một phiếu để xem chi tiết.</p>}
        <div className="wl-detail-actions">
          {selected && (
            <button type="button" className="ui-btn ui-btn-sm" onClick={() => onPrint(selected)} disabled={!(Number(selected.W2_Weight) > 0)}
              title={Number(selected.W2_Weight) > 0 ? 'In phiếu cân' : 'Phiếu chưa cân ra'}><Icon name="printer" size={14} />In</button>
          )}
          <button type="button" className="ui-btn ui-btn-sm wl-icon-btn" onClick={onClose} title="Ẩn khung chi tiết" aria-label="Ẩn khung chi tiết"><Icon name="x" size={14} /></button>
        </div>
      </div>
      {selected && (
        <div className="wl-detail-body">
          {current?.error && <div className="ui-alert ui-tone-danger"><Icon name="alert" size={15} />{current.error}</div>}
          {!current || (current.loading && !current.steps) ? <Loading /> : (
            <>
              <section>
                <h3 className="wl-subtitle">Hàng hóa <span>{lines.length}</span></h3>
                {lines.length === 0 ? <p className="wl-muted wl-empty">Không có dòng hàng.</p> : (
                  <ul className="wl-goods">
                    {lines.map((l, i) => (
                      <li key={`${l.ItemNo}-${i}`}>
                        <div className="wl-goods-top">
                          <b title={l.ItemName}>{l.ItemName || l.ItemNo}</b>
                          <strong>{fmtKg(lineWeight(l, lines))} <small>kg</small></strong>
                        </div>
                        <span className="ui-code">{l.ItemNo}</span>
                        {l.BusinessName && <span className="wl-partner" title={l.BusinessName}>{l.BusinessName}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <Pictures registerId={selected.RegisterId} pictures={pictures} onPhoto={onPhoto} />
            </>
          )}
        </div>
      )}
    </aside>
  );
}

export default function TicketReportPageView(props) {
  const { statuses, filters, onFilters, onResetFilters, rows, loading, error, totals, selected, onSelect, detail, panelOpen, onPanel } = props;
  return (
    <div className="ui-page">
      <section className="ui-panel">
        <PageHeader
          title="Danh sách cân xe"
          subtitle="Phiếu cân theo ngày đăng tài · nhấp một phiếu để xem tiến trình, hàng hóa, hình ảnh · nhấp đúp để in"
          actions={(
            <>
              <button type="button" className="ui-btn" onClick={props.onReload}><Icon name="refresh" size={16} className={loading ? 'spin' : ''} />Làm mới</button>
              <button type="button" className="ui-btn" onClick={() => props.onPrint()} disabled={!selected}><Icon name="printer" size={16} />In phiếu</button>
              <button type="button" className="ui-btn ui-btn-primary" onClick={props.onExport} disabled={!rows.length}><Icon name="download" size={16} />Xuất Excel</button>
            </>
          )}
          toolbar={(
            <div className="wl-filters">
              <Field label="Từ ngày"><input type="date" value={filters.from} max={filters.to} onChange={(e) => onFilters({ from: e.target.value })} /></Field>
              <Field label="Đến ngày"><input type="date" value={filters.to} min={filters.from} onChange={(e) => onFilters({ to: e.target.value })} /></Field>
              <Field label="Trạng thái">
                <select value={filters.status} onChange={(e) => onFilters({ status: e.target.value })}>
                  <option value="">Tất cả</option>
                  {statuses.map((s) => <option key={s.Code} value={s.Code}>{s.Name}</option>)}
                </select>
              </Field>
              <Field label="Số đăng tài"><input value={filters.registerId} onChange={(e) => onFilters({ registerId: e.target.value })} placeholder="Tất cả" maxLength={20} /></Field>
              <Field label="Biển số xe"><input value={filters.plate} onChange={(e) => onFilters({ plate: e.target.value.toUpperCase() })} placeholder="Tất cả" maxLength={20} /></Field>
              <button type="button" className="ui-btn wl-reset" onClick={onResetFilters} title="Tháng này, mọi trạng thái"><Icon name="x" size={14} />Bỏ lọc</button>
            </div>
          )}
        />
        <div className={`wl-layout ${panelOpen ? '' : 'no-panel'}`}>
          <section className="ui-section wl-list" aria-label="Danh sách cân xe">
            <div className="wl-stats">
              <Stat label="Tổng phiếu" value={totals.count} />
              <Stat label="Đã cân ra" value={totals.weighedOut} tone="green" />
              <Stat label="Đang chờ" value={totals.waiting} tone="amber" hint="chờ cân vào / ra" />
              <Stat label="Đã hủy" value={totals.cancelled} tone="red" />
              <Stat label="Tổng trọng lượng hàng" value={`${fmtKg(totals.net)} kg`} tone="blue" />
              {!panelOpen && (
                <button type="button" className="ui-btn ui-btn-sm wl-show-panel" onClick={() => onPanel(true)}><Icon name="eye" size={14} />Hiện chi tiết</button>
              )}
            </div>
            {error && <div className="ui-alert ui-tone-danger"><Icon name="alert" size={16} />{error}</div>}
            {loading && !rows.length ? <Loading /> : (
              <div className={`ui-table-wrap wl-table-wrap ${loading ? 'is-loading' : ''}`}>
                <table className="ui-table wl-table">
                  <colgroup>
                    <col className="c-index" /><col className="c-ticket" /><col className="c-truck" />
                    <col className="c-weigh" /><col className="c-weigh" /><col className="c-net" /><col className="c-status" /><col className="wl-col-note" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th className="num">#</th><th>Phiếu cân</th><th>Xe / tài xế</th>
                      <th className="num">Cân vào (kg)</th><th className="num">Cân ra (kg)</th><th className="num">Hàng (kg)</th>
                      <th>Trạng thái / loại</th><th className="wl-col-note">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 && <tr><td colSpan={8} className="ui-empty">Không có phiếu cân trong khoảng thời gian này.</td></tr>}
                    {rows.map((r, i) => (
                      <Row key={`${r.RegisterId}-${r.VTNo}`} r={r} index={i} selected={selected?.RegisterId === r.RegisterId}
                        onSelect={(row) => { onSelect(row); }} onPrint={props.onPrint} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <ProgressBar selected={selected} detail={detail} />
          </section>
          {panelOpen && <DetailPanel selected={selected} detail={detail} onPrint={props.onPrint} onPhoto={props.onPhoto} onClose={() => onPanel(false)} />}
        </div>
      </section>
      {props.printRow && <TicketPrint row={props.printRow} onClose={props.onClosePrint} />}
      <PhotoViewer photo={props.photo} onClose={() => props.onPhoto(null)} />
    </div>
  );
}
