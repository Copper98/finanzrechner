// Verschlüsselung: Alle Daten werden mit einem zufälligen Datenschlüssel (AES-256-GCM) verschlüsselt.
// Dieser Datenschlüssel wird selbst wieder verschlüsselt ("eingewickelt"):
//  - mit einem Schlüssel aus dem Masterpasswort (PBKDF2-SHA-256, 600.000 Runden)
//  - optional mit einem Schlüssel aus dem Passkey (WebAuthn PRF-Erweiterung, Face ID / Windows Hello)

export const PBKDF2_ITERATIONS = 600000;
const enc = new TextEncoder();
const dec = new TextDecoder();

export function randomBytes(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}

export function b64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(s);
}

export function unb64(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function b64url(buf) {
  return b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function unb64url(str) {
  let s = str.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return unb64(s);
}

export async function generateDataKey() {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export async function deriveKeyFromPassword(password, salt, iterations = PBKDF2_ITERATIONS) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function deriveKeyFromSecret(secretBytes, info) {
  const base = await crypto.subtle.importKey('raw', secretBytes, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode(info) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBytes(key, bytes) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
  return { iv: b64(iv), ct: b64(ct) };
}

export async function decryptBytes(key, box) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.ct));
  return new Uint8Array(pt);
}

// Binärvariante für große Dateien (Dokumente) – spart Base64-Overhead in IndexedDB
export async function encryptRaw(key, bytes) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
  return { iv, ct };
}

export async function decryptRaw(key, iv, ct) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct));
}

export async function encryptJSON(key, obj) {
  return encryptBytes(key, enc.encode(JSON.stringify(obj)));
}

export async function decryptJSON(key, box) {
  return JSON.parse(dec.decode(await decryptBytes(key, box)));
}

export async function wrapDataKey(wrappingKey, dataKey) {
  const raw = await crypto.subtle.exportKey('raw', dataKey);
  return encryptBytes(wrappingKey, raw);
}

export async function unwrapDataKey(wrappingKey, box) {
  const raw = await decryptBytes(wrappingKey, box);
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
}

// ---------- Passkey (WebAuthn + PRF) ----------

export function passkeySupported() {
  return !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext);
}

function prfOutput(cred) {
  const ext = cred.getClientExtensionResults ? cred.getClientExtensionResults() : {};
  return ext && ext.prf && ext.prf.results && ext.prf.results.first ? new Uint8Array(ext.prf.results.first) : null;
}

// Registriert einen neuen Passkey und liefert {credId, prfSalt, secret}
export async function createPasskey() {
  const prfSalt = randomBytes(32);
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: randomBytes(32),
      rp: { name: 'Finanzrechner' },
      user: { id: randomBytes(16), name: 'Finanzrechner Tresor', displayName: 'Finanzrechner Tresor' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      timeout: 120000,
      extensions: { prf: { eval: { first: prfSalt } } },
    },
  });
  if (!cred) throw new Error('Passkey wurde nicht erstellt.');
  const ext = cred.getClientExtensionResults ? cred.getClientExtensionResults() : {};
  if (!ext.prf || ext.prf.enabled === false) {
    throw new Error('Dieses Gerät/dieser Browser unterstützt die nötige Passkey-Erweiterung (PRF) nicht. Bitte weiter das Masterpasswort nutzen.');
  }
  const credId = new Uint8Array(cred.rawId);
  let secret = prfOutput(cred);
  if (!secret) secret = await getPasskeySecret(b64url(credId), b64(prfSalt));
  return { credId: b64url(credId), prfSalt: b64(prfSalt), secret };
}

export async function getPasskeySecret(credIdB64url, prfSaltB64) {
  const cred = await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(32),
      allowCredentials: [{ type: 'public-key', id: unb64url(credIdB64url) }],
      userVerification: 'required',
      timeout: 120000,
      extensions: { prf: { eval: { first: unb64(prfSaltB64) } } },
    },
  });
  const secret = cred && prfOutput(cred);
  if (!secret) throw new Error('Der Passkey hat keinen Schlüssel geliefert (PRF nicht unterstützt).');
  return secret;
}

export async function sha256Hex(str) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(str));
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
