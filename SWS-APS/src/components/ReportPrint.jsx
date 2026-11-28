// Printed report ("In báo cáo" of Báo cáo tổng hợp and the analysis reports): logo and company (StCompanyInformation, as
// the printed ticket), title, parameters, the table, then the place, date and signatures. Hidden on the screen; only
// this part is printed, A4 landscape (app.css .report-print).
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api/client';
import { fmtDateTime } from './format';
import { companyPhone } from './ticket/TicketPrintData';

let companyRequest = null;
// Company of the plant, read once per session.
export function useCompany() {
  const [company, setCompany] = useState(null);
  useEffect(() => {
    let alive = true;
    companyRequest = companyRequest || api('/company').catch(() => { companyRequest = null; return null; });
    companyRequest.then((c) => { if (alive) setCompany(c); });
    return () => { alive = false; };
  }, []);
  return company;
}

const two = (n) => String(n).padStart(2, '0');

function contactLine(company) {
  const parts = [companyPhone(company)];
  if (company?.EMail) parts.push(`Email: ${company.EMail}`);
  if (company?.HomePage) parts.push(`Website: ${String(company.HomePage).replace(/^https?:\/\//, '').replace(/\/$/, '')}`);
  return parts.filter(Boolean).join('   ');
}

// Prints the page with the report as document title: the name proposed for "Lưu dưới dạng PDF" (the browser header,
// where the title "SWS - Smart Weigh Bridge System" used to appear, is removed by the zero page margin in app.css).
// "Báo cáo <name> 27-11-2026".
export const printTitle = (name) => {
  const d = new Date();
  return `Báo cáo ${name} ${two(d.getDate())}-${two(d.getMonth() + 1)}-${d.getFullYear()}`;
};

export function printReport(title) {
  const previous = document.title;
  const restore = () => { document.title = previous; window.removeEventListener('afterprint', restore); };
  document.title = title;
  window.addEventListener('afterprint', restore);
  window.print();
}

export default function ReportPrint({ title, subtitle, note, user, children }) {
  const company = useCompany();
  const now = new Date();
  const place = company?.Address2 ? `${company.Address2}, ` : '';
  // Placed directly in <body> (as the printed ticket): the named page "report" (A4 landscape, app.css) applies only to a
  // box in the flow of the document, and the application is then hidden instead of covered.
  // The page has no margin (so the browser prints no header / footer); the empty first and last rows of this frame are
  // repeated on every page and give it its top and bottom margins.
  return createPortal(
    <div className="report-print" aria-hidden="true">
      <table className="rp-frame">
        <thead><tr><td><div className="rp-gap" /></td></tr></thead>
        <tfoot><tr><td><div className="rp-gap" /></td></tr></tfoot>
        <tbody>
          <tr>
            <td>
              <header className="rp-head">
                <img className="rp-logo" src="/report-logo.jpg" alt="BAF" />
                <div className="rp-company">
                  <strong>{company?.Name || ''}</strong>
                  {company?.Address && <span>Địa chỉ: {company.Address}</span>}
                  {contactLine(company) && <span>{contactLine(company)}</span>}
                </div>
                <div className="rp-meta">
                  <span>Ngày in: {fmtDateTime(now)}</span>
                  {user && <span>Người in: {user.fullName || user.userName}</span>}
                </div>
              </header>

              <h1 className="rp-title">{title}</h1>
              {subtitle && <p className="rp-sub">{subtitle}</p>}
              {children}
              {note && <div className="rp-note">Ghi chú: {note}</div>}

              <footer className="rp-sign">
                <div>
                  <b>Người kiểm tra</b>
                  <i>(Ký, ghi rõ họ tên)</i>
                </div>
                <div>
                  <span className="rp-date">{place}ngày {two(now.getDate())} tháng {two(now.getMonth() + 1)} năm {now.getFullYear()}</span>
                  <b>Người lập báo cáo</b>
                  <i>(Ký, ghi rõ họ tên)</i>
                  <span className="rp-name">{user?.fullName || ''}</span>
                </div>
              </footer>
            </td>
          </tr>
        </tbody>
      </table>
    </div>,
    document.body
  );
}
