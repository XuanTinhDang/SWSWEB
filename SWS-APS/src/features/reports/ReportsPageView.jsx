import Icon from '../../components/icons';
import { Field, Loading, PageHeader } from '../../components/ui';
import { fmtKg } from '../../components/format';
import ReportPrint from '../../components/ReportPrint';
import { REPORTS, cellText, paramsText, totalsOf, withGroups } from './ReportsData';

function ReportTable({ report, rows, registerTypes, print = false }) {
  const totals = totalsOf(report.columns, rows);
  const lines = withGroups(report, rows);
  const firstSum = report.columns.findIndex((c) => c.sum);
  return (
    <table className={print ? 'report-print-table' : 'ui-table report-table'}>
      <thead>
        <tr>
          <th className="num">#</th>
          {report.columns.map((c) => (
            <th key={c.key} className={`${c.kind === 'num' || c.kind === 'int' ? 'num' : ''} k-${c.kind}`} style={print && c.w ? { width: `${c.w}mm` } : undefined}>{c.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 && <tr><td colSpan={report.columns.length + 1} className="ui-empty">Không có dữ liệu trong khoảng thời gian này.</td></tr>}
        {(() => {
          let n = 0;
          return lines.map((line, i) => {
            if (line.group !== undefined) {
              return (
                <tr key={`g-${line.group}-${i}`} className="report-group">
                  <td colSpan={report.columns.length + 1}>Số xe: <span className="plate">{line.group}</span> · {line.count} phiếu</td>
                </tr>
              );
            }
            n += 1;
            const r = line.row;
            return (
              <tr key={`${r.RegisterId}-${r.ItemNo || ''}-${i}`} className={report.highlight?.(r) ? 'report-alert' : ''}>
                <td className="num report-index">{n}</td>
                {report.columns.map((c) => {
                  const text = cellText(c, r, registerTypes);
                  if (c.kind === 'plate' && !print) return <td key={c.key}><span className="plate">{text}</span></td>;
                  if (c.kind === 'bool') return <td key={c.key} className="report-bool">{r[c.key] ? '✓' : ''}</td>;
                  return (
                    <td key={c.key} className={`${c.kind === 'num' || c.kind === 'int' ? 'num' : c.kind === 'code' ? 'ui-code' : c.kind === 'wrap' ? 'wrap' : ''} k-${c.kind}`}
                      title={c.title ? r[c.title] || undefined : undefined}>{text}</td>
                  );
                })}
              </tr>
            );
          });
        })()}
      </tbody>
      {rows.length > 0 && (
        <tfoot>
          <tr>
            <td colSpan={firstSum >= 0 ? firstSum + 1 : report.columns.length + 1}>Tổng cộng: {rows.length} dòng</td>
            {firstSum >= 0 && report.columns.slice(firstSum).map((c) => <td key={c.key} className="num">{c.sum ? fmtKg(totals[c.key]) : ''}</td>)}
          </tr>
        </tfoot>
      )}
    </table>
  );
}

// Partner of "Xuất nhập hàng": typed, then chosen in the suggestions "CODE - Name".
function PartnerField({ params, partners, onPartner, disabled }) {
  return (
    <Field label="Khách hàng / nhà cung cấp" hint={!disabled && params.businessNo ? `Mã ${params.businessNo}` : ''}>
      <span className="report-input-clear">
        <input list="report-partners" value={disabled ? '' : params.partnerText} disabled={disabled} placeholder={disabled ? 'Chỉ dùng cho Xuất nhập hàng' : 'Gõ mã hoặc tên (từ 2 ký tự)'}
          onChange={(e) => onPartner(e.target.value)} autoComplete="off" />
        {!disabled && params.partnerText && <button type="button" onClick={() => onPartner('')} aria-label="Xóa khách hàng"><Icon name="x" size={14} /></button>}
      </span>
      <datalist id="report-partners">{partners.map((p) => <option key={p.Code} value={`${p.Code} - ${p.Name}`} />)}</datalist>
    </Field>
  );
}

export default function ReportsPageView({ params, onChange, onPartner, partners, onType, trucks, registerTypes, user, result, loading, error, onRun, onPrint, onExport }) {
  const report = REPORTS[params.type];
  const err = (field) => (error?.field === field ? 'has-error' : '');
  const enter = (e) => { if (e.key === 'Enter') { e.preventDefault(); onRun(); } };
  const shown = result?.report.type === params.type ? result : null;

  return (
    <div className="ui-page">
      <section className="ui-panel ui-panel-stack report-page">
        <PageHeader title="Báo cáo" subtitle="Báo cáo cân xe theo khoảng thời gian (thủ tục usp_SWS_Report, như phần mềm cân)"
          actions={(
            <>
              <button type="button" className="ui-btn" onClick={onExport} disabled={!shown?.rows.length}><Icon name="download" size={16} />Xuất Excel</button>
              <button type="button" className="ui-btn" onClick={onPrint} disabled={!shown?.rows.length}><Icon name="printer" size={16} />In báo cáo</button>
            </>
          )} />

        <div className="report-layout">
          <aside className="ui-section report-params" aria-label="Tham số báo cáo">
            <h2 className="ui-section-title">Chọn báo cáo</h2>
            <div className="report-types" role="radiogroup" aria-label="Chọn báo cáo">
              {REPORTS.map((r) => (
                <button key={r.type} type="button" role="radio" aria-checked={params.type === r.type}
                  className={params.type === r.type ? 'active' : ''} onClick={() => onType(r.type)} title={r.hint}>
                  <span className="report-type-dot" />{r.name}
                </button>
              ))}
            </div>
            <h2 className="ui-section-title">Tham số báo cáo</h2>
            <Field label="Bắt đầu" required className={err('from')}>
              <input type="datetime-local" value={params.from} onChange={(e) => onChange({ from: e.target.value })} onKeyDown={enter} />
            </Field>
            <Field label="Kết thúc" required className={err('to')}>
              <input type="datetime-local" value={params.to} min={params.from} onChange={(e) => onChange({ to: e.target.value })} onKeyDown={enter} />
            </Field>
            <Field label="Số xe" required={report.needsTruck} className={err('truckNo')} hint={report.needsTruck ? 'Bắt buộc cho báo cáo này' : ''}>
              <span className="report-input-clear">
                <input list="report-trucks" value={params.truckNo} onChange={(e) => onChange({ truckNo: e.target.value.toUpperCase() })} onKeyDown={enter}
                  placeholder="Tất cả xe" autoComplete="off" maxLength={20} />
                {params.truckNo && <button type="button" onClick={() => onChange({ truckNo: '' })} aria-label="Xóa số xe"><Icon name="x" size={14} /></button>}
              </span>
              <datalist id="report-trucks">{trucks.slice(0, 3000).map((t) => <option key={t} value={t} />)}</datalist>
            </Field>
            <PartnerField params={params} partners={partners} onPartner={onPartner} disabled={!report.partner} />
            <div className="report-run-bar">
              <button type="button" className="ui-btn ui-btn-primary report-run" onClick={onRun} disabled={loading}>
                <Icon name="refresh" size={16} className={loading ? 'spin' : ''} />{loading ? 'Đang lấy dữ liệu...' : 'Lấy dữ liệu'}
              </button>
            </div>
          </aside>

          <section className="ui-section report-result" aria-label="Kết quả báo cáo">
            <div className="report-result-head">
              <div>
                <h2 className="ui-section-title">{report.name}</h2>
                <p className="ui-section-note">{shown ? `${paramsText(shown)} · ${shown.rows.length} dòng` : report.hint}</p>
              </div>
              {report.highlight && <span className="report-legend"><i />{params.type === 3 ? 'Quá tải trên 500 kg' : 'Tải trọng không tải lệch hơn 20 kg'}</span>}
            </div>
            {error && !error.field && <div className="ui-alert ui-tone-danger"><Icon name="alert" size={16} />{error.message}</div>}
            {loading && !shown ? <Loading /> : !shown ? (
              <p className="ui-section-note report-empty">
                {report.needsTruck ? 'Nhập số xe cần kiểm tra rồi bấm "Lấy dữ liệu".' : 'Chọn tham số rồi bấm "Lấy dữ liệu".'}
              </p>
            ) : (
              <div className={`ui-table-wrap report-table-wrap ${loading ? 'is-loading' : ''}`}>
                <ReportTable report={shown.report} rows={shown.rows} registerTypes={registerTypes} />
              </div>
            )}
          </section>
        </div>
      </section>

      {/* Printed by "In báo cáo" (only this part is printed, A4 landscape). */}
      {shown && (
        <ReportPrint title={`BÁO CÁO ${shown.report.name.toUpperCase()}`} subtitle={paramsText(shown)} user={user}>
          <ReportTable report={shown.report} rows={shown.rows} registerTypes={registerTypes} print />
        </ReportPrint>
      )}
    </div>
  );
}
