// Der Tresor: hält die entschlüsselten Daten nur im Arbeitsspeicher, solange die App entsperrt ist.
import { db } from './db.js';
import * as C from './crypto.js';
import { defaultData } from './defaults.js';

let dataKey = null; // CryptoKey, nur im RAM
let data = null; // entschlüsselte Daten, nur im RAM
let saveChain = Promise.resolve();
const listeners = new Set();

export const COLLECTIONS = ['categories', 'transactions', 'recurring', 'rules', 'documents', 'watchlist'];

export function uid() {
  return Date.now().toString(36) + '-' + C.b64url(C.randomBytes(9));
}

export function now() {
  return Date.now();
}

export function isUnlocked() {
  return !!dataKey;
}

export async function hasVault() {
  return !!(await db.get('meta', 'keys'));
}

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch (e) {
      console.error(e);
    }
  });
}

export async function create(password) {
  const salt = C.randomBytes(16);
  const pwKey = await C.deriveKeyFromPassword(password, salt);
  dataKey = await C.generateDataKey();
  const keys = {
    vaultId: uid(),
    salt: C.b64(salt),
    iterations: C.PBKDF2_ITERATIONS,
    wrappedPw: await C.wrapDataKey(pwKey, dataKey),
    pwUpdatedAt: now(),
  };
  await db.put('meta', 'keys', keys);
  data = defaultData(uid, now());
  await persist();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  emit();
}

export async function unlockWithPassword(password) {
  const keys = await db.get('meta', 'keys');
  const pwKey = await C.deriveKeyFromPassword(password, C.unb64(keys.salt), keys.iterations);
  let k;
  try {
    k = await C.unwrapDataKey(pwKey, keys.wrappedPw);
  } catch {
    throw new Error('Falsches Passwort.');
  }
  await loadWithKey(k);
}

export async function passkeyInfo() {
  return db.get('meta', 'passkey');
}

export async function unlockWithPasskey() {
  const pk = await db.get('meta', 'passkey');
  if (!pk) throw new Error('Kein Passkey eingerichtet.');
  const secret = await C.getPasskeySecret(pk.credId, pk.prfSalt);
  const wrapKey = await C.deriveKeyFromSecret(secret, 'finanzrechner-passkey-v1');
  let k;
  try {
    k = await C.unwrapDataKey(wrapKey, pk.wrapped);
  } catch {
    throw new Error('Passkey passt nicht zu diesem Tresor. Bitte mit Passwort entsperren und Passkey neu einrichten.');
  }
  await loadWithKey(k);
}

async function loadWithKey(k) {
  const box = await db.get('vault', 'main');
  const d = await C.decryptJSON(k, box);
  dataKey = k;
  data = migrate(d);
  emit();
}

function migrate(d) {
  const base = defaultData(uid, 0);
  for (const c of COLLECTIONS) if (!Array.isArray(d[c])) d[c] = [];
  d.settings = Object.assign({}, base.settings, d.settings || {});
  return d;
}

export function lock() {
  dataKey = null;
  data = null;
  emit();
}

export async function registerPasskey() {
  requireUnlocked();
  const { credId, prfSalt, secret } = await C.createPasskey();
  const wrapKey = await C.deriveKeyFromSecret(secret, 'finanzrechner-passkey-v1');
  await db.put('meta', 'passkey', { credId, prfSalt, wrapped: await C.wrapDataKey(wrapKey, dataKey), createdAt: now() });
}

export async function removePasskey() {
  await db.del('meta', 'passkey');
}

export async function changePassword(oldPw, newPw) {
  requireUnlocked();
  const keys = await db.get('meta', 'keys');
  const oldKey = await C.deriveKeyFromPassword(oldPw, C.unb64(keys.salt), keys.iterations);
  try {
    await C.unwrapDataKey(oldKey, keys.wrappedPw);
  } catch {
    throw new Error('Das bisherige Passwort ist falsch.');
  }
  const salt = C.randomBytes(16);
  const newKey = await C.deriveKeyFromPassword(newPw, salt);
  keys.salt = C.b64(salt);
  keys.iterations = C.PBKDF2_ITERATIONS;
  keys.wrappedPw = await C.wrapDataKey(newKey, dataKey);
  keys.pwUpdatedAt = now();
  await db.put('meta', 'keys', keys);
}

