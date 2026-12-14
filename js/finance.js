// Rechenlogik: Monatssummen, Kategorien, Fixkosten, automatische Zuordnung
import * as V from './vault.js';
import { isoDate } from './ui.js';

export function monthOf(iso) {
  return iso.slice(0, 7);
}

export function txInMonth(ym) {
  return V.list('transactions').filter((t) => t.date && t.date.startsWith(ym));
}

export function sums(txs) {
  let income = 0, expense = 0;
  for (const t of txs) {
    if (t.amount >= 0) income += t.amount;
    else expense += -t.amount;
  }
  return { income, expense, balance: income - expense };
}

export function byCategory(txs, type = 'expense') {
  const m = new Map();
  for (const t of txs) {
    if (type === 'expense' ? t.amount >= 0 : t.amount < 0) continue;
    const k = t.categoryId || '';
    m.set(k, (m.get(k) || 0) + Math.abs(t.amount));
  }
  return [...m.entries()]
    .map(([categoryId, total]) => ({ categoryId, total, cat: V.find('categories', categoryId) }))
    .sort((a, b) => b.total - a.total);
}

export function categoryLabel(id) {
  const c = V.find('categories', id);
  return c ? `${c.icon || ''} ${c.name}`.trim() : 'Ohne Kategorie';
}

export const INTERVALS = {
  weekly: { label: 'wöchentlich', perMonth: 52 / 12 },
  monthly: { label: 'monatlich', perMonth: 1 },
  quarterly: { label: 'vierteljährlich', perMonth: 1 / 3 },
  halfyearly: { label: 'halbjährlich', perMonth: 1 / 6 },
  yearly: { label: 'jährlich', perMonth: 1 / 12 },
};

export function monthlyEquivalent(r) {
  return Math.round(Math.abs(r.amount) * (INTERVALS[r.interval]?.perMonth || 1));
}

export function recurringTotals() {
  let expense = 0, income = 0;
  for (const r of V.list('recurring')) {
    const m = monthlyEquivalent(r);
    if (r.amount < 0) expense += m;
    else income += m;
  }
  return { expense, income, dailyExpense: Math.round((expense * 12) / 365) };
}

// Nächstes Fälligkeitsdatum ab heute
export function nextDue(r, from = new Date()) {
  if (!r.startDate) return null;
  let d = new Date(r.startDate + 'T00:00:00');
  const today = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  let guard = 0;
  while (d < today && guard++ < 2000) d = step(d, r.interval);
  return isoDate(d);
}

function step(d, interval) {
  const n = new Date(d);
  if (interval === 'weekly') n.setDate(n.getDate() + 7);
  else {
    const months = { monthly: 1, quarterly: 3, halfyearly: 6, yearly: 12 }[interval] || 1;
    const day = d.getDate();
    n.setDate(1);
    n.setMonth(n.getMonth() + months);
    const last = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
    n.setDate(Math.min(day, last));
  }
  return n;
}

export function upcoming(days = 30) {
  const limit = new Date();
  limit.setDate(limit.getDate() + days);
  const lim = isoDate(limit);
  return V.list('recurring')
    .map((r) => ({ r, due: nextDue(r) }))
    .filter((x) => x.due && x.due <= lim)
    .sort((a, b) => a.due.localeCompare(b.due));
}

// Kategorie anhand der Regeln (Stichwort im Text) vorschlagen
export function suggestCategory(text, amount) {
  const s = (text || '').toLowerCase();
  const rules = V.list('rules').slice().sort((a, b) => b.keyword.length - a.keyword.length);
  for (const r of rules) {
    if (!r.keyword) continue;
    if (s.includes(r.keyword.toLowerCase())) {
      const c = V.find('categories', r.categoryId);
      if (!c) continue;
      if (amount != null && ((amount < 0 && c.type === 'income') || (amount >= 0 && c.type === 'expense'))) continue;
      return c.id;
    }
  }
  return '';
}

export function importHash(t) {
  const norm = (s) => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  return `${t.date}|${t.amount}|${norm(t.counterparty)}|${norm(t.description).slice(0, 80)}`;
}

export function monthsRange(endYm, count) {
  const out = [];
  const [y, m] = endYm.split('-').map(Number);
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}
