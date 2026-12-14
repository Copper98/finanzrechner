import * as V from '../vault.js';
import { esc, num, modal, formData, toast, confirmDialog } from '../ui.js';
import { rangeBar } from '../charts.js';

// Kursdaten von Finnhub (kostenloser API-Schlüssel). Es wird nur das Aktienkürzel übertragen,
// niemals Finanzdaten aus dem Tresor.
const API = 'https://finnhub.io/api/v1';
const cache = new Map(); // symbol -> { at, quote, rec, metric, profile, news }
const TTL = 5 * 60 * 1000;

async function api(path, params) {
  const key = V.settings().finnhubKey;
  const qs = new URLSearchParams({ ...params, token: key });
  const r = await fetch(`${API}${path}?${qs}`, { referrerPolicy: 'no-referrer', credentials: 'omit' });
  if (r.status === 401 || r.status === 403) throw new Error('API-Schlüssel ungültig oder für diese Börse nicht freigeschaltet');
  if (r.status === 429) throw new Error('Zu viele Abfragen, bitte kurz warten');
  if (!r.ok) throw new Error('Abfrage fehlgeschlagen (' + r.status + ')');
  return r.json();
}

function isoDaysAgo(n) {
  const d = new Date(Date.now() - n * 86400000);
  return d.toISOString().slice(0, 10);
}

async function load(symbol, force = false) {
  const c = cache.get(symbol);
  if (c && !force && Date.now() - c.at < TTL) return c;
  const [quote, rec, metric, profile, news] = await Promise.all([
    api('/quote', { symbol }),
    api('/stock/recommendation', { symbol }).catch(() => []),
    api('/stock/metric', { symbol, metric: 'all' }).catch(() => ({})),
    c?.profile ? Promise.resolve(c.profile) : api('/stock/profile2', { symbol }).catch(() => ({})),
    api('/company-news', { symbol, from: isoDaysAgo(7), to: isoDaysAgo(0) }).catch(() => []),
  ]);
  const entry = { at: Date.now(), quote, rec: Array.isArray(rec) ? rec[0] : null, metric: metric?.metric || {}, profile, news: Array.isArray(news) ? news.slice(0, 4) : [] };
  cache.set(symbol, entry);
  return entry;
}

// Einfache, nachvollziehbare Einschätzung – ausdrücklich keine Anlageberatung
function assess(e) {
  const notes = [];
  let score = 0;
  const r = e.rec;
  if (r) {
    const pos = (r.strongBuy || 0) + (r.buy || 0), neu = r.hold || 0, neg = (r.sell || 0) + (r.strongSell || 0);
    const tot = pos + neu + neg;
    if (tot) {
      const share = pos / tot;
      notes.push(`Analysten (${r.period?.slice(0, 7) || 'aktuell'}): ${pos}× Kaufen, ${neu}× Halten, ${neg}× Verkaufen`);
      if (share >= 0.6) score += 1;
      if (neg / tot >= 0.3) score -= 1;
    }
  }
  const hi = e.metric['52WeekHigh'], lo = e.metric['52WeekLow'], cur = e.quote?.c;
  if (hi && lo && cur) {
    const pos = (cur - lo) / (hi - lo);
    if (pos <= 0.2) { notes.push('Kurs nahe am 52-Wochen-Tief'); score += 0.5; }
    else if (pos >= 0.9) { notes.push('Kurs nahe am 52-Wochen-Hoch'); score -= 0.5; }
  }
  const pe = e.metric.peTTM || e.metric.peBasicExclExtraTTM;
  if (pe) {
    notes.push(`KGV ${num(pe, 1)}`);
    if (pe > 40) score -= 0.5;
    else if (pe > 0 && pe < 15) score += 0.5;
  }
  const label = score >= 1 ? 'eher positiv' : score <= -1 ? 'eher vorsichtig' : 'neutral';
  return { label, cls: score >= 1 ? 'pos' : score <= -1 ? 'neg' : '', notes };
}

