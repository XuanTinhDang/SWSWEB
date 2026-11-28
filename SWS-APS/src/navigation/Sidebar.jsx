import { useEffect, useState } from 'react';
import Icon from '../components/icons';
import './sidebar.css';
import tfsLogo from '../assets/tfs-solution-logo.png';
import tfsLogoDark from '../assets/tfs-solution-logo-dark.png';

const COUNT_TEXT = { waitingIn: 'xe chờ cân vào', waitingOut: 'xe chờ cân ra' };

// Sections folded by the user (as the accordion of frmMain), kept in the browser.
const FOLD_KEY = 'sws_menu_folded';
const readFolded = () => { try { return JSON.parse(localStorage.getItem(FOLD_KEY) || '[]'); } catch { return []; } };
const writeFolded = (list) => { try { localStorage.setItem(FOLD_KEY, JSON.stringify(list)); } catch { /* blocked */ } };

// Menu of the user (menuFor in modules.js): sections with a foldable title, then their items.
export default function Sidebar({ menu, page, narrow, mobileOpen, counts, onNavigate, onCloseMobile }) {
  const [folded, setFolded] = useState(readFolded);
  useEffect(() => writeFolded(folded), [folded]);
  const toggle = (title) => setFolded((list) => (list.includes(title) ? list.filter((t) => t !== title) : [...list, title]));
  // The brand leads home: "Tổng quan trạm cân", or the first page of the menu for a group that cannot see it.
  const items = menu.flatMap((section) => section.items);
  const home = items.find((item) => item.key === 'dashboard') || items[0];
  return (
    <>
      {mobileOpen && <div className="sidebar-scrim" onClick={onCloseMobile} />}
      <aside className={`sidebar ${narrow ? 'narrow' : ''} ${mobileOpen ? 'mobile-open' : ''}`} aria-label="Menu">
        <div className="sidebar-header">
          <a className="sidebar-brand" href={home ? `#/${home.key}` : '#/'} title={home?.label}
            onClick={() => { if (home) onNavigate(home.key); onCloseMobile(); }}>
            <img className="sidebar-logo" src="/icon-64.png" alt="" />
            <div className="sidebar-brand-copy">
              <strong>SWS</strong>
              <span>Smart Weigh Bridge System</span>
            </div>
          </a>
        </div>
        <nav className="sidebar-nav">
          {menu.map((section, index) => {
            // The section of the page shown is always open.
            const open = !folded.includes(section.title) || section.items.some((i) => i.key === page);
            return (
              <ul key={section.title || index} className={`nav-section ${open ? '' : 'folded'}`}>
                {section.title && (
                  <li className="nav-title">
                    <button type="button" onClick={() => toggle(section.title)} aria-expanded={open}>
                      <span>{section.title}</span><Icon name="chevronDown" size={14} strokeWidth={2.2} />
                    </button>
                  </li>
                )}
                {index > 0 && <li className="nav-title-rule" aria-hidden="true" />}
                {section.items.map((item) => {
                  const count = item.count ? counts?.[item.count] : undefined;
                  const countText = COUNT_TEXT[item.count] || '';
                  const active = page === item.key;
                  return (
                    <li key={item.key} className="nav-item">
                      <a href={`#/${item.key}`} title={typeof count === 'number' ? `${item.label}: ${count} ${countText}` : item.label}
                        className={`nav-link ${active ? 'active' : ''}`}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => onNavigate(item.key)}>
                        <span className="nav-icon"><Icon name={item.icon} size={20} /></span>
                        <span className="nav-label">{item.label}</span>
                        {typeof count === 'number' && (
                          <span className={`nav-count ${item.tone ? `tone-${item.tone}` : ''} ${count === 0 ? 'is-zero' : ''}`} aria-label={`${count} ${countText}`}>{count}</span>
                        )}
                      </a>
                    </li>
                  );
                })}
              </ul>
            );
          })}
        </nav>
        <div className="sidebar-footer" title="SWS Web · TFS Solution IAS">
          {/* Company logo, as CMMS-APS; light letters on the dark menu themes (sidebar.css). */}
          <span className="sidebar-footer-brand">
            <img className="brand-light" src={tfsLogo} alt="TFS Solution IAS" />
            <img className="brand-dark" src={tfsLogoDark} alt="TFS Solution IAS" />
          </span>
          <Icon name="truck" size={16} className="sidebar-footer-icon" />
        </div>
      </aside>
    </>
  );
}
