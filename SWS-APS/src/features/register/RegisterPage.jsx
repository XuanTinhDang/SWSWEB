// "Danh sách đăng tài" (frmSWS_ListRegister).
import { useCallback, useEffect, useState } from 'react';
import RegisterPageView from './RegisterPageView';
import RegisterAddDialog from './RegisterAddDialog';
import { UpdateRegisterView } from './RegisterFormView';
import { cancelRegister, canManage as canManageOf, focusField, getDetails, getFormData, listRegisters, normalizePlate, speakCall, updateDriverPlate } from './RegisterData';
import { toInputDate } from '../../components/format';
import { useToast } from '../../components/ui';

export default function RegisterPage({ user, lookups, onDataChanged }) {
  const toast = useToast();
  const canManage = canManageOf(user);
  const [filters, setFilters] = useState({ from: toInputDate(), to: toInputDate(), status: '', q: '' });
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState('');
  const [limit, setLimit] = useState(0);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null); // { row, details, form }
  const [saving, setSaving] = useState(false);
  const [cancelling, setCancelling] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    listRegisters(filters)
      .then(setRows)
      .catch((err) => toast(err.message, 'danger'))
      .finally(() => setLoading(false));
  }, [filters, toast]);

  useEffect(() => {
    const timer = setTimeout(load, filters.q ? 300 : 0);
    return () => clearTimeout(timer);
  }, [load, filters.q]);

  // SWS_TIME_REGISTRY: rows of a truck registered more often are highlighted.
  useEffect(() => { getFormData().then((d) => setLimit(d.limit)).catch(() => {}); }, []);

  const selected = rows.find((r) => r.RegisterId === selectedId) || null;

  const openEdit = (row) => {
    setSelectedId(row.RegisterId);
    setEditing({ row, details: null, form: { Driver: row.Driver || '', LicensePlateNumber: row.LicensePlateNumber || '' } });
    getDetails(row.RegisterId)
      .then((details) => setEditing((e) => (e && e.row.RegisterId === row.RegisterId ? { ...e, details } : e)))
      .catch(() => setEditing((e) => (e ? { ...e, details: [] } : e)));
  };

  const saveEdit = async () => {
    const { row, form } = editing;
    if (!form.Driver.trim()) { toast('Nhập tên tài xế', 'warning'); focusField('Driver'); return; }
    if (!form.LicensePlateNumber.trim()) { toast('Nhập số xe', 'warning'); focusField('LicensePlateNumber'); return; }
    if (!window.confirm('Cập nhật lại thông tin tài xế và số xe?')) return;
    setSaving(true);
    try {
      await updateDriverPlate(row.RegisterId, { Driver: form.Driver.trim(), LicensePlateNumber: normalizePlate(form.LicensePlateNumber) });
      toast('Cập nhật thành công');
      setEditing(null);
      load();
      onDataChanged();
    } catch (err) {
      toast(err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };

  const confirmCancel = async (reason) => {
    try {
      await cancelRegister(cancelling.RegisterId, reason);
      toast(`Đã hủy phiếu ${cancelling.RegisterId}`, 'warning');
      setCancelling(null);
      load();
      onDataChanged();
    } catch (err) {
      toast(err.message, 'danger');
    }
  };

  const call = (row) => {
    if (!speakCall(row.LicensePlateNumber)) toast('Trình duyệt không hỗ trợ đọc giọng nói', 'warning');
    else toast(`Mời xe có biển số ${row.LicensePlateNumber} vào cầu cân`, 'info');
  };

  return (
    <>
      <RegisterPageView
        lookups={lookups} filters={filters} onFilters={(patch) => setFilters((f) => ({ ...f, ...patch }))}
        rows={rows} loading={loading} limit={limit} canManage={canManage}
        selected={selected} onSelect={(row) => setSelectedId(row.RegisterId)} onOpen={openEdit}
        onReload={load} onAdd={() => setAdding(true)} onCall={call}
        cancelling={cancelling} onAskCancel={setCancelling} onCloseCancel={() => setCancelling(null)} onConfirmCancel={confirmCancel}
      />
      {adding && (
        <RegisterAddDialog user={user} lookups={lookups} onClose={() => setAdding(false)}
          onSaved={(saved) => { setAdding(false); setSelectedId(saved.RegisterId); load(); onDataChanged(); }} />
      )}
      {editing && (
        <UpdateRegisterView row={editing.row} lookups={lookups} details={editing.details} canManage={canManage}
          form={editing.form} onChange={(patch) => setEditing((e) => ({ ...e, form: { ...e.form, ...patch } }))}
          saving={saving} onSave={saveEdit} onClose={() => setEditing(null)} />
      )}
    </>
  );
}