export function render(root) {
  const items = V.list('watchlist');
  const hasKey = !!V.settings().finnhubKey;
  root.innerHTML = `
    <div class="page-head"><h1>Aktien</h1><div class="row"><button class="btn" data-refresh ${hasKey ? '' : 'disabled'}>Aktualisieren</button><button class="btn primary" data-new>+ Aktie</button></div></div>
    ${hasKey ? '' : `<div class="card hint"><h3>Kursdaten einrichten</h3><p>Für aktuelle Kurse brauchst du einen kostenlosen API-Schlüssel von <strong>finnhub.io</strong> (Registrierung mit E-Mail, „Free Plan“). Trage ihn unter <a href="#/einstellungen">Einstellungen</a> ein. Dabei wird nur das Aktienkürzel abgefragt, nie deine Finanzdaten.</p></div>`}
    <p class="muted small">Die Einschätzungen sind automatisch zusammengefasste Informationen (Analystenmeinungen, 52-Wochen-Spanne, KGV) und <strong>keine Anlageberatung</strong>.</p>
    <div id="stock-out" class="stock-grid">${items.length ? items.map((w) => `<article class="card stock" data-id="${esc(w.id)}"><div class="stock-head"><div><h2>${esc(w.symbol)}</h2><span class="muted small">${esc(w.name || '')}</span></div><button class="icon-btn" data-edit="${esc(w.id)}" aria-label="Bearbeiten">✎</button></div><div class="stock-body"><p class="muted small">${hasKey ? 'Lade…' : 'Kein API-Schlüssel'}</p></div></article>`).join('') : '<div class="card"><p class="muted">Noch keine Aktien auf der Watchlist. Füge z. B. AAPL, MSFT oder SAP hinzu.</p></div>'}</div>`;
  root.querySelector('[data-new]').addEventListener('click', () => editStock());
  root.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => editStock(V.find('watchlist', b.dataset.edit))));
  const refresh = (force) => items.forEach((w) => fill(root, w, force));
  root.querySelector('[data-refresh]').addEventListener('click', () => refresh(true));
  if (hasKey) refresh(false);
}

async function fill(root, w, force) {
  const card = root.querySelector(`.stock[data-id="${CSS.escape(w.id)}"] .stock-body`);
  if (!card) return;
  try {
    const e = await load(w.symbol, force);
    const q = e.quote || {};
    if (!q.c) throw new Error('Keine Kursdaten für dieses Kürzel (im kostenlosen Plan vor allem US-Börsen)');
    const cur = e.profile?.currency || '';
    const a = assess(e);
    const alerts = [];
    if (w.alertAbove && q.c >= w.alertAbove) alerts.push(`Kurs über ${num(w.alertAbove)} ${cur}`);
    if (w.alertBelow && q.c <= w.alertBelow) alerts.push(`Kurs unter ${num(w.alertBelow)} ${cur}`);
    if (alerts.length) notify(w.symbol, alerts.join(', '));
    const pos = w.shares && w.buyPrice ? { value: w.shares * q.c, pl: w.shares * (q.c - w.buyPrice), plPct: ((q.c - w.buyPrice) / w.buyPrice) * 100 } : null;
    if (!w.name && e.profile?.name) V.upsert('watchlist', { ...w, name: e.profile.name });
    card.innerHTML = `
      <div class="stock-price"><span class="big">${num(q.c)} ${esc(cur)}</span><span class="${q.dp >= 0 ? 'pos' : 'neg'}">${q.dp >= 0 ? '+' : ''}${num(q.dp)} % heute</span></div>
      ${rangeBar(e.metric['52WeekLow'], e.metric['52WeekHigh'], q.c)}
      ${alerts.length ? `<p class="alert">🔔 ${esc(alerts.join(' · '))}</p>` : ''}
      ${pos ? `<p class="small">Bestand: ${num(w.shares, 0)} Stück · Wert ${num(pos.value)} ${esc(cur)} · <span class="${pos.pl >= 0 ? 'pos' : 'neg'}">${pos.pl >= 0 ? '+' : ''}${num(pos.pl)} ${esc(cur)} (${num(pos.plPct, 1)} %)</span></p>` : ''}
      <p class="small"><strong>Einschätzung: <span class="${a.cls}">${a.label}</span></strong></p>
      <ul class="small notes">${a.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
      ${e.news.length ? `<details class="small"><summary>Nachrichten (7 Tage)</summary><ul class="news">${e.news.map((n) => `<li><a href="${esc(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer">${esc(n.headline)}</a> <span class="muted">${esc(n.source || '')}</span></li>`).join('')}</ul></details>` : ''}
      <div class="links small">Mehr: <a href="https://www.finanzen.net/suchergebnis.asp?_search=${encodeURIComponent(w.symbol)}" target="_blank" rel="noopener noreferrer">finanzen.net</a> · <a href="https://www.onvista.de/suche/?searchValue=${encodeURIComponent(w.symbol)}" target="_blank" rel="noopener noreferrer">onvista</a> · <a href="https://finance.yahoo.com/quote/${encodeURIComponent(w.symbol)}" target="_blank" rel="noopener noreferrer">Yahoo Finance</a></div>
      ${w.note ? `<p class="small muted">📝 ${esc(w.note)}</p>` : ''}`;
  } catch (err) {
    card.innerHTML = `<p class="small neg">${esc(err.message === 'Failed to fetch' ? 'Keine Verbindung zu Finnhub' : err.message)}</p>`;
  }
}

function safeUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '#';
  } catch {
    return '#';
  }
}

const notified = new Set();
function notify(symbol, text) {
  const key = symbol + text + new Date().toDateString();
  if (notified.has(key)) return;
  notified.add(key);
  toast(`🔔 ${symbol}: ${text}`);
  if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification(`Kursalarm ${symbol}`, { body: text, icon: 'icons/icon-192.png' }); } catch {}
  }
}

function editStock(w) {
  const isNew = !w;
  w = w ? { ...w } : { symbol: '', name: '', alertAbove: '', alertBelow: '', shares: '', buyPrice: '', note: '' };
  const n = (v) => { const x = parseFloat(String(v).replace(',', '.')); return isNaN(x) ? '' : x; };
  const actions = [];
  if (!isNew) actions.push({ label: 'Entfernen', kind: 'danger left', onClick: async () => { if (!(await confirmDialog(`${w.symbol} von der Watchlist entfernen?`, 'Entfernen', true))) return false; V.remove('watchlist', w.id); return true; } });
  actions.push({ label: 'Abbrechen', value: null });
  actions.push({
    label: 'Speichern', kind: 'primary',
    onClick: (m) => {
      const f = formData(m);
      const symbol = f.symbol.trim().toUpperCase();
      if (!/^[A-Z0-9.\-:^]{1,20}$/.test(symbol)) { toast('Bitte ein gültiges Kürzel eingeben (z. B. AAPL).', 'error'); return false; }
      V.upsert('watchlist', { ...w, symbol, name: f.name.trim(), alertAbove: n(f.alertAbove), alertBelow: n(f.alertBelow), shares: n(f.shares), buyPrice: n(f.buyPrice), note: f.note.trim() });
      if ((f.alertAbove || f.alertBelow) && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
      return true;
    },
  });
  return modal({
    title: isNew ? 'Aktie hinzufügen' : `${w.symbol} bearbeiten`,
    body: `
      <div class="grid-form">
        <label class="field"><span>Kürzel (Ticker)</span><input name="symbol" value="${esc(w.symbol)}" placeholder="z. B. AAPL" autocapitalize="characters"></label>
        <label class="field"><span>Name (optional)</span><input name="name" value="${esc(w.name)}"></label>
      </div>
      <div class="grid-form">
        <label class="field"><span>Alarm wenn Kurs über</span><input name="alertAbove" inputmode="decimal" value="${esc(w.alertAbove)}"></label>
        <label class="field"><span>Alarm wenn Kurs unter</span><input name="alertBelow" inputmode="decimal" value="${esc(w.alertBelow)}"></label>
      </div>
      <div class="grid-form">
        <label class="field"><span>Bestand (Stück, optional)</span><input name="shares" inputmode="decimal" value="${esc(w.shares)}"></label>
        <label class="field"><span>Kaufkurs (optional)</span><input name="buyPrice" inputmode="decimal" value="${esc(w.buyPrice)}"></label>
      </div>
      <label class="field"><span>Notiz</span><textarea name="note" rows="2">${esc(w.note)}</textarea></label>
      <p class="muted small">Tipp: Im kostenlosen Finnhub-Plan sind vor allem US-Werte verfügbar. Viele deutsche Firmen sind dort auch als US-Kürzel gelistet (z. B. SAP).</p>`,
    actions,
  });
}
