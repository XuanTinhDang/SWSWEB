// Plans of the trucks in the WMS database (SO for deliveries, PO for receipts), as WMSCtrl.GetListSO_POInWMS:
// procedure usp_WMS_GetListItemInSWS @DocumentNo = <plate>, @Type = 2 (SO) | 3 (PO).
const { wmsQuery, wmsTransaction, wmsConfigured } = require('../db');
const { isSalesType, normalizePlate } = require('./rules');

const str = (v) => (v === null || v === undefined ? '' : String(v));

// One line of a plan, whatever the exact columns of the procedure.
function normalize(row) {
  return {
    Id: Number(row.Id ?? row.LineId ?? 0),
    OrderNo: str(row.SO ?? row.PO ?? row.OrderNo),
    DocumentNo: str(row.RegisterId ?? row.DocumentNo),
    DocumentDate: row.DocumentDate || null,
    ItemNo: str(row.ItemNo),
    ItemName: str(row.ItemName),
    UOM: str(row.UOM),
    Qty: Number(row.Qty) || 0,
    BusinessNo: str(row.BusinessNo),
    BusinessName: str(row.BusinessName),
    LicenseNo: str(row.LicenseNo),
    SampleFirst: str(row.SampleFirst),
    QCPassSampleFirst: str(row.QCPassSampleFirst),
    SampleSecond: str(row.SampleSecond),
    QCPassSampleSecond: str(row.QCPassSampleSecond),
    ExpectedQty: Number(row.ExpectedQty) || 0,
    BagSize: Number(row.BagSize) || 0,
    BagCount: Number(row.BagCount) || 0,
    QTare: Number(row.QTare) || 0,
    Receiver: str(row.Receiver)
  };
}

// Message of frmSWS_SelectSO_PO when the truck has no plan.
function noPlanMessage(registerType, plate) {
  return isSalesType(registerType)
    ? `Đơn bán hàng chưa được duyệt hoặc xe ${plate} không có trong kế hoạch, vui lòng liên hệ phòng bán hàng`
    : `Đơn mua hàng chưa được duyệt hoặc xe ${plate} không có trong kế hoạch nhập hàng, vui lòng liên hệ phòng thu mua`;
}

// { configured, type: 'SO' | 'PO', lines, error }
async function getPlan(repo, plate, registerType) {
  const lpn = normalizePlate(plate);
  const type = isSalesType(registerType) ? 'SO' : 'PO';
  if (repo.mode === 'demo') return { configured: true, type, lines: repo.demoWmsPlan(lpn, registerType) };
  if (!wmsConfigured) return { configured: false, type, lines: [] };
  try {
    const rows = await wmsQuery('EXEC usp_WMS_GetListItemInSWS @DocumentNo = @lpn, @Type = @type', { lpn, type: type === 'SO' ? 2 : 3 });
    const lines = rows.map(normalize);
    // The SO query returns BusinessName = '': the name of the customer is read from Customer (as the delivery lines do).
    const missing = [...new Set(lines.filter((l) => !l.BusinessName && l.BusinessNo).map((l) => l.BusinessNo))];
    if (missing.length) {
      try {
        const names = await wmsQuery(
          `SELECT Code, Name FROM Customer WHERE Code IN (${missing.map((_, i) => `@c${i}`).join(', ')})`,
          Object.fromEntries(missing.map((code, i) => [`c${i}`, code]))
        );
        const byCode = new Map(names.map((n) => [String(n.Code).trim(), n.Name]));
        lines.forEach((l) => { if (!l.BusinessName) l.BusinessName = byCode.get(l.BusinessNo) || ''; });
      } catch (err) {
        console.warn('[wms] customer names:', err.message);
      }
    }
    return { configured: true, type, lines };
  } catch (err) {
    console.warn('[wms]', err.message);
    return { configured: true, type, lines: [], error: `Không đọc được kế hoạch WMS: ${err.message}` };
  }
}

// Warehouse orders of a register for "Cân xe ra" (frmSWS_WeightOut.InsertItem / GetlistItemByWMS): receive order
// lines (type 0, with QTare = tare deducted) or delivery lines (type 1), linked by Code2 = RegisterId, still open.
async function getOrderLines(repo, registerId, registerType) {
  const type = isSalesType(registerType) ? 1 : 0;
  if (repo.mode === 'demo') return { configured: true, lines: repo.demoOrderLines(registerId, registerType) };
  if (!wmsConfigured) return { configured: false, lines: [] };
  try {
    const rows = await wmsQuery('EXEC usp_WMS_GetListItemInSWS @DocumentNo = @registerId, @Type = @type', { registerId, type });
    return { configured: true, lines: rows.map(normalize) };
  } catch (err) {
    console.warn('[wms]', err.message);
    return { configured: true, lines: [], error: `Không đọc được lệnh kho WMS: ${err.message}` };
  }
}

// WMS_WRITEBACK in .env: on (default) = write as the desktop, dryrun = run the statements and roll them back (the result
// says what would be written), off = do not touch WMS.
function writeBackMode() {
  const value = String(process.env.WMS_WRITEBACK || 'on').trim().toLowerCase();
  if (/^(0|off|false|no)$/.test(value)) return 'off';
  if (/^(dry|dryrun|dry-run|test)$/.test(value)) return 'dryrun';
  return 'on';
}

