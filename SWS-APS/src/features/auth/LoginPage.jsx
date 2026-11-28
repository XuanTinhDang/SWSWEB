import { useEffect, useState } from 'react';
import LoginPageView from './LoginPageView';
import { getHealth, login } from './LoginData';

export default function LoginPage({ onLogin }) {
  const [form, setForm] = useState({ username: '', password: '', remember: true });
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [server, setServer] = useState({ status: 'checking', mode: '' }); // checking | ok | error

  const checkServer = () => {
    setServer((s) => ({ ...s, status: 'checking' }));
    getHealth()
      .then((h) => setServer({ status: 'ok', mode: h.mode }))
      .catch(() => setServer({ status: 'error', mode: '' }));
  };

  useEffect(checkServer, []);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const data = await login(form.username.trim(), form.password);
      onLogin(data, form.remember);
    } catch (err) {
      setError(err.message);
      if (err.message.startsWith('Không kết nối')) checkServer();
    } finally {
      setBusy(false);
    }
  };

  return (
    <LoginPageView
      form={form} onChange={(patch) => { setForm((f) => ({ ...f, ...patch })); setError(''); }}
      showPassword={showPassword} onTogglePassword={() => setShowPassword((v) => !v)}
      capsLock={capsLock} onKeyState={(e) => setCapsLock(Boolean(e.getModifierState?.('CapsLock')))}
      error={error} notice={notice}
      onForgot={() => setError('') || setNotice('Liên hệ quản trị hệ thống (nhóm GROUPADMIN) để đặt lại mật khẩu trên phần mềm SWS.')}
      busy={busy} server={server} onRetryServer={checkServer} onSubmit={submit}
    />
  );
}
