import * as V from '../vault.js';
import { db } from '../db.js';
import { esc, toast, pickFile, download, passwordDialog, todayISO, TRESOR_ACCEPT } from '../ui.js';

const FILE_NAME = 'finanzrechner.finanztresor';
const hasFSA = 'showSaveFilePicker' in window;

export async function render(root) {
  const local = await V.localSettings();
  const handle = hasFSA ? await db.get('meta', 'syncHandle') : null;
  root.innerHTML = `
    <div class="page-head"><h1>Abgleich & Sicherung</h1></div>
    <section class="card">
      <h2>So funktioniert der Abgleich</h2>
      <p>Windows-PC und iPhone tauschen eine <strong>verschlüsselte Tresor-Datei</strong> aus, die in einem freigegebenen Ordner auf deinem PC liegt. Das iPhone greift über die <strong>Dateien-App im Heim-WLAN</strong> darauf zu. Es gibt keine Cloud und keinen Server: die Datei verlässt dein Heimnetz nicht und ist ohne dein Masterpasswort nicht lesbar.</p>
      <p class="muted small">Beim Zusammenführen gewinnt pro Eintrag immer die neuere Änderung. Löschungen werden ebenfalls übertragen.</p>
      ${local.lastSync ? `<p class="small">Letzter Abgleich auf diesem Gerät: <strong>${new Date(local.lastSync).toLocaleString('de-DE')}</strong></p>` : ''}
    </section>
    ${hasFSA ? `
    <section class="card">
      <h2>Abgleich mit Datei (PC)</h2>
      <p class="small">${handle ? `Verbundene Datei: <strong>${esc(handle.name)}</strong>` : 'Noch keine Tresor-Datei verbunden. Wähle einmalig einen Speicherort im freigegebenen Ordner, z. B. <code>C:\\Finanzrechner\\</code>.'}</p>
      <div class="row">
        <button class="btn primary" data-sync ${handle ? '' : 'disabled'}>Jetzt abgleichen</button>
        <button class="btn" data-choose>${handle ? 'Andere Datei wählen' : 'Neue Tresor-Datei anlegen'}</button>
        <button class="btn" data-open>Vorhandene Datei verbinden</button>
      </div>
    </section>` : `
    <section class="card">
      <h2>Abgleich (iPhone)</h2>
      <ol class="steps">
        <li><button class="btn primary" data-import>1. Tresor-Datei vom PC öffnen und zusammenführen</button><br><span class="muted small">In der Dateien-App unter „Server“ deinen PC-Ordner wählen, dann <code>${FILE_NAME}</code> antippen.</span></li>
        <li><button class="btn" data-export>2. Aktuellen Stand zurück auf den PC speichern</button><br><span class="muted small">Im Teilen-Menü „In Dateien sichern“ wählen, den PC-Ordner öffnen und die vorhandene Datei ersetzen.</span></li>
      </ol>
    </section>`}
    <section class="card">
      <h2>Sicherung</h2>
      <p class="small">Lade regelmäßig eine Sicherung herunter (z. B. auf einen USB-Stick). Sie ist genauso verschlüsselt wie der Tresor.</p>
      <div class="row">
        <button class="btn" data-backup>Sicherung herunterladen</button>
        ${hasFSA ? '<button class="btn" data-import>Sicherung/Datei einlesen und zusammenführen</button>' : ''}
      </div>
    </section>`;

  const q = (s) => root.querySelector(s);
  q('[data-backup]').addEventListener('click', async () => {
    download(await V.exportFile(), `finanzrechner-sicherung-${todayISO()}.finanztresor`);
  });
  root.querySelectorAll('[data-import]').forEach((b) => b.addEventListener('click', async () => {
    const file = await pickFile(TRESOR_ACCEPT);
    if (!file) return;
    await mergeText(await file.text());
    render(root);
  }));
  if (q('[data-export]')) q('[data-export]').addEventListener('click', async () => {
    const blob = await V.exportFile();
    const file = new File([blob], FILE_NAME, { type: 'application/octet-stream' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); await V.setLocalSettings({ lastSync: Date.now() }); } catch (e) { if (e.name !== 'AbortError') toast('Teilen fehlgeschlagen: ' + e.message, 'error'); }
    } else download(blob, FILE_NAME);
  });
  if (hasFSA) {
    q('[data-choose]').addEventListener('click', async () => {
      try {
        const h = await window.showSaveFilePicker({ suggestedName: FILE_NAME, types: [{ description: 'Finanzrechner-Tresor', accept: { 'application/octet-stream': ['.finanztresor'] } }] });
        await db.put('meta', 'syncHandle', h);
        await syncWithHandle(h);
        render(root);
      } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'error'); }
    });
    q('[data-open]').addEventListener('click', async () => {
      try {
        const [h] = await window.showOpenFilePicker({ types: [{ description: 'Finanzrechner-Tresor', accept: { 'application/octet-stream': ['.finanztresor'] } }] });
        await db.put('meta', 'syncHandle', h);
        await syncWithHandle(h);
        render(root);
      } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'error'); }
    });
    q('[data-sync]').addEventListener('click', async () => {
      try { await syncWithHandle(handle); render(root); } catch (e) { toast('Abgleich fehlgeschlagen: ' + e.message, 'error'); }
    });
  }
}

async function mergeText(text) {
  try {
    const f = V.parseFile(text);
    let pw = null;
    if (await V.fileNeedsPassword(f)) {
      pw = await passwordDialog('Anderer Tresor', 'Diese Datei gehört zu einem anderen Tresor. Gib das Masterpasswort dieser Datei ein, um die Daten hier zu übernehmen.');
      if (!pw) return false;
    }
    const s = await V.mergeFile(f, pw);
    await V.setLocalSettings({ lastSync: Date.now() });
    toast(`Abgeglichen: ${s.added} neu, ${s.updated} aktualisiert, ${s.deleted} gelöscht${s.passwordUpdated ? ' · neues Masterpasswort übernommen' : ''}`, 'ok');
    return true;
  } catch (e) {
    toast(e.message, 'error');
    return false;
  }
}

async function syncWithHandle(h) {
  if ((await h.queryPermission({ mode: 'readwrite' })) !== 'granted') {
    if ((await h.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('Kein Zugriff auf die Datei erlaubt.');
  }
  const file = await h.getFile();
  if (file.size > 0) {
    const ok = await mergeText(await file.text());
    if (!ok) return;
  }
  const w = await h.createWritable();
  await w.write(await V.exportFile());
  await w.close();
  await V.setLocalSettings({ lastSync: Date.now() });
  if (!file.size) toast('Tresor-Datei angelegt', 'ok');
}
