import Icon from '../../components/icons';
import { Field, Loading, PageHeader } from '../../components/ui';
import ReportPrint from '../../components/ReportPrint';
import { cellText, isNumeric, paramsText, quickRanges } from './AnalysisData';

const cellClass = (c, row) => {
  const v = Number(row[c.key]);
  if (c.kind === 'signed' || (c.kind === 'pct' && c.signed)) return `num ${v < 0 ? 'an-neg' : v > 0 ? 'an-pos' : ''}`;
  if (isNumeric(c)) return 'num';
  if (c.kind === 'code') return 'ui-code';
  if (c.kind === 'wrap') return 'wrap';
  if (c.kind === 'wide') return 'wrap an-wide';
  return '';
};

// Table of a report: the columns sent by the API, its footer, heat shading of the columns marked heat.
function AnalysisTable({ result, print = false }) {
  const { columns, rows, footer } = result;
  const heatColumns = columns.filter((c) => c.heat);
  const heatMax = Math.max(1, ...rows.flatMap((r) => heatColumns.map((c) => Number(r[c.key]) || 0)));
  const firstFoot = columns.findIndex((c) => footer && footer[c.key] !== undefined && footer[c.key] !== null);
  const footLabel = footer?._label || `Tổng cộng: ${rows.length} dòng`;
  return (
    <table className={print ? 'report-print-table' : 'ui-table report-table an-table'}>
      <thead>
        <tr>
          <th className="num">#</th>
          {columns.map((c) => (
            <th key={c.key} className={`${isNumeric(c) ? 'num' : ''} k-${c.kind}`} style={print && c.w ? { width: `${c.w}mm` } : undefined}>{c.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 && <tr><td colSpan={columns.length + 1} className="ui-empty">Không có dữ liệu phù hợp.</td></tr>}
        {rows.map((r, i) => (
          <tr key={i} className={r._alert ? 'report-alert' : ''}>
            <td className="num report-index">{i + 1}</td>
            {columns.map((c) => {
              const text = cellText(c, r);
              if (c.kind === 'plate' && !print && text !== '—') return <td key={c.key}><span className="plate">{text}</span></td>;
              if (c.kind === 'bool') return <td key={c.key} className="report-bool">{r[c.key] ? '✓' : ''}</td>;
              const heat = c.heat && !print && r[c.key] !== null && r[c.key] !== undefined ? { '--heat': (Number(r[c.key]) || 0) / heatMax } : undefined;
              return <td key={c.key} className={`${cellClass(c, r)} k-${c.kind} ${heat ? 'an-heat' : ''}`} style={heat}>{text}</td>;
            })}
          </tr>
        ))}
      </tbody>
      {rows.length > 0 && (
        <tfoot>
          <tr>
            <td colSpan={firstFoot >= 0 ? firstFoot + 1 : columns.length + 1}>{footLabel}</td>
            {firstFoot >= 0 && columns.slice(firstFoot).map((c) => (
              <td key={c.key} className={isNumeric(c) ? 'num' : ''}>{footer[c.key] === undefined ? '' : cellText(c, footer).replace(/^—$/, '')}</td>
            ))}
          </tr>
        </tfoot>
      )}
    </table>
  );
}

function PartnerField({ params, partners, onPartner }) {
  return (
    <Field label="Khách hàng / nhà cung cấp" hint={params.businessNo ? `Mã ${params.businessNo}` : 'Để trống: tất cả'}>
      <span className="report-input-clear">
        <input list="analysis-partners" value={params.partnerText} placeholder="Gõ mã hoặc tên (từ 2 ký tự)"
          onChange={(e) => onPartner(e.target.value)} autoComplete="off" />
        {params.partnerText && <button type="button" onClick={() => onPartner('')} aria-label="Xóa khách hàng"><Icon name="x" size={14} /></button>}
      </span>
      <datalist id="analysis-partners">{partners.map((p) => <option key={p.Code} value={`${p.Code} - ${p.Name}`} />)}</datalist>
    </Field>
  );
}

export default function AnalysisPageView({ report, params, onChange, onPartner, partners, trucks, user, result, loading, error, onRun, onPrint, onExport }) {
  const err = (field) => (error?.field === field ? 'has-error' : '');
  const enter = (e) => { if (e.key === 'Enter') { e.preventDefault(); onRun(); } };
  const hasRows = Boolean(result?.rows.length);

  return (
    <div className="ui-page">
      <section className="ui-panel ui-panel-stack report-page">
        <PageHeader title={report.name} subtitle={report.hint}
          actions={(
            <>
              <button type="button" className="ui-btn" onClick={onExport} disabled={!hasRows}><Icon name="download" size={16} />Xuất Excel</button>
              <button type="button" className="ui-btn" onClick={onPrint} disabled={!hasRows}><Icon name="printer" size={16} />In báo cáo</button>
            </>
          )} />

        <div className="report-layout">
          <aside className="ui-section report-params" aria-label="Tham số báo cáo">
            {report.groups && report.groups.length > 1 && (
              <>
                <h2 className="ui-section-title">Cách xem</h2>
                <div className="report-types" role="radiogroup" aria-label="Cách xem">
                  {report.groups.map((g) => (
                    <button key={g.value} type="button" role="radio" aria-checked={params.group === g.value}
                      className={params.group === g.value ? 'active' : ''} onClick={() => onChange({ group: g.value }, true)}>
                      <span className="report-type-dot" />{g.label}
                    </button>
                  ))}
                </div>
              </>
            )}
            <h2 className="ui-section-title">Tham số báo cáo</h2>
            {report.noRange ? (
              <p className="ui-section-note an-now">Tính đến thời điểm bấm "Lấy dữ liệu", phiếu đăng tài trong 60 ngày gần nhất.</p>
            ) : (
              <>
                <div className="an-quick" aria-label="Chọn nhanh khoảng thời gian">
                  {quickRanges().map((q) => (
                    <button key={q.label} type="button" className={`an-chip ${params.from === q.from && params.to === q.to ? 'active' : ''}`}
                      onClick={() => onChange({ from: q.from, to: q.to }, true)}>{q.label}</button>
                  ))}
                </div>
                <Field label="Bắt đầu" required className={err('from')}>
                  <input type="datetime-local" value={params.from} onChange={(e) => onChange({ from: e.target.value })} onKeyDown={enter} />
                </Field>
                <Field label="Kết thúc" required className={err('to')}>
                  <input type="datetime-local" value={params.to} min={params.from} onChange={(e) => onChange({ to: e.target.value })} onKeyDown={enter} />
                </Field>
              </>
            )}
            {report.threshold && (
              <Field label={report.threshold.label} hint={result?.threshold !== undefined && params.threshold === '' ? `Mặc định: ${result.threshold}` : ''}>
                <input type="number" min="0" step={report.threshold.step} value={params.threshold} onKeyDown={enter}
                  placeholder={result?.threshold !== undefined && result?.threshold !== null ? String(result.threshold) : 'Mặc định'}
                  onChange={(e) => onChange({ threshold: e.target.value })} />
              </Field>
            )}
            <Field label="Số xe">
              <span className="report-input-clear">
                <input list="analysis-trucks" value={params.truckNo} onChange={(e) => onChange({ truckNo: e.target.value.toUpperCase() })} onKeyDown={enter}
                  placeholder="Tất cả xe" autoComplete="off" maxLength={20} />
                {params.truckNo && <button type="button" onClick={() => onChange({ truckNo: '' })} aria-label="Xóa số xe"><Icon name="x" size={14} /></button>}
              </span>
              <datalist id="analysis-trucks">{trucks.slice(0, 3000).map((t) => <option key={t} value={t} />)}</datalist>
            </Field>
            {report.partner && <PartnerField params={params} partners={partners} onPartner={onPartner} />}
            <div className="report-run-bar">
              <button type="button" className="ui-btn ui-btn-primary report-run" onClick={onRun} disabled={loading}>
                <Icon name="refresh" size={16} className={loading ? 'spin' : ''} />{loading ? 'Đang lấy dữ liệu...' : 'Lấy dữ liệu'}
              </button>
            </div>
          </aside>

          <section className="ui-section report-result" aria-label="Kết quả báo cáo">
            <div className="report-result-head">
              <div>
                <h2 className="ui-section-title">{report.groups?.find((g) => g.value === (result?.group || params.group))?.label || report.name}</h2>
                <p className="ui-section-note">{result ? `${paramsText(report, result, result.partnerText)} · ${result.rows.length} dòng` : report.hint}</p>
              </div>
              {result?.legend && <span className="report-legend"><i />{result.legend}</span>}
            </div>
            {result?.note && <p className="an-note"><Icon name="info" size={14} />{result.note}</p>}
            {error && !error.field && <div className="ui-alert ui-tone-danger"><Icon name="alert" size={16} />{error.message}</div>}
            {loading && !result ? <Loading /> : !result ? (
              <p className="ui-section-note report-empty">Chọn tham số rồi bấm "Lấy dữ liệu".</p>
            ) : (
              <div className={`ui-table-wrap report-table-wrap ${loading ? 'is-loading' : ''}`}>
                <AnalysisTable result={result} />
              </div>
            )}
          </section>
        </div>
      </section>

      {/* Printed by "In báo cáo" (only this part is printed, A4 landscape). */}
      {result && (
        <ReportPrint title={`BÁO CÁO ${report.name.toUpperCase()}`} subtitle={paramsText(report, result, result.partnerText)} note={result.note} user={user}>
          <AnalysisTable result={result} print />
        </ReportPrint>
      )}
    </div>
  );
}