function requireUnlocked() {
  if (!dataKey) throw new Error('Tresor ist gesperrt.');
}

async function persist() {
  const box = await C.encryptJSON(dataKey, data);
  await db.put('vault', 'main', box);
}

export function save() {
  requireUnlocked();
  saveChain = saveChain.then(persist).catch((e) => console.error('Speichern fehlgeschlagen', e));
  emit();
  return saveChain;
}

// ---------- Datenzugriff ----------

export function get() {
  requireUnlocked();
  return data;
}

export function list(coll) {
  return data ? data[coll].filter((x) => !x.deleted) : [];
}

export function find(coll, id) {
  return data ? data[coll].find((x) => x.id === id && !x.deleted) : undefined;
}

export function upsert(coll, item) {
  requireUnlocked();
  const arr = data[coll];
  item.updatedAt = now();
  if (!item.id) {
    item.id = uid();
    arr.push(item);
  } else {
    const i = arr.findIndex((x) => x.id === item.id);
    if (i >= 0) arr[i] = Object.assign({}, arr[i], item);
    else arr.push(item);
  }
  save();
  return item;
}

export function upsertMany(coll, items) {
  requireUnlocked();
  const t = now();
  for (const item of items) {
    item.updatedAt = t;
    if (!item.id) item.id = uid();
    data[coll].push(item);
  }
  save();
}

export function remove(coll, id) {
  requireUnlocked();
  const item = data[coll].find((x) => x.id === id);
  if (!item) return;
  // "Grabstein" behalten, damit die Löschung beim Abgleich auf dem anderen Gerät ankommt
  for (const k of Object.keys(item)) if (!['id'].includes(k)) delete item[k];
  item.deleted = true;
  item.updatedAt = now();
  if (coll === 'documents') db.del('blobs', id).catch(() => {});
  save();
}

export function settings() {
  return data ? data.settings : {};
}

export function setSettings(patch) {
  requireUnlocked();
  Object.assign(data.settings, patch, { updatedAt: now() });
  save();
}

// ---------- Dokument-Dateien (verschlüsselt, getrennt gespeichert) ----------

export async function putBlob(id, bytes, mime) {
  requireUnlocked();
  const { iv, ct } = await C.encryptRaw(dataKey, bytes);
  await db.put('blobs', id, { iv, ct, mime, updatedAt: now() });
}

export async function getBlob(id) {
  requireUnlocked();
  const rec = await db.get('blobs', id);
  if (!rec) return null;
  const bytes = await C.decryptRaw(dataKey, rec.iv, rec.ct);
  return new Blob([bytes], { type: rec.mime || 'application/octet-stream' });
}

// ---------- Tresor-Datei für Abgleich und Sicherung ----------

export async function exportFile() {
  requireUnlocked();
  await saveChain;
  const keys = await db.get('meta', 'keys');
  const box = await db.get('vault', 'main');
  const blobIds = await db.keys('blobs');
  const liveDocs = new Set(list('documents').map((d) => d.id));
  const blobs = [];
  for (const id of blobIds) {
    if (!liveDocs.has(id)) continue;
    const r = await db.get('blobs', id);
    blobs.push({ id, iv: C.b64(r.iv), ct: C.b64(r.ct), mime: r.mime, updatedAt: r.updatedAt });
  }
  const file = {
    format: 'finanzrechner-tresor',
    version: 1,
    exportedAt: new Date().toISOString(),
    keys: { vaultId: keys.vaultId, salt: keys.salt, iterations: keys.iterations, wrappedPw: keys.wrappedPw, pwUpdatedAt: keys.pwUpdatedAt },
    vault: box,
    blobs,
  };
  return new Blob([JSON.stringify(file)], { type: 'application/octet-stream' });
}

export function parseFile(text) {
  let f;
  try {
    f = JSON.parse(text);
  } catch {
    throw new Error('Das ist keine gültige Tresor-Datei.');
  }
  if (f.format !== 'finanzrechner-tresor') throw new Error('Das ist keine Finanzrechner-Tresor-Datei.');
  return f;
}

