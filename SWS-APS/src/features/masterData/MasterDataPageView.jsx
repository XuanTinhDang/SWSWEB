import { Loading, PageHeader, SearchBox, Tabs } from '../../components/ui';
import { CATALOGS } from './MasterDataData';

function Cell({ column, row }) {
  const value = column.value(row);
  if (column.kind === 'plate') return <td><span className="plate">{value}</span></td>;
  if (column.kind === 'code') return <td className="ui-code">{value}</td>;
  return <td className={column.kind === 'num' || column.kind === 'wrap' ? column.kind : ''}>{value}</td>;
}

const PAGE_TEXT = {
  items: { title: 'Vật tư', subtitle: 'Hàng hóa, nguyên liệu dùng khi đăng tài (bảng Item)' },
  partners: { title: 'Nhà cung cấp', subtitle: 'Khách hàng và nhà cung cấp (bảng BusinessPartner)' },
  trucks: { title: 'Xe', subtitle: 'Xe đã đăng tài, tải trọng và kích thước (bảng SWSTruck)' }
};

// single: one catalog opened from the menu (no tabs).
export default function MasterDataPageView({ kind, single, onKind, q, onQ, rows, loading }) {
  const catalog = CATALOGS[kind];
  const text = single ? PAGE_TEXT[kind] : { title: 'Danh mục', subtitle: 'Xe, khách hàng / nhà cung cấp và hàng hóa dùng khi đăng tài' };
  return (
    <div className="ui-page">
      <section className="ui-panel">
        <PageHeader
          title={text.title}
          subtitle={single && !loading ? `${text.subtitle} · ${rows.length} dòng` : text.subtitle}
          toolbar={(
            <>
              {!single && (
                <Tabs value={kind} onChange={onKind}
                  tabs={Object.entries(CATALOGS).map(([key, c]) => ({ key, label: c.label, icon: c.icon, count: key === kind && !loading ? rows.length : undefined }))} />
              )}
              <div className="ui-page-toolbar-end">
                <SearchBox value={q} onChange={onQ} placeholder={`Tìm ${catalog.label.toLowerCase()}...`} />
              </div>
            </>
          )}
        />
        <div style={{ flex: 1, minHeight: 0, display: 'flex', padding: 'var(--ui-gap) var(--ui-gutter)' }}>
          {loading ? <Loading /> : (
            <div className="ui-table-wrap">
              <table className="ui-table">
                <thead><tr>{catalog.columns.map((c) => <th key={c.label} className={c.kind === 'num' ? 'num' : ''}>{c.label}</th>)}</tr></thead>
                <tbody>
                  {rows.length === 0 && <tr><td colSpan={catalog.columns.length} className="ui-empty">Không có dữ liệu.</td></tr>}
                  {rows.map((r) => (
                    <tr key={catalog.keyOf(r)}>
                      {catalog.columns.map((c) => <Cell key={c.label} column={c} row={r} />)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
