import * as V from '../vault.js';
import * as F from '../finance.js';
import { esc, money, modal, formData, parseAmount, centsToInput, todayISO, fmtDate, monthLabel, addMonths, toast, confirmDialog, download } from '../ui.js';
import { txRow } from './dashboard.js';
import { chooseDocument, uploadDocuments, openDocument } from './documents.js';

const state = { month: todayISO().slice(0, 7), q: '', cat: '', type: '' };

export function render(root, params) {
  if (params.monat) state.month = params.monat;
  if (params.kat) state.cat = params.kat;
  if (params.monat || params.kat) history.replaceState(null, '', '#/buchungen');
  const cats = V.list('categories');
  root.innerHTML = `
    <div class="page-head">
      <h1>Buchungen</h1>
      <div class="row">
        <button class="btn" data-act="import">CSV importieren</button>
        <button class="btn primary" data-act="new">+ Buchung</button>
      </div>
    </div>
    <div class="filters card">
      <div class="month-switch">
        <button class="icon-btn" data-m="-1" aria-label="Vorheriger Monat">‹</button>
        <select name="month" aria-label="Monat">
          <option value="">Alle Monate</option>
          ${monthOptions()}
        </select>
        <button class="icon-btn" data-m="1" aria-label="Nächster Monat">›</button>
      </div>
      <input type="search" name="q" placeholder="Suchen…" value="${esc(state.q)}" aria-label="Suchen">
      <select name="type" aria-label="Art">
        <option value="">Alle</option><option value="expense" ${state.type === 'expense' ? 'selected' : ''}>Ausgaben</option><option value="income" ${state.type === 'income' ? 'selected' : ''}>Einnahmen</option>
      </select>
      <select name="cat" aria-label="Kategorie">
        <option value="">Alle Kategorien</option>
        <option value="none" ${state.cat === 'none' ? 'selected' : ''}>Ohne Kategorie</option>
        ${cats.map((c) => `<option value="${esc(c.id)}" ${state.cat === c.id ? 'selected' : ''}>${esc(c.icon)} ${esc(c.name)}</option>`).join('')}
      </select>
    </div>
    <div id="tx-summary" class="summary-line"></div>
    <section class="card"><div id="tx-out"></div></section>
    <div class="row end"><button class="btn small" data-act="csv">Auswahl als CSV exportieren</button></div>`;

  const sel = root.querySelector('[name=month]');
  sel.value = state.month;
  const draw = () => drawList(root);
  root.querySelector('[name=q]').addEventListener('input', (e) => { state.q = e.target.value; draw(); });
  sel.addEventListener('change', (e) => { state.month = e.target.value; draw(); });
  root.querySelector('[name=type]').addEventListener('change', (e) => { state.type = e.target.value; draw(); });
  root.querySelector('[name=cat]').addEventListener('change', (e) => { state.cat = e.target.value; draw(); });
  root.querySelectorAll('[data-m]').forEach((b) =>
    b.addEventListener('click', () => {
      state.month = addMonths(state.month || todayISO().slice(0, 7), +b.dataset.m);
      if (![...sel.options].some((o) => o.value === state.month)) sel.insertAdjacentHTML('beforeend', `<option value="${state.month}">${monthLabel(state.month)}</option>`);
      sel.value = state.month;
      draw();
    })
  );
  root.querySelector('[data-act=new]').addEventListener('click', () => editTransaction());
  root.querySelector('[data-act=import]').addEventListener('click', () => (location.hash = '#/import'));
  root.querySelector('[data-act=csv]').addEventListener('click', () => exportCsv(filtered()));
  draw();
  if (params.neu) { history.replaceState(null, '', '#/buchungen'); editTransaction(); }
}

function monthOptions() {
  const set = new Set(V.list('transactions').map((t) => t.date.slice(0, 7)));
  set.add(todayISO().slice(0, 7));
  if (state.month) set.add(state.month);
  return [...set].sort().reverse().map((m) => `<option value="${m}">${monthLabel(m)}</option>`).join('');
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  return V.list('transactions')
    .filter((t) => (!state.month || t.date.startsWith(state.month)))
    .filter((t) => (!state.type || (state.type === 'income' ? t.amount >= 0 : t.amount < 0)))
    .filter((t) => (!state.cat || (state.cat === 'none' ? !V.find('categories', t.categoryId) : t.categoryId === state.cat)))
    .filter((t) => !q || `${t.counterparty} ${t.description} ${t.note} ${centsToInput(t.amount)}`.toLowerCase().includes(q))
    .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);
}

