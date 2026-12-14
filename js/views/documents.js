import * as V from '../vault.js';
import { esc, money, modal, formData, fmtDate, todayISO, toast, confirmDialog, pickFile, fileSize, download } from '../ui.js';
import { recognize, extractReceiptInfo } from '../ocr.js';
import { editTransaction } from './transactions.js';

const state = { folder: '', q: '' };

function folders() {
  const set = new Set(V.list('documents').map((d) => d.folder).filter(Boolean));
  ['Belege', 'Rechnungen', 'Verträge', 'Versicherungen', 'Steuer', 'Gehaltsabrechnungen'].forEach((f) => set.add(f));
  return [...set].sort((a, b) => a.localeCompare(b, 'de'));
}

function linkedTx(docId) {
  return V.list('transactions').filter((t) => (t.docIds || []).includes(docId));
}

export function render(root) {
  const all = V.list('documents');
  const counts = {};
  all.forEach((d) => (counts[d.folder || ''] = (counts[d.folder || ''] || 0) + 1));
  root.innerHTML = `
    <div class="page-head"><h1>Dokumente</h1><button class="btn primary" data-upload>+ Scannen / Hochladen</button></div>
    <div class="filters card">
      <input type="search" name="q" placeholder="In Namen, Schlagworten und erkanntem Text suchen…" value="${esc(state.q)}" aria-label="Suchen">
    </div>
    <div class="folder-chips">
      <button class="chip ${!state.folder ? 'active' : ''}" data-folder="">Alle (${all.length})</button>
      ${folders().filter((f) => counts[f]).map((f) => `<button class="chip ${state.folder === f ? 'active' : ''}" data-folder="${esc(f)}">📁 ${esc(f)} (${counts[f]})</button>`).join('')}
      ${counts[''] ? `<button class="chip ${state.folder === '-' ? 'active' : ''}" data-folder="-">Ohne Ordner (${counts['']})</button>` : ''}
    </div>
    <div id="doc-out"></div>`;
  const draw = () => {
    const q = state.q.trim().toLowerCase();
    const list = all
      .filter((d) => !state.folder || (state.folder === '-' ? !d.folder : d.folder === state.folder))
      .filter((d) => !q || `${d.name} ${(d.tags || []).join(' ')} ${d.ocrText || ''} ${d.note || ''}`.toLowerCase().includes(q))
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.updatedAt - a.updatedAt);
    const out = root.querySelector('#doc-out');
    out.innerHTML = list.length
      ? `<div class="doc-grid">${list.map(docCard).join('')}</div>`
      : `<div class="card"><p class="muted">${all.length ? 'Keine Dokumente gefunden.' : 'Noch keine Dokumente. Fotografiere einen Beleg mit dem iPhone oder lade ein PDF hoch. Alles wird verschlüsselt auf dem Gerät gespeichert.'}</p></div>`;
    out.querySelectorAll('[data-doc]').forEach((el) => el.addEventListener('click', () => editDocument(V.find('documents', el.dataset.doc))));
  };
  root.querySelector('[name=q]').addEventListener('input', (e) => { state.q = e.target.value; draw(); });
  root.querySelectorAll('[data-folder]').forEach((b) => b.addEventListener('click', () => { state.folder = b.dataset.folder; render(root); }));
  root.querySelector('[data-upload]').addEventListener('click', async () => {
    const ids = await uploadDocuments({ folder: state.folder && state.folder !== '-' ? state.folder : '' });
    if (ids.length === 1) editDocument(V.find('documents', ids[0]));
  });
  draw();
}

function docCard(d) {
  const n = linkedTx(d.id).length;
  return `<button class="doc-card" data-doc="${esc(d.id)}">
    <div class="doc-thumb">${d.thumb ? `<img src="${esc(d.thumb)}" alt="">` : `<span class="doc-icon">${d.mime === 'application/pdf' ? 'PDF' : '📄'}</span>`}</div>
    <div class="doc-meta"><span class="doc-name">${esc(d.name)}</span>
    <span class="doc-sub">${d.date ? fmtDate(d.date) : ''}${d.folder ? ` · ${esc(d.folder)}` : ''}${n ? ` · 🔗 ${n}` : ''}</span></div>
  </button>`;
}

