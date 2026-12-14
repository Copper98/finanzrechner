import * as V from '../vault.js';
import * as C from '../crypto.js';
import { esc, modal, formData, toast, confirmDialog, fileSize } from '../ui.js';
import { APP_VERSION } from '../version.js';

export async function render(root) {
  const local = await V.localSettings();
  const pk = await V.passkeyInfo();
  const s = V.settings();
  const cats = V.list('categories');
  const rules = V.list('rules').slice().sort((a, b) => a.keyword.localeCompare(b.keyword, 'de'));
  let storage = '';
  if (navigator.storage?.estimate) {
    const e = await navigator.storage.estimate();
    const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    storage = `${fileSize(e.usage || 0)} belegt${persisted ? ' · dauerhaft gespeichert' : ''}`;
  }
  root.innerHTML = `
    <div class="page-head"><h1>Einstellungen</h1><button class="btn" data-lock-now>🔒 Jetzt sperren</button></div>
    <section class="card">
      <h2>Sicherheit</h2>
      <div class="setting"><div><strong>Passkey (Face ID / Windows Hello)</strong><p class="muted small">${pk ? `Auf diesem Gerät eingerichtet seit ${new Date(pk.createdAt).toLocaleDateString('de-DE')}.` : 'Schneller entsperren mit Gesicht, Fingerabdruck oder Geräte-PIN. Wird pro Gerät eingerichtet.'}</p></div>
        ${pk ? '<button class="btn" data-pk-remove>Entfernen</button>' : `<button class="btn primary" data-pk-add ${C.passkeySupported() ? '' : 'disabled'}>Einrichten</button>`}</div>
      <div class="setting"><div><strong>Masterpasswort ändern</strong><p class="muted small">Das neue Passwort wird beim nächsten Abgleich auf das andere Gerät übertragen.</p></div><button class="btn" data-pw>Ändern</button></div>
      <div class="setting"><div><strong>Automatisch sperren nach</strong></div>
        <select name="autoLock">${[1, 2, 5, 10, 15, 30].map((m) => `<option value="${m}" ${local.autoLockMin === m ? 'selected' : ''}>${m} Min. Inaktivität</option>`).join('')}</select></div>
    </section>
    <section class="card">
      <h2>Aktienkurse</h2>
      <p class="muted small">Kostenlosen Schlüssel auf finnhub.io anlegen („Get free API key“). Der Schlüssel wird verschlüsselt im Tresor gespeichert.</p>
      <div class="row"><input name="finnhubKey" type="password" autocomplete="off" value="${esc(s.finnhubKey || '')}" placeholder="Finnhub API-Schlüssel" aria-label="Finnhub API-Schlüssel"><button class="btn" data-key>Speichern</button></div>
    </section>
    <section class="card">
      <div class="card-head"><h2>Kategorien</h2><button class="btn small" data-cat-new>+ Kategorie</button></div>
      ${['expense', 'income'].map((type) => `<h3 class="date-head">${type === 'expense' ? 'Ausgaben' : 'Einnahmen'}</h3><ul class="chips">${cats.filter((c) => c.type === type).map((c) => `<li><button class="chip" data-cat="${esc(c.id)}">${esc(c.icon)} ${esc(c.name)}</button></li>`).join('')}</ul>`).join('')}
    </section>
    <section class="card">
      <div class="card-head"><h2>Regeln für automatische Zuordnung</h2><button class="btn small" data-rule-new>+ Regel</button></div>
      <p class="muted small">Enthält Empfänger oder Verwendungszweck das Stichwort, wird die Kategorie automatisch gesetzt (beim Import und bei neuen Buchungen).</p>
      <details><summary>${rules.length} Regeln anzeigen</summary>
      <ul class="rule-list">${rules.map((r) => `<li><code>${esc(r.keyword)}</code> → ${esc(V.find('categories', r.categoryId)?.name || '–')} <button class="icon-btn" data-rule-del="${esc(r.id)}" aria-label="Regel löschen">✕</button></li>`).join('')}</ul></details>
    </section>
    <section class="card">
      <h2>Über</h2>
      <p class="small">Finanzrechner ${APP_VERSION} · ${storage}</p>
      <p class="muted small">Alle Daten liegen verschlüsselt (AES-256) nur auf diesem Gerät. Die App sendet keine Daten an Server. Einzige Ausnahme: für Aktienkurse werden die Kürzel deiner Watchlist bei Finnhub abgefragt.</p>
    </section>
    <section class="card danger-zone">
      <h2>Alle Daten löschen</h2>
      <p class="small">Löscht den Tresor auf diesem Gerät unwiderruflich. Andere Geräte und Sicherungsdateien bleiben unberührt.</p>
      <button class="btn danger" data-wipe>Alles auf diesem Gerät löschen</button>
    </section>`;

  const q = (sel) => root.querySelector(sel);
  q('[data-lock-now]').addEventListener('click', () => V.lock());
  q('[name=autoLock]').addEventListener('change', async (e) => { await V.setLocalSettings({ autoLockMin: +e.target.value }); toast('Gespeichert', 'ok'); });
  q('[data-key]').addEventListener('click', () => { V.setSettings({ finnhubKey: q('[name=finnhubKey]').value.trim() }); toast('API-Schlüssel gespeichert', 'ok'); });
  if (q('[data-pk-add]')) q('[data-pk-add]').addEventListener('click', async () => {
    try { await V.registerPasskey(); toast('Passkey eingerichtet', 'ok'); render(root); }
    catch (e) { toast(e.name === 'NotAllowedError' ? 'Abgebrochen.' : e.message, 'error'); }
  });
  if (q('[data-pk-remove]')) q('[data-pk-remove]').addEventListener('click', async () => {
    if (!(await confirmDialog('Passkey auf diesem Gerät entfernen? Du entsperrst dann wieder mit dem Masterpasswort.', 'Entfernen'))) return;
    await V.removePasskey(); render(root);
  });
  q('[data-pw]').addEventListener('click', changePasswordDialog);
  q('[data-cat-new]').addEventListener('click', () => editCategory());
  root.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => editCategory(V.find('categories', b.dataset.cat))));
  q('[data-rule-new]').addEventListener('click', () => editRule());
  root.querySelectorAll('[data-rule-del]').forEach((b) => b.addEventListener('click', () => { V.remove('rules', b.dataset.ruleDel); }));
  q('[data-wipe]').addEventListener('click', async () => {
    if (!(await confirmDialog('Wirklich ALLE Daten auf diesem Gerät löschen? Das kann nicht rückgängig gemacht werden.', 'Endgültig löschen', true))) return;
    await V.deleteEverything();
    location.hash = '#/';
    location.reload();
  });
}

