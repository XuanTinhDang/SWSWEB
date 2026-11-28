import { useCallback, useEffect, useMemo, useState } from 'react';
import EmployeesPageView from './EmployeesPageView';
import {
  CSV_COLUMNS, EMPTY_EMPLOYEE, employeeValues, filterEmployees, getEmployeeForm, listEmployees, saveEmployee, validateEmployee
} from './EmployeesData';
import { useToast } from '../../components/ui';
import { downloadCsv, toInputDate } from '../../components/format';

// "Nhân viên" (FrmListEmployee): list, "Thêm mới" and the code link open frmEmployee_AddEdit.
export default function EmployeesPage({ onDataChanged }) {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(null);
  const [editing, setEditing] = useState(null); // { row|null, values, departments, error, saving }

  const load = useCallback(() => {
    setLoading(true);
    return listEmployees()
      .then(setRows)
      .catch((err) => toast(err.message, 'danger'))
      .finally(() => setLoading(false));
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const open = async (row) => {
    try {
      const form = await getEmployeeForm();
      setEditing({
        row,
        values: row ? employeeValues(row) : { ...EMPTY_EMPLOYEE, Code: form.nextCode },
        departments: form.departments,
        error: null,
        saving: false
      });
    } catch (err) {
      toast(err.message, 'danger');
    }
  };

  const save = async () => {
    const error = validateEmployee(editing.values, !editing.row);
    if (error) { setEditing((e) => ({ ...e, error })); return; }
    setEditing((e) => ({ ...e, saving: true, error: null }));
    try {
      const saved = await saveEmployee(editing.row?.IdRow, editing.values);
      toast(editing.row ? `Đã cập nhật nhân viên ${saved.Code}` : `Đã thêm nhân viên ${saved.Code}`);
      setEditing(null);
      setSelectedId(saved.IdRow);
      await load();
      onDataChanged?.();
    } catch (err) {
      setEditing((e) => ({ ...e, saving: false, error: { field: err.field, message: err.message } }));
    }
  };

  const visible = useMemo(() => filterEmployees(rows, q), [rows, q]);
  return (
    <EmployeesPageView
      rows={visible} total={rows.length} q={q} onQ={setQ} loading={loading} selectedId={selectedId}
      onAdd={() => open(null)} onEdit={(row) => { setSelectedId(row.IdRow); open(row); }}
      onExport={() => downloadCsv(`Danh sách nhân viên ${toInputDate()}.csv`, CSV_COLUMNS, visible)}
      editing={editing}
      onChange={(patch) => setEditing((e) => ({ ...e, values: { ...e.values, ...patch }, error: null }))}
      onClose={() => setEditing(null)} onSave={save}
    />
  );
}