// ---------- Hochladen ----------

async function loadImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function toJpeg(img, maxSide, quality) {
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
}

function blobToDataURL(blob) {
  return new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
}

export async function uploadDocuments(defaults = {}) {
  const files = await pickFile('image/*,application/pdf', true);
  if (!files || !files.length) return [];
  const ids = [];
  for (const file of files) {
    try {
      let bytes, mime = file.type || 'application/octet-stream', thumb = '';
      if (mime.startsWith('image/')) {
        const img = await loadImage(file);
        const big = await toJpeg(img, 2200, 0.85);
        bytes = new Uint8Array(await big.arrayBuffer());
        mime = 'image/jpeg';
        thumb = await blobToDataURL(await toJpeg(img, 240, 0.6));
      } else {
        if (file.size > 25 * 1024 * 1024) { toast(`${file.name} ist größer als 25 MB und wurde übersprungen.`, 'error'); continue; }
        bytes = new Uint8Array(await file.arrayBuffer());
      }
      const id = V.uid();
      await V.putBlob(id, bytes, mime);
      const name = file.name && !/^image\.\w+$/i.test(file.name) ? file.name.replace(/\.[^.]+$/, '') : `Scan ${fmtDate(todayISO())}`;
      V.upsert('documents', { id, name, folder: defaults.folder || 'Belege', tags: [], date: defaults.date || todayISO(), mime, size: bytes.length, thumb, ocrText: '', note: '' });
      ids.push(id);
    } catch (e) {
      console.error(e);
      toast(`${file.name || 'Datei'} konnte nicht gespeichert werden.`, 'error');
    }
  }
  if (ids.length) toast(`${ids.length} Dokument${ids.length > 1 ? 'e' : ''} verschlüsselt gespeichert`, 'ok');
  return ids;
}

// ---------- Anzeigen ----------

export async function openDocument(id) {
  const d = V.find('documents', id);
  const blob = await V.getBlob(id);
  if (!d || !blob) { toast('Datei nicht gefunden (evtl. noch nicht vom anderen Gerät abgeglichen).', 'error'); return; }
  const url = URL.createObjectURL(blob);
  const ext = d.mime === 'application/pdf' ? 'pdf' : 'jpg';
  await modal({
    title: d.name,
    wide: true,
    body: d.mime.startsWith('image/') ? `<img class="doc-view" src="${url}" alt="${esc(d.name)}">` : `<iframe class="doc-view-pdf" src="${url}" title="${esc(d.name)}"></iframe>`,
    actions: [
      { label: 'Teilen / Speichern', onClick: async () => {
        const file = new File([blob], `${d.name}.${ext}`, { type: d.mime });
        if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch {} }
        else download(blob, `${d.name}.${ext}`);
        return false;
      } },
      { label: 'Schließen', kind: 'primary' },
    ],
  });
  URL.revokeObjectURL(url);
}

// ---------- Bearbeiten ----------

