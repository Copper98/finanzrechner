// UI-Hilfen: Escaping, Formatierung, Dialoge, Meldungen

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const moneyFmt = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const numFmt = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function money(cents) {
  return moneyFmt.format((cents || 0) / 100);
}

export function num(v, digits = 2) {
  if (v == null || isNaN(v)) return '–';
  return new Intl.NumberFormat('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
}

export function centsToInput(cents) {
  return numFmt.format(Math.abs(cents || 0) / 100);
}

// "1.234,56" / "1234.56" / "-12,5 €" -> Cent (ganzzahlig) oder null
export function parseAmount(str) {
  if (typeof str === 'number') return Math.round(str * 100);
  let s = String(str || '').trim().replace(/\s|€|EUR/gi, '');
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.endsWith('-')) { neg = true; s = s.slice(0, -1); }
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1); }
  if (s.startsWith('+')) s = s.slice(1);
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
  else if (lastDot > lastComma && lastComma >= 0) s = s.replace(/,/g, '');
  else if (lastDot >= 0 && lastComma < 0) {
    // Nur Punkte: "1.234" (Tausender) vs. "12.50" (Dezimal)
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  }
  if (!/^\d*\.?\d*$/.test(s) || s === '' || s === '.') return null;
  const v = Math.round(parseFloat(s) * 100);
  return neg ? -v : v;
}

export function todayISO() {
  const d = new Date();
  return isoDate(d);
}

export function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

export function monthLabel(ym, short = false) {
  const [y, m] = ym.split('-').map(Number);
  return short ? `${MONTHS_SHORT[m - 1]} ${String(y).slice(2)}` : `${MONTHS[m - 1]} ${y}`;
}

export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function daysInMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export function fileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
  return (bytes / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB';
}

// ---------- Meldungen ----------

export function toast(msg, kind = 'info') {
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.setAttribute('role', 'status');
  el.textContent = msg;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.classList.add('out'), 3200);
  setTimeout(() => el.remove(), 3700);
}

// ---------- Dialoge ----------

export function modal({ title, body, actions = [], wide = false, onOpen }) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <div class="modal ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <header class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Schließen">✕</button></header>
        <div class="modal-body">${body}</div>
        ${actions.length ? `<footer class="modal-foot">${actions.map((a, i) => `<button class="btn ${a.kind || ''}" data-act="${i}">${esc(a.label)}</button>`).join('')}</footer>` : ''}
      </div>`;
    const close = (v) => {
      wrap.remove();
      document.removeEventListener('keydown', onKey);
      resolve(v);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') close(null);
    };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('click', async (e) => {
      if (e.target === wrap || e.target.closest('[data-close]')) return close(null);
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const a = actions[+btn.dataset.act];
      if (a.onClick) {
        const r = await a.onClick(wrap.querySelector('.modal'));
        if (r === false) return;
        close(r === undefined ? a.value ?? true : r);
      } else close(a.value ?? true);
    });
    document.body.appendChild(wrap);
    const root = wrap.querySelector('.modal');
    if (onOpen) onOpen(root, close);
    const first = root.querySelector('input:not([type=hidden]), select, textarea');
    if (first && !matchMedia('(pointer: coarse)').matches) first.focus();
  });
}

export function confirmDialog(text, okLabel = 'OK', danger = false) {
  return modal({
    title: 'Bitte bestätigen',
    body: `<p>${esc(text)}</p>`,
    actions: [
      { label: 'Abbrechen', value: false },
      { label: okLabel, kind: danger ? 'danger' : 'primary', value: true },
    ],
  }).then((v) => !!v);
}

export function passwordDialog(title, text) {
  return modal({
    title,
    body: `<p>${esc(text)}</p><label class="field"><span>Passwort</span><input type="password" name="pw" autocomplete="current-password"></label>`,
    actions: [
      { label: 'Abbrechen', value: null },
      { label: 'OK', kind: 'primary', onClick: (m) => m.querySelector('[name=pw]').value || false },
    ],
    onOpen: (m, close) => {
      m.querySelector('[name=pw]').addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.value) close(e.target.value);
      });
    },
  });
}

export function formData(root) {
  const out = {};
  root.querySelectorAll('[name]').forEach((el) => {
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else out[el.name] = el.value;
  });
  return out;
}

export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function pickFile(accept, multiple = false) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = 'none';
    input.addEventListener('change', () => {
      resolve(multiple ? Array.from(input.files) : input.files[0] || null);
      input.remove();
    });
    document.body.appendChild(input);
    input.click();
  });
}

// Nur Dateien (keine Fotomediathek/Kamera) im Auswahlmenü anbieten – wichtig fürs iPhone
export const TRESOR_ACCEPT = '.finanztresor,application/octet-stream,application/json';
