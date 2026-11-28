import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, getToken, setToken, setUnauthorizedHandler } from './api/client';
import Sidebar from './navigation/Sidebar';
import { DEFAULT_PAGE, MENU, PAGES, canSee, canSeeScales, menuFor } from './navigation/modules';
import Icon from './components/icons';
import { Loading, useToast } from './components/ui';
import { fmtKg } from './components/format';
import useScales, { closeScaleStream, scaleState } from './components/useScales';
import LoginPage from './features/auth/LoginPage';
import DashboardPage from './features/dashboard/DashboardPage';
import RegisterPage from './features/register/RegisterPage';
import WeighInPage from './features/weighIn/WeighInPage';
import WeighOutPage from './features/weighOut/WeighOutPage';
import ScaleDataPage from './features/scaleData/ScaleDataPage';
import TicketReportPage from './features/ticketReport/TicketReportPage';
import MasterDataPage from './features/masterData/MasterDataPage';
import ConfigurePage from './features/configure/ConfigurePage';
import EmployeesPage from './features/employees/EmployeesPage';
import UsersPage from './features/users/UsersPage';
import ReportsPage from './features/reports/ReportsPage';
import AnalysisPage from './features/analysis/AnalysisPage';
import ChangePasswordDialog from './features/auth/ChangePasswordDialog';
import { LANGUAGES, getLanguage, hasChosenLanguage, setLanguage } from './i18n';

// Menu themes (navigation/sidebar.css). preview = [sidebar background, item text, active item], as CMMS-APS ThemePicker.
const THEMES = [
  { key: 'light', label: 'Sáng', preview: ['#ffffff', '#334155', '#2563eb'] },
  { key: 'blue', label: 'Xanh đậm', preview: ['#1e3a8a', '#dbeafe', '#60a5fa'] },
  { key: 'dark', label: 'Tối', preview: ['#0f172a', '#cbd5e1', '#3b82f6'] },
  { key: 'tfs', label: 'Thương hiệu TFS', preview: ['#ffffff', '#18567b', '#d62027'] }
];

const readStorage = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const writeStorage = (key, value) => { try { localStorage.setItem(key, value); } catch { /* blocked */ } };
// Old addresses of pages that were split ("Danh mục" -> Vật tư / Nhà cung cấp / Xe).
const PAGE_ALIASES = { master: 'items' };
const pageFromHash = () => {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const key = PAGE_ALIASES[raw] || raw;
  return PAGES[key] ? key : DEFAULT_PAGE;
};

export default function App() {
  const [session, setSession] = useState(null); // { user, mode }
  const [checking, setChecking] = useState(Boolean(getToken()));

  const logout = useCallback(() => {
    setToken('');
    closeScaleStream();
    setSession(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!getToken()) return;
    api('/auth/me')
      .then((data) => setSession(data))
      .catch(() => setToken(''))
      .finally(() => setChecking(false));
  }, [logout]);

  if (checking) return <Loading text="Đang kiểm tra phiên đăng nhập..." />;
  if (!session) {
    return (
      <LoginPage onLogin={(data, remember) => {
        setToken(data.token, remember);
        // First sign-in in this browser: the language of the user (SystemUsers.DefaultLanguage), as the desktop.
        if (!hasChosenLanguage() && data.user?.allowChangeLanguage !== false && data.user?.defaultLanguage === 'EN') { setLanguage('EN'); return; }
        setSession({ user: data.user, mode: data.mode, version: data.version });
      }} />
    );
  }
  return <Shell session={session} onLogout={logout} />;
}

