import { useState } from 'react';
import Icon from '../../components/icons';
import { Field, Modal } from '../../components/ui';
import { api } from '../../api/client';

// "Đổi mật khẩu" of the user menu (CMMS-APS ChangePasswordDialog; desktop SystemUserCtrl.ChangePass): current password,
// then the new one typed twice. Only for the signed-in user.
export default function ChangePasswordDialog({ userName, onClose, onChanged }) {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [invalid, setInvalid] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key) => (event) => {
    setForm((value) => ({ ...value, [key]: event.target.value }));
    if (invalid === key) setInvalid('');
    setError('');
  };

  const save = async (event) => {
    event?.preventDefault();
    const checks = [
      ['current', !form.current.trim(), 'Vui lòng nhập mật khẩu hiện tại.'],
      ['next', !form.next.trim(), 'Vui lòng nhập mật khẩu mới.'],
      ['next', form.next.trim() === form.current.trim(), 'Mật khẩu mới phải khác mật khẩu hiện tại.'],
      ['confirm', form.next !== form.confirm, 'Hai lần nhập mật khẩu mới không giống nhau.']
    ];
    const failed = checks.find(([, bad]) => bad);
    if (failed) { setInvalid(failed[0]); setError(failed[2]); return; }
    setSaving(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: { oldPassword: form.current, newPassword: form.next } });
      onChanged?.();
      onClose();
    } catch (failure) {
      setInvalid(failure.field === 'oldPassword' ? 'current' : failure.field === 'newPassword' ? 'next' : '');
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  };

  const errorOf = (key) => (invalid === key ? 'has-error' : '');
  return (
    <Modal title="Đổi mật khẩu" subtitle="Nhập mật khẩu hiện tại, rồi nhập mật khẩu mới hai lần." size="sm" onClose={onClose}
      footer={(
        <>
          <button type="button" className="ui-btn" onClick={onClose} disabled={saving}>Hủy</button>
          <button type="submit" form="change-password-form" className="ui-btn ui-btn-primary" disabled={saving}>
            <Icon name="check" size={16} />{saving ? 'Đang lưu...' : 'Đổi mật khẩu'}
          </button>
        </>
      )}>
      <form id="change-password-form" className="ui-form-grid" style={{ '--cols': 1 }} onSubmit={save} noValidate>
        {/* User name for the password managers of the browser. */}
        <Field label="Tên đăng nhập">
          <input name="username" autoComplete="username" value={userName} readOnly tabIndex={-1} />
        </Field>
        <Field label="Mật khẩu hiện tại" required className={errorOf('current')}>
          <input type="password" name="current-password" autoComplete="current-password" value={form.current} onChange={set('current')} autoFocus />
        </Field>
        <Field label="Mật khẩu mới" required className={errorOf('next')}>
          <input type="password" name="new-password" autoComplete="new-password" value={form.next} onChange={set('next')} maxLength={100} />
        </Field>
        <Field label="Nhập lại mật khẩu mới" required className={errorOf('confirm')}>
          <input type="password" name="confirm-password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} maxLength={100} />
        </Field>
        {error && <p className="login-error" role="alert">{error}</p>}
        <p className="cp-note">Quên mật khẩu? Hãy nhờ quản trị viên đặt lại mật khẩu cho bạn trong mục Người dùng.</p>
      </form>
    </Modal>
  );
}
