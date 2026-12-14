// Service Worker: macht die App offline nutzbar. Speichert nur Programmdateien, keine persönlichen Daten.
const VERSION = 'finanzrechner-1.0.1';
const ASSETS = [ "./", "css/app.css", "icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512-maskable.png", "icons/icon-512.png", "icons/icon.svg", "index.html", "js/charts.js", "js/crypto.js", "js/csv.js", "js/db.js", "js/defaults.js", "js/finance.js", "js/main.js", "js/ocr.js", "js/ui.js", "js/vault.js", "js/version.js", "js/views/dashboard.js", "js/views/documents.js", "js/views/importer.js", "js/views/recurring.js", "js/views/settings.js", "js/views/stocks.js", "js/views/sync.js", "js/views/transactions.js", "manifest.webmanifest", "vendor/tesseract/lang/deu.traineddata.gz", "vendor/tesseract/tesseract-core-lstm.wasm.js", "vendor/tesseract/tesseract-core-relaxedsimd-lstm.wasm.js", "vendor/tesseract/tesseract-core-simd-lstm.wasm.js", "vendor/tesseract/tesseract.min.js", "vendor/tesseract/worker.min.js" ];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return; // Kursabfragen etc. nicht cachen
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request))
  );
});
