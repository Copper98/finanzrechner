import * as V from './vault.js';
import * as C from './crypto.js';
import { esc, toast, modal, pickFile, confirmDialog, TRESOR_ACCEPT } from './ui.js';
import { hideTip } from './charts.js';
import * as dashboard from './views/dashboard.js';
import * as transactions from './views/transactions.js';
import * as importer from './views/importer.js';
import * as recurring from './views/recurring.js';
import * as documents from './views/documents.js';
import * as stocks from './views/stocks.js';
import * as sync from './views/sync.js';
import * as settings from './views/settings.js';

const ROUTES = {
  uebersicht: { view: dashboard, label: 'Übersicht', short: 'Start', icon: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>' },
  buchungen: { view: transactions, label: 'Buchungen', short: 'Umsätze', icon: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>' },
  fixkosten: { view: recurring, label: 'Fixkosten', icon: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>' },
  dokumente: { view: documents, label: 'Dokumente', short: 'Belege', icon: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>' },
  aktien: { view: stocks, label: 'Aktien', icon: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>' },
  abgleich: { view: sync, label: 'Abgleich', short: 'Sync', icon: '<path d="M7 7h13l-3-3M17 17H4l3 3"/>' },
  einstellungen: { view: settings, label: 'Einstellungen', short: 'Mehr', icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>' },
  import: { view: importer, hidden: true, parent: 'buchungen' },
};

const app = document.getElementById('app');
let cleanup = null;
let currentRoute = '';

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const params = Object.fromEntries(new URLSearchParams(qs || ''));
  return { route: ROUTES[path] ? path : 'uebersicht', params };
}

// ---------- Sperrbildschirm ----------

async function showLock() {
  document.body.classList.add('locked');
  const exists = await V.hasVault();
  const pk = exists ? await V.passkeyInfo() : null;
  app.innerHTML = `
    <main class="lock">
      <div class="lock-card">
        <img src="icons/icon.svg" alt="" class="lock-logo" width="64" height="64">
        <h1>Finanzrechner</h1>
        ${exists ? `
          <p class="muted">Dein Tresor ist verschlüsselt und gesperrt.</p>
          ${pk ? `<button class="btn primary block" data-passkey>Mit Face ID / Windows Hello entsperren</button><div class="or">oder</div>` : ''}
          <form data-unlock>
            <label class="field"><span>Masterpasswort</span><input type="password" name="pw" autocomplete="current-password" required></label>
            <button class="btn ${pk ? '' : 'primary'} block" type="submit">Entsperren</button>
          </form>` : `
          <p>Dein persönliches Finanztool. Alle Daten bleiben <strong>verschlüsselt auf deinen eigenen Geräten</strong>.</p>
          <form data-create>
            <label class="field"><span>Masterpasswort festlegen (mind. 10 Zeichen)</span><input type="password" name="pw" autocomplete="new-password" minlength="10" required></label>
            <label class="field"><span>Passwort wiederholen</span><input type="password" name="pw2" autocomplete="new-password" required></label>
            <p class="warn small">Wichtig: Das Passwort kann nicht wiederhergestellt werden. Ohne es sind die Daten verloren. Schreib es dir an einem sicheren Ort auf.</p>
            <button class="btn primary block" type="submit">Tresor anlegen</button>
          </form>
          <div class="or">oder</div>
          <button class="btn block" data-fromfile>Tresor von meinem anderen Gerät übernehmen</button>`}
        <p class="status small" role="alert"></p>
      </div>
    </main>`;
  const status = app.querySelector('.status');
  const busy = (on, text = '') => {
    app.querySelectorAll('button, input').forEach((b) => (b.disabled = on));
    status.textContent = text;
    status.classList.remove('neg');
  };
  const fail = (e) => {
    busy(false);
    status.textContent = e.message || String(e);
    status.classList.add('neg');
  };
  const unlockForm = app.querySelector('[data-unlock]');
  if (unlockForm) unlockForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = unlockForm.pw.value;
    busy(true, 'Entsperre…');
    try { await V.unlockWithPassword(pw); afterUnlock(); } catch (err) { fail(err); unlockForm.pw.select(); }
  });
  const pkBtn = app.querySelector('[data-passkey]');
  if (pkBtn) pkBtn.addEventListener('click', async () => {
    busy(true, 'Warte auf Passkey…');
    try { await V.unlockWithPasskey(); afterUnlock(); } catch (err) { fail(err.name === 'NotAllowedError' ? new Error('Abgebrochen. Du kannst es erneut versuchen oder das Passwort nutzen.') : err); }
  });
  const createForm = app.querySelector('[data-create]');
  if (createForm) createForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { pw, pw2 } = createForm;
    if (pw.value.length < 10) return fail(new Error('Bitte mindestens 10 Zeichen verwenden.'));
    if (pw.value !== pw2.value) return fail(new Error('Die Passwörter stimmen nicht überein.'));
    busy(true, 'Lege verschlüsselten Tresor an…');
    try {
      await V.create(pw.value);
      afterUnlock();
      offerPasskey();
    } catch (err) { fail(err); }
  });
  const fromFile = app.querySelector('[data-fromfile]');
  if (fromFile) fromFile.addEventListener('click', async () => {
    const file = await pickFile(TRESOR_ACCEPT);
    if (!file) return;
    try {
      const f = V.parseFile(await file.text());
      const pw = await modal({
        title: 'Tresor übernehmen',
        body: `<p>Gib das Masterpasswort ein, das du auf dem anderen Gerät verwendest.</p><label class="field"><span>Masterpasswort</span><input type="password" name="pw" autocomplete="current-password"></label>`,
        actions: [{ label: 'Abbrechen', value: null }, { label: 'Übernehmen', kind: 'primary', onClick: (m) => m.querySelector('[name=pw]').value || false }],
      });
      if (!pw) return;
      busy(true, 'Entschlüssele und übernehme Daten…');
      await V.createFromFile(f, pw);
      await V.setLocalSettings({ lastSync: Date.now() });
      afterUnlock();
      toast('Tresor übernommen', 'ok');
      offerPasskey();
    } catch (err) { fail(err); }
  });
  const first = app.querySelector('input[name=pw]');
  if (first && !pk && !matchMedia('(pointer: coarse)').matches) first.focus();
}

async function offerPasskey() {
  if (!C.passkeySupported()) return;
  const ok = await confirmDialog('Möchtest du zusätzlich einen Passkey einrichten? Dann kannst du den Tresor auf diesem Gerät mit Face ID bzw. Windows Hello entsperren. Das Masterpasswort bleibt als Rückfall-Option.', 'Passkey einrichten');
  if (!ok) return;
  try { await V.registerPasskey(); toast('Passkey eingerichtet', 'ok'); }
  catch (e) { toast(e.name === 'NotAllowedError' ? 'Passkey-Einrichtung abgebrochen.' : e.message, 'error'); }
}

// ---------- App-Gerüst ----------

function afterUnlock() {
  document.body.classList.remove('locked');
  lastActivity = Date.now();
  app.innerHTML = `
    <nav class="nav" aria-label="Hauptmenü">
      <div class="brand"><img src="icons/icon.svg" alt="" width="28" height="28"><span>Finanzrechner</span></div>
      <ul>${Object.entries(ROUTES).filter(([, r]) => !r.hidden).map(([k, r]) => `<li><a href="#/${k}" data-route="${k}"><svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true">${r.icon}</svg><span class="nav-label nav-short">${r.short || r.label}</span><span class="nav-label nav-long">${r.label}</span></a></li>`).join('')}</ul>
      <button class="btn lock-btn" data-lock>🔒 Sperren</button>
    </nav>
    <main id="view" class="view" tabindex="-1"></main>`;
  app.querySelector('[data-lock]').addEventListener('click', () => V.lock());
  route();
}

async function route() {
  if (!V.isUnlocked()) return;
  hideTip();
  const { route: r, params } = parseHash();
  const view = document.getElementById('view');
  if (!view) return;
  if (typeof cleanup === 'function') cleanup();
  cleanup = null;
  const def = ROUTES[r];
  const active = def.parent || r;
  app.querySelectorAll('[data-route]').forEach((a) => a.classList.toggle('active', a.dataset.route === active));
  if (r !== currentRoute) window.scrollTo(0, 0);
  currentRoute = r;
  try {
    cleanup = await def.view.render(view, params);
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="card"><p class="neg">Fehler beim Anzeigen: ${esc(e.message)}</p></div>`;
  }
}

