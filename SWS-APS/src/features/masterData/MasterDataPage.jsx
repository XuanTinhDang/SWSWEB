import { useEffect, useState } from 'react';
import MasterDataPageView from './MasterDataPageView';
import { listMaster } from './MasterDataData';
import { useToast } from '../../components/ui';

// One catalog of frmMain "Danh mục": Vật tư (frmItem), Nhà cung cấp (frmBusinessPartner) or Xe, chosen in the menu.
export default function MasterDataPage({ kind: menuKind }) {
  const toast = useToast();
  const [kind, setKind] = useState(menuKind || 'trucks');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const timer = setTimeout(() => {
      listMaster(kind, q)
        .then((list) => { if (alive) setRows(list); })
        .catch((err) => toast(err.message, 'danger'))
        .finally(() => { if (alive) setLoading(false); });
    }, q ? 300 : 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [kind, q, toast]);

  return <MasterDataPageView kind={kind} single={Boolean(menuKind)} onKind={(k) => { setKind(k); setQ(''); setRows([]); }} q={q} onQ={setQ} rows={rows} loading={loading} />;
}