export function editDocument(d) {
  d = { ...d, tags: d.tags || [] };
  const body = `
    <div class="doc-edit">
      <button type="button" class="doc-thumb big" data-open>${d.thumb ? `<img src="${esc(d.thumb)}" alt="Vorschau">` : `<span class="doc-icon">${d.mime === 'application/pdf' ? 'PDF' : '📄'}</span>`}<span class="small">Öffnen</span></button>
      <div class="doc-fields">
        <label class="field"><span>Name</span><input name="name" value="${esc(d.name)}"></label>
        <div class="grid-form">
          <label class="field"><span>Ordner</span><input name="folder" list="folder-list" value="${esc(d.folder || '')}"><datalist id="folder-list">${folders().map((f) => `<option value="${esc(f)}">`).join('')}</datalist></label>
          <label class="field"><span>Datum</span><input type="date" name="date" value="${esc(d.date || '')}"></label>
        </div>
        <label class="field"><span>Schlagworte (mit Komma getrennt)</span><input name="tags" value="${esc(d.tags.join(', '))}" placeholder="z. B. Garantie, Steuer 2026"></label>
        <p class="muted small">${esc(d.mime)} · ${fileSize(d.size || 0)}</p>
      </div>
    </div>
    <label class="field"><span>Notiz</span><textarea name="note" rows="2">${esc(d.note || '')}</textarea></label>
    <div class="field"><span>Verknüpfte Buchungen</span><div class="tx-links"></div>
      <div class="row"><button type="button" class="btn small" data-linktx>Mit Buchung verknüpfen</button><button type="button" class="btn small" data-newtx>Neue Buchung aus Beleg</button></div>
    </div>
    <div class="field"><span>Erkannter Text</span>
      ${d.mime.startsWith('image/') ? `<div class="row"><button type="button" class="btn small" data-ocr>Text erkennen</button><span class="muted small" data-ocr-status></span></div>` : '<p class="muted small">Texterkennung ist für Fotos/Scans verfügbar.</p>'}
      <textarea name="ocrText" rows="4" placeholder="Wird bei der Suche berücksichtigt">${esc(d.ocrText || '')}</textarea>
    </div>`;
  const collect = (m) => {
    const f = formData(m);
    return { ...d, name: f.name.trim() || d.name, folder: f.folder.trim(), date: f.date, tags: f.tags.split(',').map((s) => s.trim()).filter(Boolean), note: f.note.trim(), ocrText: f.ocrText };
  };
  return modal({
    title: 'Dokument',
    wide: true,
    body,
    actions: [
      { label: 'Löschen', kind: 'danger left', onClick: async () => {
        if (!(await confirmDialog('Dokument endgültig löschen?', 'Löschen', true))) return false;
        for (const t of linkedTx(d.id)) V.upsert('transactions', { ...t, docIds: t.docIds.filter((x) => x !== d.id) });
        V.remove('documents', d.id);
        toast('Dokument gelöscht');
        return true;
      } },
      { label: 'Abbrechen', value: null },
      { label: 'Speichern', kind: 'primary', onClick: (m) => { V.upsert('documents', collect(m)); toast('Gespeichert', 'ok'); return true; } },
    ],
    onOpen: (m, close) => {
      m.querySelector('[data-open]').addEventListener('click', () => openDocument(d.id));
      const drawTx = () => {
        const list = linkedTx(d.id);
        m.querySelector('.tx-links').innerHTML = list.length
          ? `<ul class="chips">${list.map((t) => `<li><span class="chip">${fmtDate(t.date)} · ${esc(t.counterparty || t.description || 'Buchung')} · ${money(t.amount)}</span><button type="button" class="chip-x" data-unlink="${esc(t.id)}" aria-label="Verknüpfung lösen">✕</button></li>`).join('')}</ul>`
          : '<p class="muted small">Noch keiner Buchung zugeordnet.</p>';
        m.querySelectorAll('[data-unlink]').forEach((b) => b.addEventListener('click', () => {
          const t = V.find('transactions', b.dataset.unlink);
          V.upsert('transactions', { ...t, docIds: (t.docIds || []).filter((x) => x !== d.id) });
          drawTx();
        }));
      };
      drawTx();
      m.querySelector('[data-linktx]').addEventListener('click', async () => {
        const id = await chooseTransaction(d);
        if (!id) return;
        const t = V.find('transactions', id);
        V.upsert('transactions', { ...t, docIds: [...new Set([...(t.docIds || []), d.id])] });
        drawTx();
      });
      m.querySelector('[data-newtx]').addEventListener('click', () => {
        const cur = collect(m);
        V.upsert('documents', cur);
        const info = cur.ocrText ? extractReceiptInfo(cur.ocrText) : {};
        close(true);
        setTimeout(() => editTransaction(null, { date: info.date || cur.date || todayISO(), amount: info.amount ? -Math.abs(info.amount) : 0, counterparty: info.merchant || cur.name, docIds: [d.id] }), 0);
      });
      const ocrBtn = m.querySelector('[data-ocr]');
      if (ocrBtn) ocrBtn.addEventListener('click', async () => {
        const status = m.querySelector('[data-ocr-status]');
        ocrBtn.disabled = true;
        status.textContent = 'Lade Texterkennung…';
        try {
          const blob = await V.getBlob(d.id);
          const text = await recognize(blob, (p) => {
            if (p.status === 'recognizing text') status.textContent = `Erkenne Text… ${Math.round(p.progress * 100)} %`;
          });
          m.querySelector('[name=ocrText]').value = text.trim();
          const info = extractReceiptInfo(text);
          status.textContent = info.amount ? `Fertig. Erkannter Betrag: ${money(info.amount)}${info.date ? `, Datum ${fmtDate(info.date)}` : ''}` : 'Fertig.';
        } catch (e) {
          console.error(e);
          status.textContent = 'Texterkennung fehlgeschlagen: ' + e.message;
        } finally {
          ocrBtn.disabled = false;
        }
      });
    },
  });
}

