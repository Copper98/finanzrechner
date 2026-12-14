// Texterkennung (OCR) direkt auf dem Gerät mit Tesseract.js – kein Upload, keine Cloud.
let workerPromise = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (window.Tesseract) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Texterkennung konnte nicht geladen werden.'));
    document.head.appendChild(s);
  });
}

async function getWorker(onProgress) {
  if (!workerPromise) {
    workerPromise = (async () => {
      const base = new URL('vendor/tesseract/', document.baseURI).href;
      await loadScript(base + 'tesseract.min.js');
      return window.Tesseract.createWorker('deu', 1, {
        workerPath: base + 'worker.min.js',
        corePath: base,
        langPath: base + 'lang',
        workerBlobURL: false,
        gzip: true,
        logger: (m) => currentProgress && currentProgress(m),
      });
    })().catch((e) => {
      workerPromise = null;
      throw e;
    });
  }
  currentProgress = onProgress;
  return workerPromise;
}

let currentProgress = null;

export async function recognize(blob, onProgress) {
  const worker = await getWorker(onProgress);
  currentProgress = onProgress;
  const { data } = await worker.recognize(blob);
  return data.text || '';
}

// Betrag und Datum aus Belegtext erraten
export function extractReceiptInfo(text) {
  const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const amountRe = /(-?\d{1,3}(?:[.\s]\d{3})*,\d{2}|-?\d+,\d{2}|-?\d+\.\d{2})(?!\d)/g;
  const toCents = (s) => {
    let v = s.replace(/\s/g, '');
    if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.');
    return Math.round(parseFloat(v) * 100);
  };
  let amount = null;
  const keys = /(summe|gesamt|total|zu zahlen|endbetrag|rechnungsbetrag|betrag|bar|karte|ec-?cash|girocard)/i;
  for (const l of lines) {
    if (!keys.test(l) || /mwst|ust|netto|steuer|rückgeld|zurück/i.test(l)) continue;
    const m = l.match(amountRe);
    if (m) { amount = toCents(m[m.length - 1]); break; }
  }
  if (amount == null) {
    let max = 0;
    for (const l of lines) for (const m of l.match(amountRe) || []) max = Math.max(max, toCents(m));
    amount = max || null;
  }
  let date = null;
  const dm = text.match(/(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})(?!\d)/);
  if (dm) {
    const y = dm[3].length === 2 ? 2000 + +dm[3] : +dm[3];
    if (+dm[2] >= 1 && +dm[2] <= 12 && +dm[1] >= 1 && +dm[1] <= 31) date = `${y}-${String(dm[2]).padStart(2, '0')}-${String(dm[1]).padStart(2, '0')}`;
  }
  const merchant = lines.find((l) => /[a-zäöü]{3,}/i.test(l) && !/^\d/.test(l)) || '';
  return { amount, date, merchant: merchant.slice(0, 60) };
}