function drawList(root) {
  const list = filtered();
  const s = F.sums(list);
  root.querySelector('#tx-summary').innerHTML = `${list.length} Buchungen · <span class="pos">${money(s.income)}</span> · <span class="neg">${money(-s.expense)}</span> · Saldo <strong>${money(s.balance)}</strong>`;
  const out = root.querySelector('#tx-out');
  if (!list.length) {
    out.innerHTML = '<p class="muted">Keine Buchungen gefunden.</p>';
    return;
  }
  let html = '', last = '';
  for (const t of list) {
    if (t.date !== last) {
      if (last) html += '</ul>';
      html += `<h3 class="date-head">${fmtDate(t.date)}</h3><ul class="tx-list">`;
      last = t.date;
    }
    html += txRow(t);
  }
  out.innerHTML = html + '</ul>';
  out.querySelectorAll('[data-tx]').forEach((li) => {
    const open = () => editTransaction(V.find('transactions', li.dataset.tx));
    li.addEventListener('click', open);
    li.addEventListener('keydown', (e) => e.key === 'Enter' && open());
  });
}

function catOptions(selected, amountSign) {
  const cats = V.list('categories');
  const group = (type, label) =>
    `<optgroup label="${label}">${cats.filter((c) => c.type === type).map((c) => `<option value="${esc(c.id)}" ${c.id === selected ? 'selected' : ''}>${esc(c.icon)} ${esc(c.name)}</option>`).join('')}</optgroup>`;
  return `<option value="">Ohne Kategorie</option>${amountSign >= 0 ? group('income', 'Einnahmen') + group('expense', 'Ausgaben') : group('expense', 'Ausgaben') + group('income', 'Einnahmen')}`;
}

