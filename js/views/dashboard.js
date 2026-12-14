import * as V from '../vault.js';
import * as F from '../finance.js';
import { esc, money, monthLabel, addMonths, daysInMonth, todayISO, fmtDate } from '../ui.js';
import { incomeExpenseChart, categoryBars } from '../charts.js';
import { editTransaction } from './transactions.js';

let month = todayISO().slice(0, 7);
let ro = null;

export function render(root) {
  const txs = F.txInMonth(month);
  const s = F.sums(txs);
  const isCurrent = month === todayISO().slice(0, 7);
  const days = isCurrent ? new Date().getDate() : daysInMonth(month);
  const perDay = Math.round(s.expense / days);
  const rec = F.recurringTotals();
  const cats = F.byCategory(txs, 'expense').map((r) => ({ ...r, label: F.categoryLabel(r.categoryId) }));
  const recent = V.list('transactions').slice().sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt).slice(0, 6);
  const up = F.upcoming(14);
  const empty = V.list('transactions').length === 0;

  root.innerHTML = `
    <div class="page-head">
      <h1>Übersicht</h1>
      <div class="month-switch">
        <button class="icon-btn" data-m="-1" aria-label="Vorheriger Monat">‹</button>
        <strong>${esc(monthLabel(month))}</strong>
        <button class="icon-btn" data-m="1" aria-label="Nächster Monat">›</button>
      </div>
    </div>
    ${empty ? `<div class="card hint"><h3>Willkommen!</h3><p>Lege deine erste Buchung an oder importiere einen Kontoauszug als CSV-Datei. Alle Daten bleiben verschlüsselt auf diesem Gerät.</p>
      <div class="row"><button class="btn primary" data-go="#/buchungen?neu=1">Buchung erfassen</button><button class="btn" data-go="#/import">Kontoauszug importieren</button></div></div>` : ''}
    <div class="tiles">
      <div class="tile"><span class="tile-label">Einnahmen</span><span class="tile-value pos">${money(s.income)}</span></div>
      <div class="tile"><span class="tile-label">Ausgaben</span><span class="tile-value neg">${money(s.expense)}</span></div>
      <div class="tile"><span class="tile-label">Saldo</span><span class="tile-value ${s.balance >= 0 ? 'pos' : 'neg'}">${money(s.balance)}</span></div>
      <div class="tile"><span class="tile-label">Ø Ausgaben pro Tag</span><span class="tile-value">${money(perDay)}</span><span class="tile-sub">${isCurrent ? `bis heute (${days} Tage)` : `${days} Tage`}</span></div>
      <div class="tile"><span class="tile-label">Fixkosten pro Monat</span><span class="tile-value">${money(rec.expense)}</span><span class="tile-sub">${money(rec.dailyExpense)} pro Tag</span></div>
    </div>
    <div class="grid-2">
      <section class="card"><h2>Letzte 12 Monate</h2><div id="chart-ie" class="chart"></div></section>
      <section class="card"><h2>Ausgaben nach Kategorie</h2><div id="chart-cat"></div></section>
    </div>
    <div class="grid-2">
      <section class="card"><div class="card-head"><h2>Letzte Buchungen</h2><a href="#/buchungen" class="link">Alle</a></div>
        ${recent.length ? `<ul class="tx-list">${recent.map(txRow).join('')}</ul>` : '<p class="muted">Noch keine Buchungen.</p>'}
      </section>
      <section class="card"><div class="card-head"><h2>Demnächst fällig</h2><a href="#/fixkosten" class="link">Fixkosten</a></div>
        ${up.length ? `<ul class="tx-list">${up.map(({ r, due }) => `<li><div class="tx-main"><span class="tx-title">${esc(r.name)}</span><span class="tx-sub">${fmtDate(due)} · ${esc(F.INTERVALS[r.interval]?.label || '')}</span></div><span class="num ${r.amount < 0 ? 'neg' : 'pos'}">${money(r.amount)}</span></li>`).join('')}</ul>` : '<p class="muted">In den nächsten 14 Tagen ist nichts fällig.</p>'}
      </section>
    </div>`;

  root.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => { month = addMonths(month, +b.dataset.m); render(root); }));
  root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => (location.hash = b.dataset.go)));
  root.querySelectorAll('[data-tx]').forEach((li) => li.addEventListener('click', () => editTransaction(V.find('transactions', li.dataset.tx))));

  const months = F.monthsRange(month, 12);
  const draw = () => {
    const el = root.querySelector('#chart-ie');
    if (!el || !el.isConnected) return;
    incomeExpenseChart(el, months, months.map((m) => F.sums(F.txInMonth(m))), (m) => { month = m; render(root); });
  };
  draw();
  categoryBars(root.querySelector('#chart-cat'), cats, s.expense, (cat) => (location.hash = `#/buchungen?monat=${month}&kat=${encodeURIComponent(cat || 'none')}`));
  if (ro) ro.disconnect();
  let lastW = 0;
  ro = new ResizeObserver(() => {
    const el = root.querySelector('#chart-ie');
    if (el && el.clientWidth !== lastW) { lastW = el.clientWidth; draw(); }
  });
  ro.observe(root.querySelector('#chart-ie'));
  return () => { if (ro) ro.disconnect(); ro = null; };
}

export function txRow(t) {
  const c = V.find('categories', t.categoryId);
  const docs = (t.docIds || []).filter((id) => V.find('documents', id)).length;
  return `<li data-tx="${esc(t.id)}" tabindex="0">
    <span class="tx-icon" aria-hidden="true">${esc(c?.icon || (t.amount >= 0 ? '➕' : '•'))}</span>
    <div class="tx-main"><span class="tx-title">${esc(t.counterparty || t.description || 'Buchung')}</span>
    <span class="tx-sub">${fmtDate(t.date)} · ${esc(c?.name || 'Ohne Kategorie')}${docs ? ` · 📎 ${docs}` : ''}</span></div>
    <span class="num ${t.amount >= 0 ? 'pos' : 'neg'}">${money(t.amount)}</span></li>`;
}