// ---------- Auswahl-Dialoge ----------

export function chooseDocument(exclude = []) {
  const docs = V.list('documents').filter((d) => !exclude.includes(d.id)).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return modal({
    title: 'Dokument wählen',
    body: docs.length
      ? `<input type="search" class="pick-search" placeholder="Suchen…" aria-label="Suchen"><ul class="pick-list">${docs.map((d) => `<li><button type="button" data-pick="${esc(d.id)}" data-s="${esc(`${d.name} ${(d.tags || []).join(' ')} ${d.folder}`.toLowerCase())}">${d.thumb ? `<img src="${esc(d.thumb)}" alt="">` : '📄'} <span>${esc(d.name)}<small class="muted"> ${d.date ? fmtDate(d.date) : ''} · ${esc(d.folder || '')}</small></span></button></li>`).join('')}</ul>`
      : '<p class="muted">Noch keine Dokumente vorhanden.</p>',
    onOpen: (m, close) => {
      m.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => close(b.dataset.pick)));
      const s = m.querySelector('.pick-search');
      if (s) s.addEventListener('input', () => m.querySelectorAll('[data-pick]').forEach((b) => (b.parentElement.hidden = !b.dataset.s.includes(s.value.toLowerCase()))));
    },
  });
}

export function chooseTransaction(doc) {
  const txs = V.list('transactions').filter((t) => !(t.docIds || []).includes(doc.id));
  // Buchungen nahe am Belegdatum zuerst
  const ref = doc.date ? new Date(doc.date).getTime() : Date.now();
  txs.sort((a, b) => Math.abs(new Date(a.date).getTime() - ref) - Math.abs(new Date(b.date).getTime() - ref));
  return modal({
    title: 'Buchung wählen',
    body: txs.length
      ? `<input type="search" class="pick-search" placeholder="Suchen…" aria-label="Suchen"><ul class="pick-list">${txs.slice(0, 300).map((t) => `<li><button type="button" data-pick="${esc(t.id)}" data-s="${esc(`${t.counterparty} ${t.description}`.toLowerCase())}"><span>${fmtDate(t.date)} · ${esc(t.counterparty || t.description || 'Buchung')}</span><span class="num ${t.amount >= 0 ? 'pos' : 'neg'}">${money(t.amount)}</span></button></li>`).join('')}</ul>`
      : '<p class="muted">Keine Buchungen vorhanden.</p>',
    onOpen: (m, close) => {
      m.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => close(b.dataset.pick)));
      const s = m.querySelector('.pick-search');
      if (s) s.addEventListener('input', () => m.querySelectorAll('[data-pick]').forEach((b) => (b.parentElement.hidden = !b.dataset.s.includes(s.value.toLowerCase()))));
    },
  });
}
