// Sign-in page laid out as CMMS-APS (features/auth/LoginPageView.jsx): picture filling the screen, the form without
// a card on the light right part of the picture.
import { LANGUAGES, getLanguage, setLanguage } from '../../i18n';
import Icon from '../../components/icons';
import loginBackground from '../../assets/login-bg.webp';

const SERVER_TEXT = {
  checking: 'Đang kiểm tra máy chủ...',
  ok: 'Đã kết nối máy chủ',
  error: 'Không kết nối được máy chủ SWS'
};

export default function LoginPageView(props) {
  const { form, onChange, showPassword, onTogglePassword, capsLock, onKeyState, error, notice, onForgot, busy, server, onRetryServer, onSubmit } = props;
  const serverDetail = server.status === 'ok' ? (server.mode === 'demo' ? ' · dữ liệu mẫu' : ' · CSDL SWS') : '';
  return (
    <div className="login-page">
      <div className="login-bg" aria-hidden="true" style={{ backgroundImage: `url(${loginBackground})` }} />
      <div className="login-panel">
        <div className="login-card">
          {/* Language of the page before signing in; after it, the rights of the user apply. */}
          <div className="login-lang" role="group" aria-label="Ngôn ngữ" translate="no">
            {LANGUAGES.map((l) => (
              <button key={l.code} type="button" className={getLanguage() === l.code ? 'active' : ''} title={l.label}
                aria-pressed={getLanguage() === l.code} onClick={() => setLanguage(l.code)}>{l.code}</button>
            ))}
          </div>
          <div className="login-card-header">
            <img className="login-logo" src="/icon-192.png" alt="SWS logo" />
            <div>
              <h2>Đăng nhập SWS</h2>
              <p>Hệ thống cân xe thông minh. Dùng tài khoản của phần mềm SWS.</p>
            </div>
          </div>

          <form className="login-form" onSubmit={onSubmit}>
            <label className="field">
              Tên đăng nhập
              <input type="text" value={form.username} onChange={(e) => onChange({ username: e.target.value })}
                autoComplete="username" autoFocus required placeholder="Nhập tên đăng nhập" />
            </label>

            <label className="field">
              Mật khẩu
              <div className="password-input">
                <input type={showPassword ? 'text' : 'password'} value={form.password}
                  onChange={(e) => onChange({ password: e.target.value })} onKeyUp={onKeyState} onKeyDown={onKeyState}
                  autoComplete="current-password" required placeholder="Nhập mật khẩu" />
                <button type="button" className="password-toggle" onClick={onTogglePassword} aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>
                  <Icon name={showPassword ? 'eyeOff' : 'eye'} size={18} />
                </button>
              </div>
              {capsLock && <span className="login-caps"><Icon name="alert" size={14} />Đang bật Caps Lock</span>}
            </label>

            <div className="login-actions">
              <label className="checkbox-row">
                <input type="checkbox" checked={form.remember} onChange={(e) => onChange({ remember: e.target.checked })} />
                Ghi nhớ đăng nhập
              </label>
              <button type="button" className="login-link" onClick={onForgot}>Quên mật khẩu?</button>
            </div>

            {error && <p className="login-error" role="alert">{error}</p>}
            {!error && notice && <p className="login-notice" role="status">{notice}</p>}

            <button className="login-submit" type="submit" disabled={busy}>
              {busy ? 'Đang đăng nhập...' : 'Đăng nhập'}
            </button>
          </form>

          {server.mode === 'demo' && (
            <p className="login-notice demo">Chế độ <b>DEMO</b> (dữ liệu mẫu, cân giả lập): đăng nhập <b>admin</b> / <b>admin</b>.</p>
          )}

          <div className="login-footnote">
            <span className={`login-server ${server.status}`} role="status">
              <i />{SERVER_TEXT[server.status]}{serverDetail}
              {server.status === 'error' && <button type="button" onClick={onRetryServer}>Thử lại</button>}
            </span>
            <span>© TFS Solution IAS</span>
          </div>
        </div>
      </div>
    </div>
  );
}
