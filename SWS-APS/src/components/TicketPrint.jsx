// "PHIẾU CÂN XE" as the desktop prints it (rptSWS_WeighOrderA4/A5 and rptSWS_WeighOrderDeliveryA4/A5): 3 copies
// (Liên 1: Lưu trữ, Liên 2: Kế toán, Liên 3: NCC/KH), A5 landscape or A4 portrait. Preview in a dialog; the pages are
// printed by the browser from a copy placed directly in <body> (the application is not printed).
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import qrcode from 'qrcode-generator';
import { Loading, Modal } from './ui';
import Icon from './icons';
import { printReport } from './ReportPrint';
import {
  COPIES, companyPhone, fmtDay, fmtDayTime, fmtWeight, getTicketPrint, lineWeight, qrText, signLine, ticketLayout, weightsOf
} from './ticket/TicketPrintData';

function QrCode({ text }) {
  const src = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createDataURL(4, 0);
  }, [text]);
  return <img className="tk-qr" src={src} alt={text} />;
}

// One copy (one page) of the ticket.
function TicketPage({ data, layout, copy }) {
  const { register: r, lines, company } = data;
  const receipt = layout.kind === 'receipt';
  const w = weightsOf(r, lines);
  return (
    <section className={`tk-page tk-${layout.paper.toLowerCase()}`}>
      <header className="tk-head">
        <img className="tk-logo" src="/report-logo.jpg" alt="BAF" />
        <div className="tk-company">
          <strong>{company?.Name || ''}</strong>
          <span>{company?.Address || ''}</span>
          {companyPhone(company) && <span>{companyPhone(company)}</span>}
        </div>
        <QrCode text={qrText(r)} />
      </header>

      <div className="tk-title">
        <h1>PHIẾU CÂN XE</h1>
        <span>{copy}</span>
      </div>

      <table className="tk-info">
        <tbody>
          <tr>
            <th>Phiếu cân:</th><td><b>{r.RegisterId}</b></td>
            <th>Tài xế:</th><td>{r.Driver}</td>
            <th>Ngày lập:</th><td>{fmtDay(r.RegisterDate)}</td>
          </tr>
          <tr>
            <th>Loại phiếu:</th><td>{r.TypeName}</td>
            <th>Số xe:</th><td><b>{r.LicensePlateNumber}</b></td>
            <th>Phiếu đăng tài:</th><td>{r.SeqNumber}</td>
          </tr>
          <tr>
            <th>Thời gian cân vào:</th><td>{fmtDayTime(r.W1_StartDate)}</td>
            <th>Thời gian cân ra:</th><td>{fmtDayTime(r.W2_EndDate)}</td>
            <th>Ghi chú:</th><td>{r.Description}</td>
          </tr>
        </tbody>
      </table>

      <table className="tk-lines">
        <thead>
          <tr>
            <th className="tk-c">Stt</th><th>Mã hàng</th><th>Tên hàng</th><th className="tk-c">Đơn vị tính</th>
            {receipt && <th className="tk-n">T/lượng trừ bì</th>}
            <th className="tk-n">T/lượng hàng hóa</th><th>Đối tác</th><th>Ghi chú</th>
          </tr>
        </thead>
        <tbody>
          {lines.length === 0 && <tr><td colSpan={receipt ? 8 : 7} className="tk-c">Không có dòng hàng</td></tr>}
          {lines.map((l, i) => (
            <tr key={`${l.LineId}-${l.ItemNo}-${i}`}>
              <td className="tk-c">{i + 1}</td>
              <td>{l.ItemNo}</td>
              <td>{l.ItemName}</td>
              <td className="tk-c">{l.UOMName || l.UOM}</td>
              {receipt && <td className="tk-n">{fmtWeight(l.QTare)}</td>}
              <td className="tk-n">{fmtWeight(lineWeight(l, lines, layout.kind))}</td>
              <td>{l.BusinessName}</td>
              <td>{l.Description}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="tk-sum">
        <tbody>
          <tr><th>Trọng lượng cân xe vào:</th><td>{fmtWeight(w.w1)}</td></tr>
          <tr><th>Trọng lượng cân xe ra:</th><td>{fmtWeight(w.w2)}</td></tr>
          {receipt && <tr><th>Trọng lượng trừ bì:</th><td>{fmtWeight(w.tare)}</td></tr>}
          <tr className="tk-goods"><th>{receipt ? 'Trọng lượng hàng:' : 'Trọng lượng hàng và bì:'}</th><td>{fmtWeight(w.goods)}</td></tr>
        </tbody>
      </table>

      <p className="tk-sign-line">{signLine(company, r)}</p>
      <div className="tk-signs">
        {['Khách hàng', 'Kiểm soát viên', 'Thủ kho', 'Người cân'].map((role, i) => (
          <div key={role}>
            <b>{role}</b>
            <small>(Ký, ghi rõ họ tên)</small>
            <span className="tk-sign-name">{i === 0 ? r.Driver : ''}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function TicketPrint({ row, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [paper, setPaper] = useState('auto'); // auto | A5 | A4
  const [copies, setCopies] = useState([0, 1, 2]);

  useEffect(() => {
    let alive = true;
    setData(null);
    setError('');
    getTicketPrint(row.RegisterId)
      .then((d) => { if (alive) setData(d); })
      .catch((err) => { if (alive) setError(err.message); });
    return () => { alive = false; };
  }, [row.RegisterId]);

  const auto = data ? ticketLayout(data.register, data.lines) : null;
  const layout = auto ? { ...auto, paper: paper === 'auto' ? auto.paper : paper } : null;
  const chosen = COPIES.filter((_, i) => copies.includes(i));
  const toggleCopy = (i) => setCopies((list) => (list.includes(i) ? list.filter((x) => x !== i) : [...list, i].sort()));
  const formName = layout ? `${layout.kind === 'receipt' ? 'Phiếu cân nhập (có trừ bì)' : 'Phiếu cân xuất / hàng có quy cách'} · ${layout.paper === 'A5' ? 'A5 ngang' : 'A4 dọc'}` : '';

  return (
    <>
      <Modal title="Phiếu cân xe" subtitle={data ? `${data.register.RegisterId} · ${data.register.LicensePlateNumber} · ${formName}` : row.RegisterId} size="lg" onClose={onClose}
        footer={(
          <>
            <div className="tk-options">
              <label>Khổ giấy
                <select value={paper} onChange={(e) => setPaper(e.target.value)}>
                  <option value="auto">Tự động{auto ? ` (${auto.paper})` : ''}</option>
                  <option value="A5">A5 ngang</option>
                  <option value="A4">A4 dọc</option>
                </select>
              </label>
              {COPIES.map((c, i) => (
                <label key={c} className="tk-copy-pick"><input type="checkbox" checked={copies.includes(i)} onChange={() => toggleCopy(i)} />Liên {i + 1}</label>
              ))}
            </div>
            <button type="button" className="ui-btn" onClick={onClose}>Đóng</button>
            <button type="button" className="ui-btn ui-btn-primary" onClick={() => printReport(`Phiếu cân ${data.register.RegisterId}`)} disabled={!data || !chosen.length}>
              <Icon name="printer" size={16} />In {chosen.length} liên
            </button>
          </>
        )}>
        {error ? <div className="ui-alert ui-tone-danger"><Icon name="alert" size={16} />{error}</div>
          : !data ? <Loading /> : (
            <div className="tk-preview">
              {chosen.length === 0 && <p className="ui-section-note">Chọn ít nhất một liên để in.</p>}
              {chosen.map((copy) => <TicketPage key={copy} data={data} layout={layout} copy={copy} />)}
            </div>
          )}
      </Modal>
      {data && chosen.length > 0 && createPortal(
        <div className={`tk-pages tk-pages-${layout.paper.toLowerCase()}`}>
          {chosen.map((copy) => <TicketPage key={copy} data={data} layout={layout} copy={copy} />)}
        </div>,
        document.body
      )}
    </>
  );
}
