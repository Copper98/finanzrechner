// CSV-Einlesen für Kontoauszüge deutscher Banken (Sparkasse, ING, DKB, comdirect, N26, Volksbank …)

export function decode(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

export function detectDelimiter(text) {
  const sample = text.split(/\r?\n/).slice(0, 30).join('\n');
  const cands = [';', ',', '\t', '|'];
  let best = ';', bestScore = -1;
  for (const d of cands) {
    const rows = parse(sample, d).filter((r) => r.length > 1);
    if (!rows.length) continue;
    const counts = {};
    rows.forEach((r) => (counts[r.length] = (counts[r.length] || 0) + 1));
    const [len, freq] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    const score = freq * Math.min(+len, 12);
    if (score > bestScore) { bestScore = score; best = d; }
  }
  return best;
}

export function parse(text, delim) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else q = false;
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some((x) => x !== ''));
}

// Kopfzeile finden: erste Zeile mit der häufigsten Spaltenanzahl, die nach Überschriften aussieht
export function findHeader(rows) {
  const counts = {};
  rows.forEach((r) => (counts[r.length] = (counts[r.length] || 0) + 1));
  const mainLen = +Object.entries(counts).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].length !== mainLen) continue;
    const hasDate = rows[i].some((c) => parseDate(c));
    if (!hasDate) return i;
    return -1; // keine Kopfzeile, Daten beginnen direkt
  }
  return 0;
}

const GUESS = {
  date: [/^buchungs?tag$/i, /^buchungsdatum$/i, /^datum$/i, /buchung/i, /^date$/i, /valuta|wertstellung/i],
  amount: [/^betrag( \(eur\)| in eur| \(€\)|)$/i, /^betrag/i, /umsatz/i, /^amount/i, /betrag/i],
  credit: [/^haben$/i, /eingang/i, /gutschrift/i],
  debit: [/^soll$/i, /ausgang/i, /belastung/i],
  counterparty: [/beg(ü|ue)nstigter|zahlungsempf(ä|ae)nger/i, /auftraggeber/i, /empf(ä|ae)nger/i, /^name/i, /gegenkonto.*name|name.*zahlungsbeteiligt/i, /payee|counterparty/i],
  description: [/verwendungszweck/i, /buchungstext/i, /beschreibung|description/i, /text/i, /vorgang/i],
};

export function guessMapping(header) {
  const map = { date: -1, amount: -1, credit: -1, debit: -1, counterparty: -1, description: -1 };
  const used = new Set();
  for (const key of ['date', 'amount', 'counterparty', 'description', 'credit', 'debit']) {
    for (const re of GUESS[key]) {
      const i = header.findIndex((h, idx) => !used.has(idx) && re.test(h));
      if (i >= 0) { map[key] = i; used.add(i); break; }
    }
  }
  if (map.amount >= 0) { map.credit = -1; map.debit = -1; }
  return map;
}

export function parseDate(s) {
  s = String(s || '').trim();
  let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
  if (m) return iso(m[3], m[2], m[1]);
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) return iso(m[3], m[2], m[1]);
  return null;
}

function iso(y, mo, d) {
  y = +y < 100 ? 2000 + +y : +y;
  mo = +mo; d = +d;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1970 || y > 2100) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
