import * as V from '../vault.js';
import * as F from '../finance.js';
import * as CSV from '../csv.js';
import { esc, money, parseAmount, fmtDate, toast, pickFile } from '../ui.js';

let st = null; // { name, rows, header, headerIdx, map, preview }

const FIELDS = [
  ['date', 'Datum *'],
  ['amount', 'Betrag (mit Vorzeichen)'],
  ['credit', 'oder: Betrag Eingang/Haben'],
  ['debit', 'oder: Betrag Ausgang/Soll'],
  ['counterparty', 'Empfänger / Auftraggeber'],
  ['description', 'Verwendungszweck'],
];

export function render(root) {
  if (!st) return renderStart(root);
  return renderMapping(root);
}

function renderStart(root) {
  root.innerHTML = `
    <div class="page-head"><h1>Kontoauszug importieren</h1></div>
    <section class="card">
      <p>Lade im Online-Banking deinen Kontoauszug als <strong>CSV-Datei</strong> herunter (meist unter „Umsätze“ → „Export“ → „CSV“) und wähle sie hier aus.
      Die Datei wird nur auf diesem Gerät gelesen und nirgendwohin geschickt.</p>
      <button class="btn primary" data-pick>CSV-Datei auswählen</button>
      <p class="muted small">Funktioniert mit den üblichen Formaten von Sparkasse, Volksbank, ING, DKB, comdirect, N26, Commerzbank, Postbank u. a. Doppelte Buchungen werden erkannt und nicht erneut angelegt.</p>
    </section>`;
  root.querySelector('[data-pick]').addEventListener('click', async () => {
    const file = await pickFile('.csv,text/csv,text/plain');
    if (!file) return;
    try {
      const text = CSV.decode(await file.arrayBuffer());
      const delim = CSV.detectDelimiter(text);
      const rows = CSV.parse(text, delim);
      if (rows.length < 1) throw new Error('Die Datei enthält keine Zeilen.');
      const headerIdx = CSV.findHeader(rows);
      const ncols = Math.max(...rows.map((r) => r.length));
      const header = headerIdx >= 0 ? rows[headerIdx] : Array.from({ length: ncols }, (_, i) => `Spalte ${i + 1}`);
      const dataRows = rows.slice(headerIdx + 1).filter((r) => r.length >= Math.min(header.length, 3));
      st = { name: file.name, header, rows: dataRows, map: CSV.guessMapping(header) };
      render(root);
    } catch (e) {
      toast('Datei konnte nicht gelesen werden: ' + e.message, 'error');
    }
  });
}

function buildPreview() {
  const { map, rows } = st;
  const existing = new Set(V.list('transactions').map((t) => t.importHash || F.importHash(t)));
  const out = [];
  for (const r of rows) {
    const date = CSV.parseDate(r[map.date]);
    let amount = null;
    if (map.amount >= 0) amount = parseAmount(r[map.amount]);
    else {
      const c = map.credit >= 0 ? parseAmount(r[map.credit]) : null;
      const d = map.debit >= 0 ? parseAmount(r[map.debit]) : null;
      if (c) amount = Math.abs(c);
      else if (d) amount = -Math.abs(d);
    }
    if (!date || amount == null || amount === 0) continue;
    const t = {
      date,
      amount,
      counterparty: map.counterparty >= 0 ? r[map.counterparty] : '',
      description: map.description >= 0 ? r[map.description].replace(/\s+/g, ' ') : '',
    };
    t.importHash = F.importHash(t);
    t.duplicate = existing.has(t.importHash);
    t.categoryId = F.suggestCategory(`${t.counterparty} ${t.description}`, amount);
    t.selected = !t.duplicate;
    out.push(t);
  }
  return out;
}