function changePasswordDialog() {
  return modal({
    title: 'Masterpasswort ändern',
    body: `<label class="field"><span>Bisheriges Passwort</span><input type="password" name="old" autocomplete="current-password"></label>
      <label class="field"><span>Neues Passwort (mind. 10 Zeichen)</span><input type="password" name="new1" autocomplete="new-password"></label>
      <label class="field"><span>Neues Passwort wiederholen</span><input type="password" name="new2" autocomplete="new-password"></label>`,
    actions: [
      { label: 'Abbrechen', value: null },
      { label: 'Ändern', kind: 'primary', onClick: async (m) => {
        const f = formData(m);
        if (f.new1.length < 10) { toast('Das neue Passwort braucht mindestens 10 Zeichen.', 'error'); return false; }
        if (f.new1 !== f.new2) { toast('Die neuen Passwörter stimmen nicht überein.', 'error'); return false; }
        try { await V.changePassword(f.old, f.new1); toast('Passwort geändert', 'ok'); return true; }
        catch (e) { toast(e.message, 'error'); return false; }
      } },
    ],
  });
}

function editCategory(c) {
  const isNew = !c;
  c = c ? { ...c } : { name: '', icon: '🏷️', type: 'expense' };
  const actions = [];
  if (!isNew) actions.push({ label: 'Löschen', kind: 'danger left', onClick: async () => {
    const used = V.list('transactions').filter((t) => t.categoryId === c.id).length;
    if (!(await confirmDialog(`Kategorie löschen?${used ? ` ${used} Buchungen verlieren dann ihre Kategorie.` : ''}`, 'Löschen', true))) return false;
    V.remove('categories', c.id);
    return true;
  } });
  actions.push({ label: 'Abbrechen', value: null });
  actions.push({ label: 'Speichern', kind: 'primary', onClick: (m) => {
    const f = formData(m);
    if (!f.name.trim()) { toast('Bitte einen Namen angeben.', 'error'); return false; }
    V.upsert('categories', { ...c, name: f.name.trim(), icon: f.icon.trim() || '🏷️', type: f.type });
    return true;
  } });
  return modal({
    title: isNew ? 'Neue Kategorie' : 'Kategorie bearbeiten',
    body: `<div class="grid-form"><label class="field"><span>Symbol</span><input name="icon" value="${esc(c.icon)}" maxlength="4"></label>
      <label class="field"><span>Art</span><select name="type"><option value="expense" ${c.type === 'expense' ? 'selected' : ''}>Ausgabe</option><option value="income" ${c.type === 'income' ? 'selected' : ''}>Einnahme</option></select></label></div>
      <label class="field"><span>Name</span><input name="name" value="${esc(c.name)}"></label>`,
    actions,
  });
}

function editRule() {
  const cats = V.list('categories');
  return modal({
    title: 'Neue Regel',
    body: `<label class="field"><span>Stichwort (Groß-/Kleinschreibung egal)</span><input name="keyword" placeholder="z. B. edeka"></label>
      <label class="field"><span>Kategorie</span><select name="categoryId">${cats.map((c) => `<option value="${esc(c.id)}">${esc(c.icon)} ${esc(c.name)}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" name="apply" checked><span>Auf bestehende Buchungen ohne Kategorie anwenden</span></label>`,
    actions: [
      { label: 'Abbrechen', value: null },
      { label: 'Speichern', kind: 'primary', onClick: (m) => {
        const f = formData(m);
        const kw = f.keyword.trim().toLowerCase();
        if (!kw) { toast('Bitte ein Stichwort angeben.', 'error'); return false; }
        V.upsert('rules', { keyword: kw, categoryId: f.categoryId });
        if (f.apply) {
          let n = 0;
          for (const t of V.list('transactions')) {
            if (V.find('categories', t.categoryId)) continue;
            if (`${t.counterparty} ${t.description}`.toLowerCase().includes(kw)) { V.upsert('transactions', { ...t, categoryId: f.categoryId }); n++; }
          }
          if (n) toast(`${n} Buchungen zugeordnet`, 'ok');
        }
        return true;
      } },
    ],
  });
}