function Shell({ session, onLogout }) {
  const [page, setPage] = useState(pageFromHash);
  const [theme, setTheme] = useState(() => (THEMES.some((t) => t.key === readStorage('sws_theme')) ? readStorage('sws_theme') : 'light'));
  const [narrow, setNarrow] = useState(() => readStorage('sws_sidebar_narrow') === 'true');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [counts, setCounts] = useState({});
  // Menu items visible for the group of the user (SystemPermission), null until loaded.
  const [permissions, setPermissions] = useState(null);
  const [lookups, setLookups] = useState({ registerTypes: [], statuses: [], partners: [], items: [], trucks: [] });

  useEffect(() => {
    const onHash = () => { setPage(pageFromHash()); setMobileOpen(false); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => writeStorage('sws_theme', theme), [theme]);
  useEffect(() => writeStorage('sws_sidebar_narrow', String(narrow)), [narrow]);

  useEffect(() => {
    api('/auth/permissions')
      .then(setPermissions)
      .catch(() => setPermissions({ groupUser: session.user?.groupUser || '', visible: [] }));
  }, [session.user]);

  const loadLookups = useCallback(() => api('/lookups').then(setLookups).catch(() => {}), []);
  const refreshCounts = useCallback(() => {
    // Trucks waiting at the scales: same trucks as the lists "Danh sách chờ" of Cân xe vào / Cân xe ra.
    api('/weighing/counts').then(setCounts).catch(() => {});
  }, []);
  useEffect(() => {
    loadLookups();
    refreshCounts();
    const timer = setInterval(refreshCounts, 15000);
    return () => clearInterval(timer);
  }, [loadLookups, refreshCounts]);

  // Pages call this after saving so the menu counts (and the plate list) follow.
  const onDataChanged = useCallback(() => { refreshCounts(); loadLookups(); }, [refreshCounts, loadLookups]);

  const toggleMenu = () => {
    if (window.matchMedia('(max-width: 900px)').matches) setMobileOpen((v) => !v);
    else setNarrow((v) => !v);
  };

  // Languages of the user (frmMain: buttons bbiLanguageVN / bbiLanguageEN of the group, SystemUsers.AllowChangeLanguage).
  // A user who may not change it works in Vietnamese, as the desktop does not translate for him.
  const languages = useMemo(() => {
    if (!permissions || session.user?.allowChangeLanguage === false) return [];
    return LANGUAGES.filter((l) => /ADMIN/i.test(permissions.groupUser || '') || permissions.visible.includes(l.perm));
  }, [permissions, session.user]);
  useEffect(() => {
    if (!permissions) return;
    if (session.user?.allowChangeLanguage === false) { if (getLanguage() !== 'VN') setLanguage('VN'); return; }
    if (languages.length && !languages.some((l) => l.code === getLanguage())) setLanguage(languages[0].code);
  }, [permissions, languages, session.user]);

  const props = { user: session.user, lookups, onDataChanged };
  const meta = PAGES[page];
  const menu = useMemo(() => (permissions ? menuFor(permissions) : MENU), [permissions]);
  const allowed = canSee(meta, permissions);
  const firstPage = menu[0]?.items[0];

  return (
    <div className="app-shell" data-theme={theme}>
      <Sidebar menu={menu} page={page} narrow={narrow} mobileOpen={mobileOpen} counts={counts}
        onNavigate={setPage} onCloseMobile={() => setMobileOpen(false)} />
      <div className="main-panel">
        <header className="topbar">
          <div className="topbar-row">
            <button type="button" className="topbar-toggler" onClick={toggleMenu} aria-label="Thu gọn / mở menu"><Icon name="menu" size={20} /></button>
            <ol className="breadcrumb">
              {meta.section && <li className="crumb">{meta.section}</li>}
              <li className="crumb active">{meta.label}</li>
            </ol>
            <div className="topbar-actions">
              {canSeeScales(permissions) && <ScaleChips />}
              {session.mode === 'demo' && <span className="mode-pill" title="Dữ liệu mẫu, cân giả lập">DEMO</span>}
              <UserMenu session={session} theme={theme} onTheme={setTheme} languages={languages} onLogout={onLogout} />
            </div>
          </div>
        </header>
        <main className="content-shell">
          {!allowed ? <NoAccess label={meta.label} firstPage={firstPage} onNavigate={setPage} /> : (
            <>
              {page === 'dashboard' && <DashboardPage {...props} />}
              {page === 'register' && <RegisterPage {...props} />}
              {page === 'weigh-in' && <WeighInPage {...props} />}
              {page === 'weigh-out' && <WeighOutPage {...props} />}
              {page === 'scale-data' && <ScaleDataPage {...props} />}
              {page === 'tickets' && <TicketReportPage {...props} />}
              {page === 'reports' && <ReportsPage {...props} />}
              {meta.report && <AnalysisPage key={page} type={meta.report} {...props} />}
              {['items', 'partners', 'trucks'].includes(page) && <MasterDataPage key={page} kind={page} {...props} />}
              {page === 'configure' && <ConfigurePage key="system" section="system" {...props} />}
              {page === 'users' && <UsersPage {...props} />}
              {page === 'employees' && <EmployeesPage {...props} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

// Page hidden for the group of the user (opened by its address): as the desktop, the user only gets the menu items of
// SystemPermission.
function NoAccess({ label, firstPage, onNavigate }) {
  return (
    <div className="ui-page">
      <section className="ui-panel no-access">
        <Icon name="lock" size={34} strokeWidth={1.5} />
        <h2>Không có quyền mở "{label}"</h2>
        <p>Nhóm người dùng của bạn không được cấp mục này (SystemPermission). Liên hệ quản trị hệ thống nếu cần.</p>
        {firstPage && <a className="ui-btn ui-btn-primary" href={`#/${firstPage.key}`} onClick={() => onNavigate(firstPage.key)}>Về {firstPage.label}</a>}
      </section>
    </div>
  );
}

function ScaleChips() {
  const scales = useScales();
  return scales.map((s) => {
    const state = scaleState(s);
    return (
      <span key={s.id} className="scale-chip" title={s.name}>
        <i className={`scale-dot ${state}`} />
        Cân {s.id}
        <b>{`${fmtKg(s.weight ?? 0)} kg`}</b>
      </span>
    );
  });
}

// User menu of the topbar, as CMMS-APS (.topbar-user-wrapper): avatar, then name, group, version, data, menu theme,
// "Đổi mật khẩu" and "Đăng xuất". Closed by a click outside or Escape.
function UserMenu({ session, theme, onTheme, languages, onLogout }) {
  const { user, version } = session;
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const displayName = user.fullName || user.userName || '';
  const initials = displayName.split(/[\s.]+/).filter(Boolean).slice(-2).map((w) => w[0]).join('').toUpperCase() || 'A';
  const [bg, text, active] = (THEMES.find((t) => t.key === theme) || THEMES[0]).preview;
  return (
    <div className="topbar-user-wrapper" ref={ref}>
      <button type="button" className="topbar-user-card" onClick={() => setOpen((v) => !v)}
        aria-label="Tài khoản" aria-haspopup="true" aria-expanded={open} title={displayName}>
        <span className="topbar-avatar" aria-hidden="true">{initials}</span>
      </button>
      {open && (
        <div className="user-dropdown">
          <div className="user-dropdown-header">
            <span className="topbar-avatar large" aria-hidden="true">{initials}</span>
            <div>
              <strong>{displayName}</strong>
              <p>{user.userName}{user.employeeNo ? ` · ${user.employeeNo}` : ''}</p>
            </div>
          </div>
          <div className="user-menu-rows">
            <div className="user-menu-row">
              <Icon name="shield" size={16} />
              <span>Nhóm quyền</span>
              <strong title={user.groupUser}>{user.groupName || user.groupUser || '—'}</strong>
            </div>
            {version && (
              <div className="user-menu-row">
                <Icon name="info" size={16} />
                <span>Phiên bản</span>
                <strong>SWS Web {version}</strong>
              </div>
            )}
            <label className="user-menu-row">
              <Icon name="palette" size={16} />
              <span>Giao diện menu</span>
              <span className="user-menu-choice">
                {/* Miniature sidebar: three items, the second one active. */}
                <span className="theme-preview" style={{ background: bg }} aria-hidden="true">
                  <i style={{ background: text }} />
                  <i className="active" style={{ background: active }} />
                  <i style={{ background: text }} />
                </span>
                <select value={theme} onChange={(e) => onTheme(e.target.value)}>
                  {THEMES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                </select>
              </span>
            </label>
            {languages.length > 1 && (
              <label className="user-menu-row">
                <Icon name="globe" size={16} />
                <span>Ngôn ngữ</span>
                <span className="user-menu-choice">
                  {/* Names of the languages in their own language. */}
                  <select value={getLanguage()} onChange={(e) => setLanguage(e.target.value)} translate="no">
                    {languages.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                  </select>
                </span>
              </label>
            )}
          </div>
          <button type="button" className="user-menu-item" onClick={() => { setOpen(false); setChangingPassword(true); }}>
            <Icon name="lock" size={16} />Đổi mật khẩu
          </button>
          <button type="button" className="user-menu-item danger" onClick={onLogout}><Icon name="logout" size={16} />Đăng xuất</button>
        </div>
      )}
      {changingPassword && (
        <ChangePasswordDialog userName={user.userName} onClose={() => setChangingPassword(false)}
          onChanged={() => toast('Đã đổi mật khẩu. Lần đăng nhập sau hãy dùng mật khẩu mới.')} />
      )}
    </div>
  );
}
