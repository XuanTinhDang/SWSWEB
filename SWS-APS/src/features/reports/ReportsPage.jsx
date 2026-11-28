import { useCallback, useEffect, useRef, useState } from 'react';
import ReportsPageView from './ReportsPageView';
import { REPORTS, csvColumns, defaultParams, fileNameOf, getReport, searchPartners } from './ReportsData';
import { downloadCsv } from '../../components/format';
import { useToast } from '../../components/ui';
import { printReport, printTitle } from '../../components/ReportPrint';

// "Báo cáo" (FrmSWSReport): choose a report and its parameters, "Lấy dữ liệu", "In báo cáo", "Xuất Excel".
export default function ReportsPage({ lookups, user }) {
  const toast = useToast();
  const [params, setParams] = useState(defaultParams);
  const [result, setResult] = useState(null); // { report, rows, from, to, truckNo, partnerText }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null); // { field, message }
  const [partners, setPartners] = useState([]);
  const latest = useRef(0);
  const registerTypes = lookups?.registerTypes || [];

  const run = useCallback(async (p = params) => {
    const report = REPORTS[p.type];
    if (report.needsTruck && !p.truckNo.trim()) {
      setError({ field: 'truckNo', message: 'Yêu cầu nhập số xe cần kiểm tra' });
      toast('Yêu cầu nhập số xe cần kiểm tra', 'warning');
      return;
    }
    const call = ++latest.current;
    setLoading(true);
    setError(null);
    try {
      const data = await getReport(p.type, { from: p.from, to: p.to, truckNo: p.truckNo, businessNo: report.partner ? p.businessNo : '' });
      if (call !== latest.current) return;
      setResult({ report, rows: data.rows, from: p.from, to: p.to, truckNo: data.truckNo, partnerText: report.partner && p.businessNo ? p.partnerText : '' });
    } catch (err) {
      if (call !== latest.current) return;
      setError({ field: err.field, message: err.message });
      toast(err.message, 'danger');
    } finally {
      if (call === latest.current) setLoading(false);
    }
  }, [params, toast]);

  // First report of the page: "Xuất nhập hàng" of today, as the desktop opens.
  useEffect(() => { run(defaultParams()); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Customers / suppliers: searched as the user types (35 000+ in the plant database).
  useEffect(() => {
    const text = params.partnerText.trim();
    if (!REPORTS[params.type].partner || text.length < 2 || params.businessNo) { setPartners([]); return undefined; }
    const timer = setTimeout(() => {
      searchPartners(text).then((rows) => setPartners(rows.slice(0, 30))).catch(() => setPartners([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [params.partnerText, params.businessNo, params.type]);

  const change = (patch) => {
    setParams((p) => ({ ...p, ...patch }));
    if (error && (patch.from || patch.to || patch.truckNo !== undefined)) setError(null);
  };

  // Partner text typed or chosen in the list "CODE - Name".
  const changePartner = (text) => {
    const chosen = partners.find((p) => `${p.Code} - ${p.Name}` === text);
    change({ partnerText: text, businessNo: chosen ? chosen.Code : '' });
  };

  const chooseType = (type) => {
    const next = { ...params, type };
    setParams(next);
    setError(null);
    if (!REPORTS[type].needsTruck || next.truckNo.trim()) run(next);
    else setResult(null);
  };

  const exportExcel = () => {
    if (!result?.rows.length) { toast('Chưa có dữ liệu để xuất', 'warning'); return; }
    downloadCsv(fileNameOf(result.report), csvColumns(result.report, registerTypes), result.rows);
  };

  const print = () => {
    if (!result?.rows.length) { toast('Chưa có dữ liệu để in', 'warning'); return; }
    printReport(printTitle(result.report.name));
  };

  return (
    <ReportsPageView
      params={params} onChange={change} onPartner={changePartner} partners={partners} onType={chooseType}
      trucks={lookups?.trucks || []} registerTypes={registerTypes} user={user}
      result={result} loading={loading} error={error}
      onRun={() => run()} onPrint={print} onExport={exportExcel}
    />
  );
}
