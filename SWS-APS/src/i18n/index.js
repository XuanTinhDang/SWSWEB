// Language of the interface (VN / EN), as the buttons bbiLanguageVN / bbiLanguageEN of the desktop. The pages are
// written in Vietnamese; in English every text shown is replaced from the dictionary (en.js) when it appears, as
// Untils.ChangeLanguage translates the captions of a form. Data (names, items, plates) is not in the dictionary and
// stays as it is. Changing the language reloads the page (the desktop closes its forms).
import { EXACT, RULES } from './en';

const KEY = 'sws_lang';
export const LANGUAGES = [
  { code: 'VN', label: 'Tiếng Việt', perm: 'bbiLanguageVN' },
  { code: 'EN', label: 'English', perm: 'bbiLanguageEN' }
];

const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
// Language of this browser: the one chosen here, else Vietnamese.
export const getLanguage = () => (read() === 'EN' ? 'EN' : 'VN');
export const hasChosenLanguage = () => Boolean(read());

export function setLanguage(code, { reload = true } = {}) {
  const next = code === 'EN' ? 'EN' : 'VN';
  try { localStorage.setItem(KEY, next); } catch { /* blocked: this page only */ }
  if (reload && next !== current) window.location.reload();
}

const current = getLanguage();
export const isEnglish = () => current === 'EN';

// ---------- Text ----------

const VI = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const cache = new Map();

function translateCore(s) {
  if (!s) return s;
  const hit = cache.get(s);
  if (hit !== undefined) return hit;
  let out = Object.prototype.hasOwnProperty.call(EXACT, s) ? EXACT[s] : undefined;
  if (out === undefined && VI.test(s)) {
    for (const [rx, fn] of RULES) {
      const m = rx.exec(s);
      if (m) { out = fn(m, translateCore); break; }
    }
    // "A · B · C": each part.
    if (out === undefined && s.includes(' · ')) {
      const parts = s.split(' · ').map((p) => translateCore(p.trim()));
      out = parts.join(' · ');
    }
    // "Label:" / "Label *" / "· label" / "(label": the label.
    if (out === undefined) {
      const m = /^([·(\-–]\s*)?(.*?)(\s*[:*·)]+)?$/.exec(s);
      if (m && (m[1] || m[3]) && m[2] && Object.prototype.hasOwnProperty.call(EXACT, m[2])) out = `${m[1] || ''}${EXACT[m[2]]}${m[3] || ''}`;
    }
    // "Label: value" (parameters of a report, rows of a form): the label of the dictionary, then the value.
    if (out === undefined) {
      const m = /^([^:]{2,60}?):\s+(.+)$/s.exec(s);
      if (m && Object.prototype.hasOwnProperty.call(EXACT, m[1])) out = `${EXACT[m[1]]}: ${translateCore(m[2])}`;
    }
    // Several sentences (notes of the reports): each sentence.
    if (out === undefined) {
      const sentences = s.split(/(?<=\.)\s+(?=[\p{Lu}\d"(])/u);
      if (sentences.length > 1) {
        const parts = sentences.map((x) => translateCore(x));
        if (parts.some((p, i) => p !== sentences[i])) out = parts.join(' ');
      }
    }
  }
  if (out === undefined) out = s;
  if (cache.size > 20000) cache.clear();
  cache.set(s, out);
  return out;
}

// English of a text shown by the page (spaces around kept); the text itself in Vietnamese.
export function t(text) {
  if (current !== 'EN' || typeof text !== 'string' || !text.trim()) return text;
  const core = text.trim();
  const out = translateCore(core);
  if (out === core) return text;
  const lead = text.slice(0, text.indexOf(core.charAt(0)));
  const trail = text.slice(text.lastIndexOf(core.charAt(core.length - 1)) + 1);
  return lead + out + trail;
}

// ---------- Page ----------

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'label'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'NOSCRIPT']);
const skipped = (el) => !el || SKIP.has(el.nodeName) || Boolean(el.closest?.('[translate="no"]'));

function translateText(node) {
  if (skipped(node.parentElement)) return;
  const v = node.nodeValue;
  const tr = t(v);
  if (tr !== v) node.nodeValue = tr;
}
function translateAttrs(el) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v) { const tr = t(v); if (tr !== v) el.setAttribute(a, tr); }
  }
  if (el.nodeName === 'INPUT' && /^(button|submit|reset)$/i.test(el.type) && el.value) {
    const tr = t(el.value);
    if (tr !== el.value) el.value = tr;
  }
}
function translateTree(root) {
  if (root.nodeType === Node.TEXT_NODE) { translateText(root); return; }
  if (root.nodeType !== Node.ELEMENT_NODE || skipped(root)) return;
  translateAttrs(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeType === Node.ELEMENT_NODE && SKIP.has(n.nodeName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) translateText(n);
    else if (n.getAttribute('translate') !== 'no') translateAttrs(n);
  }
}

// In English, translates the page now and every text it shows later (React renders, toasts, answers of the API).
export function startTranslation() {
  document.documentElement.lang = current === 'EN' ? 'en' : 'vi';
  if (current !== 'EN') return;
  translateTree(document.documentElement);
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'childList') r.addedNodes.forEach(translateTree);
      else if (r.type === 'characterData') translateText(r.target);
      else if (r.type === 'attributes' && !skipped(r.target)) translateAttrs(r.target);
    }
  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