// After "Cân xe ra" (frmSWS_WeightOut.btnSaveEnd_Click), the net weight goes back to the warehouse order of the register:
//  1. WMS_UpdateItem: header BranchNo = net, WHERE Code2 = RegisterId (delivery header for sales 200/201, else receive);
//  2. usp_WMS_CheckListItemInWMS @Type, @Code2: with exactly one line, unless UOM = CAI, when Netweight = 0 or the order
//     code ends with B01, WMS_UpdateListDeatilInWMS: ReceiveQty = net on the line(s) of that order.
// Type = 0 for sales, 1 for receipts, as the desktop. Unlike the desktop (one transaction per statement), all the
// statements run in one transaction, so the warehouse never gets the header without the line.
// The SWS ticket is already saved: errors are returned as warnings, never thrown.
async function writeBack(repo, { registerId, registerType, net }, { mode = writeBackMode() } = {}) {
  const code2 = String(registerId || '').trim().toUpperCase();
  const type = isSalesType(registerType) ? 0 : 1;
  const result = { mode, type, registerId: code2, net, header: 0, lines: 0, orderCode: '', notes: [], warnings: [] };
  if (mode === 'off') { result.notes.push('Không ghi WMS (WMS_WRITEBACK=off)'); return result; }
  if (repo.mode === 'demo') { result.notes.push('Chế độ demo: không ghi WMS'); return result; }
  if (!wmsConfigured) { result.warnings.push('Chưa cấu hình kết nối WMS: kho chưa nhận được khối lượng'); return result; }
  const headerTable = type === 0 ? 'WMSDeliveryFinishedGoodsOrderHeader' : 'WMSReceiveOrderHeader';
  const lineTable = type === 0 ? 'WMSDeliveryFinishedGoodsOrderLine' : 'WMSReceiveOrderLine';
  const qtyNet = Math.round(Number(net) || 0);
  try {
    await wmsTransaction(async (q) => {
      const [updated] = await q(
        `UPDATE dbo.${headerTable} SET BranchNo = @qtyNet WHERE Code2 = @code2; SELECT @@ROWCOUNT AS n`,
        // Text of the desktop field (mask n0): "26,520", "150".
        { qtyNet: String(qtyNet).replace(/\B(?=(\d{3})+(?!\d))/g, ','), code2 }
      );
      result.header = Number(updated?.n) || 0;
      if (!result.header) result.warnings.push(`WMS không có lệnh ${type === 0 ? 'xuất' : 'nhập'} kho nào cho phiếu ${code2}`);

      const rows = await q('EXEC usp_WMS_CheckListItemInWMS @Type = @type, @Code2 = @code2', { type, code2 });
      if (rows.length !== 1) {
        if (rows.length > 1) result.notes.push(`Lệnh kho có ${rows.length} dòng hàng: khối lượng chỉ ghi ở đầu phiếu (như desktop)`);
        return;
      }
      const row = rows[0];
      const orderCode = str(row.Code).trim();
      result.orderCode = orderCode;
      if (str(row.UOM).trim().toUpperCase() === 'CAI') {
        result.notes.push(`Mặt hàng ${str(row.ItemNo)} tính theo cái: không ghi số lượng dòng hàng`);
        return;
      }
      if (Math.round(Number(row.Netweight) || 0) === 0 || orderCode.endsWith('B01')) {
        const [line] = await q(
          `UPDATE dbo.${lineTable} SET ReceiveQty = @qtyNet, EditDate = GETDATE() WHERE Code = @orderCode; SELECT @@ROWCOUNT AS n`,
          { qtyNet, orderCode }
        );
        result.lines = Number(line?.n) || 0;
        if (mode === 'dryrun') {
          // What the warehouse would hold, read inside the transaction before it is rolled back.
          result.preview = await q(
            `SELECT h.Code, h.BranchNo, l.ItemNo, l.ReceiveQty FROM dbo.${headerTable} h
               LEFT JOIN dbo.${lineTable} l ON l.Code = h.Code WHERE h.Code2 = @code2`, { code2 });
        }
      } else {
        result.notes.push(`Phiếu ${orderCode} có mã hàng có quy cách và không phải mã *B01: không ghi số lượng dòng hàng`);
      }
    }, { rollback: mode === 'dryrun' });
  } catch (err) {
    result.header = 0;
    result.lines = 0;
    result.warnings.push(`Không ghi được khối lượng sang WMS: ${err.message}`);
  }
  const log = `[wms] ${mode} ${code2} type ${type} net ${net}: header ${result.header}, lines ${result.lines}` +
    `${result.orderCode ? ` (${result.orderCode})` : ''}${[...result.warnings, ...result.notes].map((m) => ` | ${m}`).join('')}`;
  if (result.warnings.length) console.warn(log); else console.log(log);
  return result;
}

module.exports = { getPlan, getOrderLines, noPlanMessage, writeBack, writeBackMode };
