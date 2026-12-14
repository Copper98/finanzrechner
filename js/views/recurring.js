import * as V from '../vault.js';
import * as F from '../finance.js';
import { esc, money, modal, formData, parseAmount, centsToInput, todayISO, fmtDate, toast, confirmDialog } from '../ui.js';
import { editTransaction } from './transactions.js';

export function render(root) {
  const items = V.list('recurring').map((r) => ({ r, due: F.nextDue(r), m: F.monthlyEquivalent(r) }));
  items.sort((a, b) => (a.r.amount < 0) - (b.r.amount < 0) || b.m - a.m);
  const tot = F.recurringTotals();
  const sugg = suggestions();
  root.innerHTML = `
    <div class="page-head"><h1>Fixkosten & Verträge</h1><button class="btn primary" data-new>+ Eintrag</button></div>
    <div class="tiles">
      <div class="tile"><span class="tile-label">Fixkosten pro Monat</span><span class="tile-value neg">${money(tot.expense)}</span></div>
      <div class="tile"><span class="tile-label">Pro Jahr</span><span class="tile-value">${money(tot.expense * 12)}</span></div>
      <div class="tile"><span class="tile-label">Pro Tag</span><span class="tile-value">${money(tot.dailyExpense)}</span></div>
      <div class="tile"><span class="tile-label">Feste Einnahmen pro Monat</span><span class="tile-value pos">${money(tot.income)}</span></div>
      <div class="tile"><span class="tile-label">Frei verfügbar pro Monat</span><span class="tile-value ${tot.income - tot.expense >= 0 ? 'pos' : 'neg'}">${money(tot.income - tot.expense)}</span><span class="tile-sub">feste Einnahmen − Fixkosten</span></div>
    </div>
    <section class="card">
      ${items.length ? `<ul class="tx-list">${items.map(({ r, due, m }) => `<li data-id="${esc(r.id)}" tabindex="0">
        <span class="tx-icon" aria-hidden="true">${esc(V.find('categories', r.categoryId)?.icon || '🔁')}</span>
        <div class="tx-main"><span class="tx-title">${esc(r.name)}</span><span class="tx-sub">${esc(F.INTERVALS[r.interval]?.label)} · nächste Fälligkeit ${due ? fmtDate(due) : '–'}${r.interval !== 'monthly' ? ` · ${money(r.amount < 0 ? -m : m)}/Monat` : ''}${r.cancelBy ? ` · kündbar bis ${fmtDate(r.cancelBy)}` : ''}</span></div>
        <span class="num ${r.amount < 0 ? 'neg' : 'pos'}">${money(r.amount)}</span></li>`).join('')}</ul>` : '<p class="muted">Noch keine Fixkosten erfasst. Trage Miete, Versicherungen, Abos und Verträge ein, um deine festen Kosten pro Monat und pro Tag zu sehen.</p>'}
    </section>
    ${sugg.length ? `<section class="card"><h2>Erkannte wiederkehrende Zahlungen</h2><p class="muted small">Diese Zahlungen tauchen in mehreren Monaten mit gleichem Betrag auf.</p>
      <ul class="tx-list">${sugg.map((s, i) => `<li><div class="tx-main"><span class="tx-title">${esc(s.name)}</span><span class="tx-sub">${s.count} Monate · zuletzt ${fmtDate(s.last)}</span></div><span class="num ${s.amount < 0 ? 'neg' : 'pos'}">${money(s.amount)}</span><button class="btn small" data-sugg="${i}">Übernehmen</button></li>`).join('')}</ul></section>` : ''}`;
  root.querySelector('[data-new]').addEventListener('click', () => editRecurring());
  root.querySelectorAll('[data-id]').forEach((li) => {
    const open = () => editRecurring(V.find('recurring', li.dataset.id));
    li.addEventListener('click', open);
    li.addEventListener('keydown', (e) => e.key === 'Enter' && open());
  });
  root.querySelectorAll('[data-sugg]').forEach((b) => b.addEventListener('click', () => {
    const s = sugg[+b.dataset.sugg];
    editRecurring(null, { name: s.name, amount: s.amount, categoryId: s.categoryId, startDate: s.last, interval: 'monthly' });
  }));
}

