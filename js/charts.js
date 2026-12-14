// Schlanke SVG-Diagramme ohne externe Bibliotheken
import { esc, money, monthLabel } from './ui.js';

// Obergrenze so wählen, dass vier Rasterlinien runde Werte ergeben
function niceMax(v) {
  if (v <= 0) return 400;
  const raw = v / 4;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  const s = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return s * p * 4;
}

function shortMoney(cents) {
  const e = cents / 100;
  if (Math.abs(e) >= 1000) return (e / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' T€';
  return e.toLocaleString('de-DE', { maximumFractionDigits: 0 }) + ' €';
}

let tip;
function tooltip() {
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'chart-tip';
    tip.setAttribute('role', 'tooltip');
    document.body.appendChild(tip);
  }
  return tip;
}

function showTip(html, x, y) {
  const t = tooltip();
  t.innerHTML = html;
  t.style.display = 'block';
  const r = t.getBoundingClientRect();
  let left = x + 12, top = y - r.height - 8;
  if (left + r.width > innerWidth - 8) left = x - r.width - 12;
  if (top < 8) top = y + 16;
  t.style.left = left + 'px';
  t.style.top = top + 'px';
}

export function hideTip() {
  if (tip) tip.style.display = 'none';
}

// Gruppierte Säulen: Einnahmen und Ausgaben pro Monat
export function incomeExpenseChart(el, months, values, onPick) {
  const W = Math.max(300, el.clientWidth || 600);
  const H = 220;
  const pad = { l: 52, r: 8, t: 12, b: 28 };
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const max = niceMax(Math.max(1, ...values.map((v) => Math.max(v.income, v.expense))));
  const y = (v) => pad.t + ih - (v / max) * ih;
  const gw = iw / months.length;
  const bw = Math.max(3, Math.min(18, (gw - 8) / 2 - 1));
  let svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Einnahmen und Ausgaben der letzten ${months.length} Monate">`;
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    const yy = y(v);
    svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${yy}" y2="${yy}" class="grid"/>`;
    svg += `<text x="${pad.l - 6}" y="${yy + 4}" text-anchor="end" class="axis">${shortMoney(v)}</text>`;
  }
  const bar = (x, v, cls) => {
    const h = Math.max(0, (v / max) * ih);
    if (h < 0.5) return '';
    const r = Math.min(4, h, bw / 2);
    const top = pad.t + ih - h;
    // Abgerundete Oberkante, gerade Grundlinie
    return `<path class="${cls}" d="M${x},${pad.t + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${pad.t + ih} Z"/>`;
  };
  months.forEach((m, i) => {
    const cx = pad.l + gw * i + gw / 2;
    svg += bar(cx - bw - 1, values[i].income, 'bar-income');
    svg += bar(cx + 1, values[i].expense, 'bar-expense');
    const step = months.length > 8 && W < 520 ? 2 : 1;
    if (i % step === 0 || i === months.length - 1) svg += `<text x="${cx}" y="${H - 8}" text-anchor="middle" class="axis">${esc(monthLabel(m, true).split(' ')[0])}</text>`;
    svg += `<rect class="hit" x="${pad.l + gw * i}" y="${pad.t}" width="${gw}" height="${ih}" data-i="${i}"/>`;
  });
  svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${pad.t + ih}" y2="${pad.t + ih}" class="baseline"/></svg>`;
  el.innerHTML = `<div class="legend"><span><i class="sw sw-income"></i>Einnahmen</span><span><i class="sw sw-expense"></i>Ausgaben</span></div>${svg}`;
  el.querySelectorAll('.hit').forEach((r) => {
    const i = +r.dataset.i;
    const html = `<strong>${esc(monthLabel(months[i]))}</strong><div><i class="sw sw-income"></i>Einnahmen ${money(values[i].income)}</div><div><i class="sw sw-expense"></i>Ausgaben ${money(values[i].expense)}</div><div>Saldo ${money(values[i].income - values[i].expense)}</div>`;
    r.addEventListener('pointermove', (e) => showTip(html, e.clientX, e.clientY));
    r.addEventListener('pointerleave', hideTip);
    if (onPick) r.addEventListener('click', () => { hideTip(); onPick(months[i]); });
  });
}

// Horizontale Balken für Kategorien (ein Wert je Zeile, Beschriftung im Text)
export function categoryBars(el, rows, total, onPick) {
  if (!rows.length) {
    el.innerHTML = '<p class="muted">Noch keine Ausgaben in diesem Monat.</p>';
    return;
  }
  const max = rows[0].total;
  el.innerHTML = `<ul class="catbars">${rows
    .map(
      (r) => `<li data-cat="${esc(r.categoryId)}" tabindex="0">
        <div class="catbar-label"><span>${esc(r.label)}</span><span class="num">${money(r.total)} <small class="muted">${total ? Math.round((r.total / total) * 100) : 0} %</small></span></div>
        <div class="catbar-track"><div class="catbar-fill" style="width:${Math.max(1, (r.total / max) * 100)}%"></div></div>
      </li>`
    )
    .join('')}</ul>`;
  if (onPick)
    el.querySelectorAll('li').forEach((li) => {
      const go = () => onPick(li.dataset.cat);
      li.addEventListener('click', go);
      li.addEventListener('keydown', (e) => e.key === 'Enter' && go());
    });
}

// 52-Wochen-Spanne als kleine Skala
export function rangeBar(low, high, cur) {
  if (!(high > low) || cur == null) return '';
  const p = Math.min(100, Math.max(0, ((cur - low) / (high - low)) * 100));
  return `<div class="range" title="52-Wochen-Spanne"><div class="range-track"><div class="range-dot" style="left:${p}%"></div></div><div class="range-labels"><span>${low.toLocaleString('de-DE')}</span><span>52 W</span><span>${high.toLocaleString('de-DE')}</span></div></div>`;
}