// Bei Datenänderung aktuelle Ansicht neu zeichnen (außer wenn ein Dialog offen ist)
let rerenderTimer = null;
V.onChange(() => {
  if (!V.isUnlocked()) {
    if (!document.body.classList.contains('locked')) {
      document.querySelectorAll('.modal-backdrop').forEach((m) => m.remove());
      hideTip();
      showLock();
    }
    return;
  }
  clearTimeout(rerenderTimer);
  rerenderTimer = setTimeout(() => {
    if (document.querySelector('.modal-backdrop')) return waitForModalClose();
    if (document.getElementById('view')) route();
  }, 60);
});

function waitForModalClose() {
  const obs = new MutationObserver(() => {
    if (!document.querySelector('.modal-backdrop')) {
      obs.disconnect();
      route();
    }
  });
  obs.observe(document.body, { childList: true });
}

window.addEventListener('hashchange', route);

// ---------- Automatische Sperre ----------

let lastActivity = Date.now();
let autoLockMin = 5;
['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach((ev) => window.addEventListener(ev, () => (lastActivity = Date.now()), { passive: true, capture: true }));
setInterval(checkLock, 10000);
document.addEventListener('visibilitychange', checkLock);
async function checkLock() {
  if (!V.isUnlocked()) return;
  autoLockMin = (await V.localSettings()).autoLockMin || 5;
  if (Date.now() - lastActivity > autoLockMin * 60000) {
    V.lock();
    toast('Automatisch gesperrt');
  }
}

// ---------- Start ----------

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service Worker:', e));
}

if (!window.isSecureContext || !crypto.subtle) {
  app.innerHTML = '<main class="lock"><div class="lock-card"><h1>Finanzrechner</h1><p class="neg">Die App muss über https:// (oder lokal über localhost) geöffnet werden, damit die Verschlüsselung funktioniert.</p></div></main>';
} else {
  showLock();
}