function renderMapping(root) {
  st.preview = buildPreview();
  const p = st.preview;
  const sel = p.filter((t) => t.selected);
  const dup = p.filter((t) => t.duplicate).length;
  const cats = V.list('categories');
  root.innerHTML = `
    <div class="page-head"><h1>Import: ${esc(st.name)}</h1><button class="btn" data-cancel>Abbrechen</button></div>
    <section class="card">
      <h2>1. Spalten zuordnen</h2>
      <p class="muted small">Die Zuordnung ist schon vorausgefüllt. Prüfe kurz, ob sie stimmt.</p>
      <div class="map-grid">
        ${FIELDS.map(([k, label]) => `<label class="field"><span>${label}</span><select data-map="${k}"><option value="-1">–</option>${st.header.map((h, i) => `<option value="${i}" ${st.map[k] === i ? 'selected' : ''}>${esc(h || `Spalte ${i + 1}`)}</option>`).join('')}</select></label>`).join('')}
      </div>
    </section>
    <section class="card">
      <div class="card-head"><h2>2. Vorschau</h2><span class="muted small">${p.length} erkannt · ${dup} schon vorhanden</span></div>
      ${p.length ? `<div class="table-wrap"><table class="table">
        <thead><tr><th><input type="checkbox" data-all ${sel.length === p.length ? 'checked' : ''} aria-label="Alle auswählen"></th><th>Datum</th><th>Empfänger / Zweck</th><th class="r">Betrag</th><th>Kategorie</th></tr></thead>
        <tbody>${p.map((t, i) => `<tr class="${t.duplicate ? 'dup' : ''}">
          <td><input type="checkbox" data-i="${i}" ${t.selected ? 'checked' : ''} aria-label="Auswählen"></td>
          <td>${fmtDate(t.date)}</td>
          <td><div class="cell-main">${esc(t.counterparty || '–')}${t.duplicate ? ' <span class="badge">schon vorhanden</span>' : ''}</div><div class="cell-sub">${esc(t.description.slice(0, 90))}</div></td>
          <td class="r num ${t.amount >= 0 ? 'pos' : 'neg'}">${money(t.amount)}</td>
          <td><select data-cat="${i}" aria-label="Kategorie"><option value="">Ohne</option>${cats.filter((c) => (t.amount < 0 ? c.type === 'expense' : c.type === 'income')).map((c) => `<option value="${esc(c.id)}" ${c.id === t.categoryId ? 'selected' : ''}>${esc(c.icon)} ${esc(c.name)}</option>`).join('')}</select></td>
        </tr>`).join('')}</tbody></table></div>` : '<p class="muted">Mit dieser Zuordnung wurden keine Buchungen erkannt. Bitte Datum und Betrag-Spalte prüfen.</p>'}
    </section>
    <div class="row end sticky-actions"><button class="btn primary" data-import ${sel.length ? '' : 'disabled'}>${sel.length} Buchungen importieren</button></div>`;

  root.querySelector('[data-cancel]').addEventListener('click', () => { st = null; location.hash = '#/buchungen'; });
  root.querySelectorAll('[data-map]').forEach((s) => s.addEventListener('change', () => { st.map[s.dataset.map] = +s.value; renderMapping(root); }));
  const btn = root.querySelector('[data-import]');
  const updateBtn = () => { const n = st.preview.filter((t) => t.selected).length; btn.textContent = `${n} Buchungen importieren`; btn.disabled = !n; };
  root.querySelectorAll('[data-i]').forEach((c) => c.addEventListener('change', () => { st.preview[+c.dataset.i].selected = c.checked; updateBtn(); }));
  const all = root.querySelector('[data-all]');
  if (all) all.addEventListener('change', () => { st.preview.forEach((t) => (t.selected = all.checked)); root.querySelectorAll('[data-i]').forEach((c) => (c.checked = all.checked)); updateBtn(); });
  root.querySelectorAll('[data-cat]').forEach((s) => s.addEventListener('change', () => (st.preview[+s.dataset.cat].categoryId = s.value)));
  btn.addEventListener('click', () => {
    const items = st.preview.filter((t) => t.selected).map(({ date, amount, counterparty, description, categoryId, importHash }) => ({ date, amount, counterparty, description, categoryId, importHash, note: '', docIds: [] }));
    V.upsertMany('transactions', items);
    toast(`${items.length} Buchungen importiert`, 'ok');
    st = null;
    location.hash = '#/buchungen';
  });
}
