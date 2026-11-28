// "Tạo phiếu đăng tài" (frmSWS_AddRegister): logic of the dialog; the layout is AddRegisterView.
import { useEffect, useRef, useState } from 'react';
import { AddRegisterView } from './RegisterFormView';
import {
  EMPTY_REGISTER, SUGGEST_BY, checkPlate, createRegister, focusField, getFormData, normalizePlate,
  suggestDrivers, suggestTrucks, validateRegister
} from './RegisterData';
import { useToast } from '../../components/ui';

export default function RegisterAddDialog({ user, lookups, onClose, onSaved }) {
  const toast = useToast();
  const [formData, setFormData] = useState(null);
  const [form, setForm] = useState(EMPTY_REGISTER);
  const [now, setNow] = useState(new Date());
  const [rfidLocked, setRfidLocked] = useState(false);
  const [suggest, setSuggest] = useState(null); // { field, rows, index }
  const [plateInfo, setPlateInfo] = useState(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState(null); // { field, message }
  const [saving, setSaving] = useState(false);
  const checkedKey = useRef('');
  const saveRef = useRef(null);

  useEffect(() => {
    getFormData()
      .then((data) => {
        setFormData(data);
        const own = data.employees.find((e) => e.Code === user.employeeNo);
        setForm((f) => ({ ...f, EmployeeNo: own ? own.Code : '' }));
      })
      .catch((err) => toast(err.message, 'danger'));
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [user.employeeNo, toast]);

  const change = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    if (error && Object.keys(patch).includes(error.field)) setError(null);
  };

  // Truck chosen (or typed): registrations of the day, open registers and the WMS plan.
  const runCheck = async (plate = form.LicensePlateNumber, type = form.RegisterType) => {
    const lpn = normalizePlate(plate);
    if (!lpn) return;
    if (!type) { setError({ field: 'RegisterType', message: 'Vui lòng chọn loại phiếu' }); focusField('RegisterType'); return; }
    const key = `${lpn}|${type}`;
    if (key === checkedKey.current) return;
    checkedKey.current = key;
    setChecking(true);
    try {
      setPlateInfo(await checkPlate(lpn, type));
    } catch (err) {
      checkedKey.current = '';
      toast(err.message, 'danger');
    } finally {
      setChecking(false);
    }
  };

  const changeType = (type) => {
    change({ RegisterType: type });
    if (form.LicensePlateNumber && type) runCheck(form.LicensePlateNumber, type);
  };

  const pick = (row) => {
    const field = suggest.field;
    setSuggest(null);
    if (field === 'LicensePlateNumber') {
      change({ LicensePlateNumber: row.LicensePlateNumber, EstWeight: row.Capacity ?? '', WeightNet: row.OverallLength ?? '' });
      runCheck(row.LicensePlateNumber);
      focusField('EstWeight');
    } else {
      change({ Driver: row.Driver || '', ExternalNumber: row.ExternalNumber || '', OriginNumber: row.OriginNumber || '', Phone: row.Phone || '' });
      focusField('LicensePlateNumber');
    }
  };

  // Enter in a field: suggestions (as the desktop), RFID locked once read.
  const onFieldKeyDown = async (field, e) => {
    if (suggest && suggest.field === field) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const step = e.key === 'ArrowDown' ? 1 : -1;
        setSuggest((s) => ({ ...s, index: (s.index + step + s.rows.length) % s.rows.length }));
        return;
      }
      if (e.key === 'Enter') { e.preventDefault(); pick(suggest.rows[suggest.index]); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setSuggest(null); return; }
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (field === 'CitizenId') {
      if (form.CitizenId.trim()) { setRfidLocked(true); saveRef.current?.focus(); }
      return;
    }
    const by = SUGGEST_BY[field];
    const text = String(form[field] || '').trim();
    if (!by || !text) return;
    try {
      const rows = by === 'truck' ? await suggestTrucks(normalizePlate(text)) : await suggestDrivers(by, text);
      if (rows.length) setSuggest({ field, rows, index: 0 });
      else if (by === 'truck') runCheck(text);
      else toast('Không có tài xế nào khớp trong các lần đăng tài trước', 'info');
    } catch (err) {
      toast(err.message, 'danger');
    }
  };

  const save = async () => {
    const invalid = validateRegister(form);
    if (invalid) { setError(invalid); focusField(invalid.field); return; }
    if (plateInfo?.overLimit) {
      setError({ field: 'LicensePlateNumber', message: `Xe này đã đăng tài vượt quá số lần cho phép. Số lần: ${plateInfo.countToday}` });
      return;
    }
    setSaving(true);
    try {
      const saved = await createRegister({ ...form, LicensePlateNumber: normalizePlate(form.LicensePlateNumber) });
      toast(`Đã tạo phiếu đăng tài ${saved.RegisterId} - xe ${saved.LicensePlateNumber}`);
      (saved.warnings || []).forEach((w) => toast(w, 'warning'));
      onSaved(saved);
    } catch (err) {
      setError({ field: err.field, message: err.message });
      if (err.field) focusField(err.field);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AddRegisterView
      lookups={lookups} formData={formData} form={form} now={now} onChange={change} onTypeChange={changeType}
      rfidLocked={rfidLocked} onClearRfid={() => { setRfidLocked(false); change({ CitizenId: '' }); setTimeout(() => focusField('CitizenId'), 0); }}
      onFieldKeyDown={onFieldKeyDown} onPlateBlur={() => { if (!suggest) runCheck(); }}
      suggest={suggest} onPick={pick} onCloseSuggest={() => setSuggest(null)}
      plateInfo={plateInfo} checking={checking}
      error={error} saving={saving} saveRef={saveRef} onSave={save} onClose={onClose}
    />
  );
}
