// Menu of the web application. Items are the buttons of frmMain (ConvertRibbonToFluent), regrouped by the work of the
// weighbridge: operation at the scales, reports, master data, system.
// perm: ObjectName of the button in SystemPermission; the item is shown when the group of the user has IsVisible = 1
// (CodeUnit.HideAccordionElements). scale: shown to GROUPSCALE / GROUPADMIN only, as the scale values of frmMain.
// Items without perm or scale are shown to everybody. A section without title has no header (the dashboard).
import { ANALYSIS } from '../features/analysis/AnalysisData';

export const MENU = [
  {
    title: '',
    items: [{ key: 'dashboard', label: 'Tổng quan trạm cân', icon: 'dashboard' }]
  },
  {
    title: 'Vận hành cân', // ribPageWeighbridge
    items: [
      { key: 'register', label: 'Đăng tài', icon: 'register', perm: 'bbiSWSRegister' },
      { key: 'weigh-in', label: 'Cân xe vào', icon: 'weighIn', perm: 'bbiSWSWeightIn', count: 'waitingIn' },
      { key: 'weigh-out', label: 'Cân xe ra', icon: 'weighOut', perm: 'bbiSWSWeightOut', count: 'waitingOut', tone: 'warning' },
      { key: 'scale-data', label: 'Dữ liệu cầu cân', icon: 'scale', scale: true }
    ]
  },
  {
    // ribPageWeighbridge, group "Báo cáo", then one page per analysis report (features/analysis), each with its own
    // right (inherited from "Báo cáo" until set in "Người dùng").
    title: 'Báo cáo',
    items: [
      { key: 'tickets', label: 'Danh sách cân xe', icon: 'report', perm: 'bbiSWSListWeight' },
      { key: 'reports', label: 'Báo cáo tổng hợp', icon: 'chart', perm: 'bbiSWSReport' },
      ...ANALYSIS.map((a) => ({ key: a.key, label: a.menu, icon: a.icon, perm: a.perm, report: a.type }))
    ]
  },
  {
    title: 'Danh mục', // RibbonPage1
    items: [
      { key: 'items', label: 'Vật tư', icon: 'box', perm: 'bbiSWSItem' },
      { key: 'partners', label: 'Nhà cung cấp', icon: 'users', perm: 'bbiSWSBusinessPartner' },
      { key: 'trucks', label: 'Xe', icon: 'truck', perm: 'bbiSWSItem' }
    ]
  },
  {
    title: 'Hệ thống', // RibbonPage1 "Cấu hình" + RibbonPage2 "Security"
    items: [
      { key: 'configure', label: 'Cấu hình hệ thống', icon: 'settings', perm: 'bbiSWSConfigure' },
      { key: 'employees', label: 'Nhân viên', icon: 'idCard', perm: 'bbiEmployee' },
      { key: 'users', label: 'Người dùng', icon: 'shield', perm: 'bbiUserList' }
    ]
  }
];

export const PAGES = Object.fromEntries(MENU.flatMap((section) => section.items.map((item) => [
  item.key, { ...item, section: section.title }
])));
export const DEFAULT_PAGE = 'dashboard';

const SCALE_GROUPS = /^(GROUPSCALE|GROUPADMIN)$/i;

// May the user open this page? permissions: { groupUser, visible: [ObjectName] } (null while loading: everything).
export function canSee(item, permissions) {
  if (!item) return false;
  if (!permissions) return true;
  if (item.scale) return SCALE_GROUPS.test(permissions.groupUser || '');
  if (!item.perm) return true;
  return permissions.visible.includes(item.perm);
}

// Menu of the user: hidden items removed, then empty sections.
export function menuFor(permissions) {
  return MENU
    .map((section) => ({ ...section, items: section.items.filter((item) => canSee(item, permissions)) }))
    .filter((section) => section.items.length);
}

export const canSeeScales = (permissions) => !permissions || SCALE_GROUPS.test(permissions.groupUser || '');
