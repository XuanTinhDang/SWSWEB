import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import TicketReportPageView from './TicketReportPageView';
import { CSV_COLUMNS, defaultFilters, getPictures, getWeighingDetail, listWeighing, totalsOf } from './TicketReportData';
import { downloadCsv } from '../../components/format';
import { useToast } from '../../components/ui';

// "Danh sách cân xe" (frmSWS_ListReportWeight): the list is read again whenever a filter changes (FilterData_EditValue);
// the row chosen shows its goods, the steps of the truck and the pictures of both weighings.
export default function TicketReportPage({ lookups }) {
  const toast = useToast();
  const [filters, setFilters] = useState(defaultFilters);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null); // { registerId, lines, steps, pictures, loading }
  const [printRow, setPrintRow] = useState(null);
  const [photo, setPhoto] = useState(null);
  // Side panel of the row chosen: can be hidden so the grid takes the whole width (remembered in the browser).
  const [panelOpen, setPanelOpen] = useState(() => { try { return localStorage.getItem('sws_weighlist_panel') !== 'closed'; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem('sws_weighlist_panel', panelOpen ? 'open' : 'closed'); } catch { /* blocked */ } }, [panelOpen]);
  const latest = useRef(0);

  const load = useCallback(() => {
    const call = ++latest.current;
    setLoading(true);
    listWeighing(filters)
      .then((list) => {
        if (call !== latest.current) return;
        setRows(list);
        setError('');
        setSelectedId((id) => (list.some((r) => r.RegisterId === id) ? id : list[0]?.RegisterId || null));
      })
      .catch((err) => { if (call === latest.current) { setError(err.message); setRows([]); } })
      .finally(() => { if (call === latest.current) setLoading(false); });
  }, [filters]);

  // Dates and status at once, typed numbers after a short pause.
  const typing = useRef(false);
  useEffect(() => {
    const timer = setTimeout(load, typing.current ? 400 : 0);
    typing.current = false;
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!selectedId) { setDetail(null); return undefined; }
    let alive = true;
    setDetail((d) => ({ ...(d?.registerId === selectedId ? d : {}), registerId: selectedId, loading: true }));
    Promise.all([getWeighingDetail(selectedId), getPictures(selectedId).catch(() => [])])
      .then(([d, pictures]) => { if (alive) setDetail({ registerId: selectedId, ...d, pictures, loading: false }); })
      .catch((err) => { if (alive) setDetail({ registerId: selectedId, lines: [], steps: [], pictures: [], error: err.message, loading: false }); });
    return () => { alive = false; };
  }, [selectedId]);

  const changeFilters = (patch) => {
    if (patch.registerId !== undefined || patch.plate !== undefined) typing.current = true;
    setFilters((f) => ({ ...f, ...patch }));
  };

  const totals = useMemo(() => totalsOf(rows), [rows]);
  const selected = rows.find((r) => r.RegisterId === selectedId) || null;

  const exportExcel = () => {
    if (!rows.length) { toast('Chưa có dữ liệu để xuất', 'warning'); return; }
    downloadCsv(`Danh sách cân xe ${filters.from} ${filters.to}.csv`, CSV_COLUMNS, rows);
  };

  // btnPrint_Click: ticket of the row chosen (only once weighed out).
  const print = (row = selected) => {
    if (!row) { toast('Chọn một phiếu trong danh sách', 'warning'); return; }
    if (!(Number(row.W2_Weight) > 0)) { toast('Phiếu chưa cân ra, chưa in được phiếu cân', 'warning'); return; }
    setPrintRow(row);
  };

  return (
    <TicketReportPageView
      statuses={lookups?.statuses || []} filters={filters} onFilters={changeFilters} onResetFilters={() => setFilters(defaultFilters())}
      rows={rows} loading={loading} error={error} totals={totals}
      selected={selected} onSelect={(r) => setSelectedId(r.RegisterId)} detail={detail}
      panelOpen={panelOpen} onPanel={setPanelOpen}
      onReload={load} onExport={exportExcel} onPrint={print}
      printRow={printRow} onClosePrint={() => setPrintRow(null)} photo={photo} onPhoto={setPhoto}
    />
  );
}