function suggestions() {
  const known = new Set(V.list('recurring').map((r) => r.name.toLowerCase()));
  const groups = new Map();
  for (const t of V.list('transactions')) {
    const name = (t.counterparty || t.description || '').trim();
    if (!name) continue;
    const key = name.toLowerCase().slice(0, 40) + '|' + t.amount;
    const g = groups.get(key) || { name, amount: t.amount, months: new Set(), last: '', categoryId: t.categoryId };
    g.months.add(t.date.slice(0, 7));
    if (t.date > g.last) g.last = t.date;
    groups.set(key, g);
  }
  return [...groups.values()]
    .filter((g) => g.months.size >= 3 && !known.has(g.name.toLowerCase()))
    .map((g) => ({ ...g, count: g.months.size }))
    .sort((a, b) => a.amount - b.amount)
    .slice(0, 10);
}

export function editRecurring(r, prefill = {}) {
  const isNew = !r;
  r = r ? { ...r } : { name: '', amount: 0, interval: 'monthly', startDate: todayISO(), categoryId: '', cancelBy: '', note: '', ...prefill };
  const kind = r.amount > 0 ? 'income' : 'expense';
  const cats = V.list('categories');
  const actions = [];
  if (!isNew) {
    actions.push({ label: 'Löschen', kind: 'danger left', onClick: async () => { if (!(await confirmDialog('Eintrag löschen?', 'Löschen', true))) return false; V.remove('recurring', r.id); return true; } });
    actions.push({ label: 'Als Buchung erfassen', onClick: () => { setTimeout(() => editTransaction(null, { date: F.nextDue(r) && F.nextDue(r) <= todayISO() ? F.nextDue(r) : todayISO(), amount: r.amount, counterparty: r.name, categoryId: r.categoryId }), 0); return true; } });
  }
  actions.push({ label: 'Abbrechen', value: null });
  actions.push({
    label: 'Speichern', kind: 'primary',
    onClick: (m) => {
      const f = formData(m);
      const cents = parseAmount(f.amount);
      if (!f.name.trim() || !cents) { toast('Bitte Name und Betrag angeben.', 'error'); return false; }
      const sign = m.querySelector('[name=kind]:checked').value === 'income' ? 1 : -1;
      V.upsert('recurring', { ...r, name: f.name.trim(), amount: sign * Math.abs(cents), interval: f.interval, startDate: f.startDate, categoryId: f.categoryId, cancelBy: f.cancelBy, note: f.note.trim() });
      toast('Gespeichert', 'ok');
      return true;
    },
  });
  return modal({
    title: isNew ? 'Neue Fixkosten / Vertrag' : 'Fixkosten bearbeiten',
    body: `
      <div class="seg" role="radiogroup" aria-label="Art">
        <label><input type="radio" name="kind" value="expense" ${kind === 'expense' ? 'checked' : ''}><span>Ausgabe</span></label>
        <label><input type="radio" name="kind" value="income" ${kind === 'income' ? 'checked' : ''}><span>Einnahme</span></label>
      </div>
      <label class="field"><span>Name</span><input name="name" value="${esc(r.name)}" placeholder="z. B. Miete, Handyvertrag, Netflix"></label>
      <div class="grid-form">
        <label class="field"><span>Betrag (€)</span><input name="amount" inputmode="decimal" value="${r.amount ? centsToInput(r.amount) : ''}" placeholder="0,00"></label>
        <label class="field"><span>Rhythmus</span><select name="interval">${Object.entries(F.INTERVALS).map(([k, v]) => `<option value="${k}" ${r.interval === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      </div>
      <div class="grid-form">
        <label class="field"><span>Erste/letzte Fälligkeit</span><input type="date" name="startDate" value="${esc(r.startDate)}"></label>
        <label class="field"><span>Kündbar bis (optional)</span><input type="date" name="cancelBy" value="${esc(r.cancelBy || '')}"></label>
      </div>
      <label class="field"><span>Kategorie</span><select name="categoryId"><option value="">Ohne Kategorie</option>${cats.map((c) => `<option value="${esc(c.id)}" ${c.id === r.categoryId ? 'selected' : ''}>${esc(c.icon)} ${esc(c.name)}</option>`).join('')}</select></label>
      <label class="field"><span>Notiz</span><textarea name="note" rows="2">${esc(r.note || '')}</textarea></label>`,
    actions,
  });
}
