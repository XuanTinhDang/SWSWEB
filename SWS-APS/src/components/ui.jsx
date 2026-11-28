// Shared building blocks (same classes as CMMS-APS): page header, dialogs, badges, stat cards, fields, tabs, toasts.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Icon from './icons';
import { statusTone } from './format';

export function PageHeader({ title, subtitle, actions, toolbar }) {
  return (
    <header className="ui-page-header">
      <div className="ui-page-heading">
        <h1 className="ui-page-title">{title}</h1>
        {subtitle && <p className="ui-page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="ui-page-actions">{actions}</div>}
      {toolbar && <div className="ui-page-toolbar">{toolbar}</div>}
    </header>
  );
}

export function Modal({ title, subtitle, size = '', onClose, footer, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="ui-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={`ui-modal ${size ? `ui-modal-${size}` : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="ui-modal-header">
          <div>
            <h2 className="ui-modal-title">{title}</h2>
            {subtitle && <p className="ui-modal-subtitle">{subtitle}</p>}
          </div>
          <button type="button" className="ui-modal-close" onClick={onClose} aria-label="Đóng"><Icon name="x" size={16} /></button>
        </div>
        <div className="ui-modal-body">{children}</div>
        {footer && <div className="ui-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function StatusBadge({ code, name }) {
  return <span className={`ui-badge ui-tone-${statusTone(code)}`}>{name || code}</span>;
}

export function StatCard({ icon, label, value, hint, tone = 'info' }) {
  return (
    <div className={`ui-stat-card ui-tone-${tone}`}>
      <span className="ui-stat-icon"><Icon name={icon} size={20} /></span>
      <div className="ui-stat-copy">
        <span className="ui-stat-label">{label}</span>
        <span className="ui-stat-value">{value}</span>
        {hint && <span className="ui-stat-hint">{hint}</span>}
      </div>
    </div>
  );
}

export function Field({ label, required, hint, className = '', children }) {
  return (
    <label className={`ui-field ${className}`}>
      <span className="ui-field-label">{label}{required && <span className="ui-required">*</span>}</span>
      {children}
      {hint && <span className="ui-field-hint">{hint}</span>}
    </label>
  );
}

export function SearchBox({ value, onChange, placeholder = 'Tìm kiếm...', inputRef, onKeyDown }) {
  return (
    <label className="ui-search">
      <Icon name="search" size={16} />
      <input ref={inputRef} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} placeholder={placeholder} />
    </label>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="ui-tabs" role="tablist">
      {tabs.map((tab) => (
        <button key={tab.key} type="button" role="tab" aria-selected={value === tab.key}
          className={`ui-tab ${value === tab.key ? 'active' : ''}`} onClick={() => onChange(tab.key)}>
          {tab.icon && <Icon name={tab.icon} size={16} />}
          {tab.label}
          {tab.count !== undefined && <span className="ui-tab-count">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Loading({ text = 'Đang tải dữ liệu...' }) {
  return <div className="ui-loading"><span className="ui-spinner" />{text}</div>;
}

export function ConfirmDialog({ title, message, confirmText = 'Xác nhận', danger, withReason, onConfirm, onClose }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    try { await onConfirm(reason); } finally { setBusy(false); }
  };
  return (
    <Modal title={title} size="sm" onClose={onClose} footer={(
      <>
        <button type="button" className="ui-btn" onClick={onClose}>Đóng</button>
        <button type="button" className={`ui-btn ${danger ? 'ui-btn-danger' : 'ui-btn-primary'}`} disabled={busy || (withReason && !reason.trim())} onClick={confirm}>
          {confirmText}
        </button>
      </>
    )}>
      <p style={{ margin: '0 0 12px', fontSize: 14 }}>{message}</p>
      {withReason && (
        <Field label="Lý do" required>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        </Field>
      )}
    </Modal>
  );
}

// ---------- Toasts ----------

const ToastContext = createContext(() => {});

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);
  const push = useCallback((message, tone = 'success') => {
    const id = nextId.current++;
    setToasts((list) => [...list, { id, message, tone }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), tone === 'danger' ? 6000 : 3500);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="ui-toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`ui-toast ui-tone-${t.tone}`}>
            <Icon name={t.tone === 'danger' ? 'alert' : t.tone === 'success' ? 'check' : 'info'} />
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