async function keyFromFile(f, password) {
  const pwKey = await C.deriveKeyFromPassword(password, C.unb64(f.keys.salt), f.keys.iterations);
  try {
    return await C.unwrapDataKey(pwKey, f.keys.wrappedPw);
  } catch {
    throw new Error('Falsches Passwort für diese Tresor-Datei.');
  }
}

// Neues Gerät: Tresor aus Datei übernehmen
export async function createFromFile(f, password) {
  const k = await keyFromFile(f, password);
  const d = await C.decryptJSON(k, f.vault);
  await db.wipe();
  await db.put('meta', 'keys', f.keys);
  await db.put('vault', 'main', f.vault);
  for (const b of f.blobs || []) {
    await db.put('blobs', b.id, { iv: C.unb64(b.iv), ct: C.unb64(b.ct).buffer, mime: b.mime, updatedAt: b.updatedAt });
  }
  dataKey = k;
  data = migrate(d);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  emit();
}

// Prüft, ob die Datei mit dem aktuellen Schlüssel lesbar ist (gleicher Tresor)
export async function fileNeedsPassword(f) {
  requireUnlocked();
  try {
    await C.decryptJSON(dataKey, f.vault);
    return false;
  } catch {
    return true;
  }
}

// Zusammenführen: pro Eintrag gewinnt die neuere Änderung. Liefert eine Statistik.
export async function mergeFile(f, password) {
  requireUnlocked();
  const foreignKey = password ? await keyFromFile(f, password) : dataKey;
  const incoming = migrate(await C.decryptJSON(foreignKey, f.vault));
  const stats = { added: 0, updated: 0, deleted: 0 };
  for (const coll of COLLECTIONS) {
    const map = new Map(data[coll].map((x) => [x.id, x]));
    for (const inc of incoming[coll]) {
      const cur = map.get(inc.id);
      if (!cur) {
        data[coll].push(inc);
        map.set(inc.id, inc);
        if (inc.deleted) stats.deleted++;
        else stats.added++;
      } else if ((inc.updatedAt || 0) > (cur.updatedAt || 0)) {
        const i = data[coll].indexOf(cur);
        data[coll][i] = inc;
        if (inc.deleted && !cur.deleted) stats.deleted++;
        else stats.updated++;
      }
    }
  }
  if ((incoming.settings.updatedAt || 0) > (data.settings.updatedAt || 0)) data.settings = incoming.settings;
  // Dokument-Dateien übernehmen, die hier fehlen
  const have = new Set(await db.keys('blobs'));
  for (const b of f.blobs || []) {
    if (have.has(b.id)) continue;
    const doc = data.documents.find((d) => d.id === b.id);
    if (!doc || doc.deleted) continue;
    if (foreignKey === dataKey) {
      await db.put('blobs', b.id, { iv: C.unb64(b.iv), ct: C.unb64(b.ct).buffer, mime: b.mime, updatedAt: b.updatedAt });
    } else {
      const bytes = await C.decryptRaw(foreignKey, C.unb64(b.iv), C.unb64(b.ct));
      await putBlob(b.id, bytes, b.mime);
    }
  }
  // Gelöschte Dokumente auch lokal entfernen
  for (const d of data.documents) if (d.deleted && have.has(d.id)) await db.del('blobs', d.id);
  // Neueres Masterpasswort vom anderen Gerät übernehmen (gleicher Tresor)
  if (foreignKey === dataKey) {
    const keys = await db.get('meta', 'keys');
    if ((f.keys.pwUpdatedAt || 0) > (keys.pwUpdatedAt || 0)) {
      await db.put('meta', 'keys', Object.assign({}, keys, { salt: f.keys.salt, iterations: f.keys.iterations, wrappedPw: f.keys.wrappedPw, pwUpdatedAt: f.keys.pwUpdatedAt }));
      stats.passwordUpdated = true;
    }
  }
  await save();
  return stats;
}

export async function deleteEverything() {
  lock();
  await db.wipe();
}

// Gerätespezifische (nicht synchronisierte, unverschlüsselte) Einstellungen
export async function localSettings() {
  return Object.assign({ autoLockMin: 5 }, (await db.get('meta', 'local')) || {});
}

export async function setLocalSettings(patch) {
  const cur = await localSettings();
  await db.put('meta', 'local', Object.assign(cur, patch));
}