export async function editTransaction(t, prefill = {}) {
  const isNew = !t;
  t = t ? { ...t } : { date: todayISO(), amount: 0, description: '', counterparty: '', categoryId: '', note: '', docIds: [], ...prefill };
  t.docIds = (t.docIds || []).filter((id) => V.find('documents', id));
  const kind = t.amount > 0 ? 'income' : 'expense';
  const body = `
    <div class="seg" role="radiogroup" aria-label="Art">
      <label><input type="radio" name="kind" value="expense" ${kind === 'expense' ? 'checked' : ''}><span>Ausgabe</span></label>
      <label><input type="radio" name="kind" value="income" ${kind === 'income' ? 'checked' : ''}><span>Einnahme</span></label>
    </div>
    <div class="grid-form">
      <label class="field"><span>Betrag (€)</span><input name="amount" inputmode="decimal" placeholder="0,00" value="${t.amount ? centsToInput(t.amount) : ''}" required></label>
      <label class="field"><span>Datum</span><input type="date" name="date" value="${esc(t.date)}" required></label>
    </div>
    <label class="field"><span>Empfänger / Auftraggeber</span><input name="counterparty" value="${esc(t.counterparty)}" autocomplete="off"></label>
    <label class="field"><span>Beschreibung / Verwendungszweck</span><input name="description" value="${esc(t.description)}" autocomplete="off"></label>
    <label class="field"><span>Kategorie</span><select name="categoryId">${catOptions(t.categoryId, kind === 'income' ? 1 : -1)}</select></label>
    <label class="check"><input type="checkbox" name="makeRule"><span>Künftig automatisch so zuordnen, wenn der Empfänger diesen Text enthält:</span></label>
    <input name="ruleText" class="rule-text" value="${esc((t.counterparty || '').toLowerCase().slice(0, 30))}" aria-label="Stichwort für Regel">
    <label class="field"><span>Notiz</span><textarea name="note" rows="2">${esc(t.note)}</textarea></label>
    <div class="field"><span>Belege</span><div class="doc-links"></div>
      <div class="row"><button type="button" class="btn small" data-link>Vorhandenen verknüpfen</button><button type="button" class="btn small" data-upload>Beleg scannen / hochladen</button></div>
    </div>`;
  const actions = [];
  if (!isNew)
    actions.push({
      label: 'Löschen', kind: 'danger left',
      onClick: async () => {
        if (!(await confirmDialog('Diese Buchung wirklich löschen?', 'Löschen', true))) return false;
        V.remove('transactions', t.id);
        toast('Buchung gelöscht');
        return true;
      },
    });
  actions.push({ label: 'Abbrechen', value: null });
  actions.push({
    label: 'Speichern', kind: 'primary',
    onClick: (m) => {
      const f = formData(m);
      const cents = parseAmount(f.amount);
      if (cents == null || cents === 0) {
        toast('Bitte einen gültigen Betrag eingeben.', 'error');
        return false;
      }
      if (!f.date) {
        toast('Bitte ein Datum wählen.', 'error');
        return false;
      }
      const amount = (m.querySelector('[name=kind]:checked').value === 'income' ? 1 : -1) * Math.abs(cents);
      const item = { ...t, date: f.date, amount, counterparty: f.counterparty.trim(), description: f.description.trim(), categoryId: f.categoryId, note: f.note.trim(), docIds: t.docIds };
      if (!item.categoryId) item.categoryId = F.suggestCategory(`${item.counterparty} ${item.description}`, amount);
      V.upsert('transactions', item);
      if (f.makeRule && f.ruleText.trim() && f.categoryId) {
        V.upsert('rules', { keyword: f.ruleText.trim().toLowerCase(), categoryId: f.categoryId });
      }
      toast(isNew ? 'Buchung gespeichert' : 'Änderungen gespeichert', 'ok');
      return true;
    },
  });
  return modal({
    title: isNew ? 'Neue Buchung' : 'Buchung bearbeiten',
    body,
    actions,
    onOpen: (m) => {
      const drawDocs = () => {
        const box = m.querySelector('.doc-links');
        box.innerHTML = t.docIds.length
          ? `<ul class="chips">${t.docIds.map((id) => { const d = V.find('documents', id); return `<li><button type="button" class="chip" data-open="${esc(id)}">📎 ${esc(d.name)}</button><button type="button" class="chip-x" data-unlink="${esc(id)}" aria-label="Verknüpfung lösen">✕</button></li>`; }).join('')}</ul>`
          : '<p class="muted small">Keine Belege verknüpft.</p>';
        box.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openDocument(b.dataset.open)));
        box.querySelectorAll('[data-unlink]').forEach((b) => b.addEventListener('click', () => { t.docIds = t.docIds.filter((x) => x !== b.dataset.unlink); drawDocs(); }));
      };
      drawDocs();
      m.querySelector('[data-link]').addEventListener('click', async () => {
        const id = await chooseDocument(t.docIds);
        if (id) { t.docIds.push(id); drawDocs(); }
      });
      m.querySelector('[data-upload]').addEventListener('click', async () => {
        const ids = await uploadDocuments({ date: m.querySelector('[name=date]').value });
        if (ids.length) { t.docIds.push(...ids); drawDocs(); }
      });
      const kindRadios = m.querySelectorAll('[name=kind]');
      kindRadios.forEach((r) => r.addEventListener('change', () => {
        const sel = m.querySelector('[name=categoryId]');
        const cur = sel.value;
        sel.innerHTML = catOptions(cur, r.value === 'income' ? 1 : -1);
      }));
      const cp = m.querySelector('[name=counterparty]');
      cp.addEventListener('input', () => {
        m.querySelector('[name=ruleText]').value = cp.value.toLowerCase().slice(0, 30);
        const sel = m.querySelector('[name=categoryId]');
        if (!sel.value) {
          const s = F.suggestCategory(cp.value, m.querySelector('[name=kind]:checked').value === 'income' ? 1 : -1);
          if (s) sel.value = s;
        }
      });
    },
  });
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportCsv(list) {
  const rows = [['Datum', 'Betrag', 'Empfänger/Auftraggeber', 'Beschreibung', 'Kategorie', 'Notiz']];
  for (const t of list) rows.push([fmtDate(t.date), (t.amount < 0 ? '-' : '') + centsToInput(t.amount), t.counterparty, t.description, V.find('categories', t.categoryId)?.name || '', t.note]);
  const csv = '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
  download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `buchungen-${todayISO()}.csv`);
}
