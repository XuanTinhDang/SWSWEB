import { useCallback, useEffect, useRef, useState } from 'react';
import AnalysisPageView from './AnalysisPageView';
import { analysisOf, csvColumns, defaultParams, fileNameOf, getAnalysis, searchPartners } from './AnalysisData';
import { downloadCsv } from '../../components/format';
import { useToast } from '../../components/ui';
import { printReport, printTitle } from '../../components/ReportPrint';

// One report of the menu "Báo cáo phân tích" (type 7..15): parameters, "Lấy dữ liệu", "In báo cáo", "Xuất Excel".
// The report runs when the page opens and again when its grouping changes.
export default function AnalysisPage({ type, lookups, user }) {
  const report = analysisOf(type);
  const toast = useToast();
  const [params, setParams] = useState(() => defaultParams(report));
  const [result, setResult] = useState(null); // answer of the API + partnerText
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null); // { field, message }
  const [partners, setPartners] = useState([]);
  const latest = useRef(0);

  const run = useCallback(async (p = params) => {
    const call = ++latest.current;
    setLoading(true);
    setError(null);
    try {
      const data = await getAnalysis(type, { ...p, businessNo: report.partner ? p.businessNo : '' });
      if (call !== latest.current) return;
      setResult({ ...data, partnerText: report.partner && p.businessNo ? p.partnerText : '' });
    } catch (err) {
      if (call !== latest.current) return;
      setError({ field: err.field, message: err.message });
      toast(err.message, 'danger');
    } finally {
      if (call === latest.current) setLoading(false);
    }
  }, [params, report, toast, type]);

  useEffect(() => { run(defaultParams(report)); }, [type]); // eslint-disable-line react-hooks/exhaustive-deps

  // Customers / suppliers: searched as the user types (35 000+ in the plant database).
  useEffect(() => {
    const text = params.partnerText.trim();
    if (!report.partner || text.length < 2 || params.businessNo) { setPartners([]); return undefined; }
    const timer = setTimeout(() => {
      searchPartners(text).then((rows) => setPartners(rows.slice(0, 30))).catch(() => setPartners([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [params.partnerText, params.businessNo, report.partner]);

  const change = (patch, runNow = false) => {
    const next = { ...params, ...patch };
    setParams(next);
    if (error && (patch.from || patch.to)) setError(null);
    if (runNow) run(next);
  };

  const changePartner = (text) => {
    const chosen = partners.find((p) => `${p.Code} - ${p.Name}` === text);
    change({ partnerText: text, businessNo: chosen ? chosen.Code : '' }, Boolean(chosen) || (!text && Boolean(params.businessNo)));
  };

  const exportExcel = () => {
    if (!result?.rows.length) { toast('Chưa có dữ liệu để xuất', 'warning'); return; }
    downloadCsv(fileNameOf(report), csvColumns(result.columns), result.rows);
  };

  const print = () => {
    if (!result?.rows.length) { toast('Chưa có dữ liệu để in', 'warning'); return; }
    printReport(printTitle(report.name));
  };

  return (
    <AnalysisPageView
      report={report} params={params} onChange={change} onPartner={changePartner} partners={partners}
      trucks={lookups?.trucks || []} user={user} result={result} loading={loading} error={error}
      onRun={() => run()} onPrint={print} onExport={exportExcel}
    />
  );
}
