// PDF+ (pdfplus) - Service Worker
// ارفع رقم الكاش مع كل تحديث، ومعه APP_BUILD في index.html (نفس الرقم)
const CACHE_NAME = 'pdfplus-v21';
const ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
// المكتبات والخط: نسخ ثابتة تُنقل من الكاش السابق بدل تنزيلها مع كل تحديث.
// إذا تغيّرت نسخة ملف، غيّر رقم LIB_CACHE حتى يُنزّل من جديد
const LIB_CACHE = 'pdfplus-lib-4';
// ما تغيّر فيها عن الكاش السابق يُنزّل، والباقي يُنقل منه
const LIB_OLD = 'pdfplus-lib-3', LIB_NEW = ['./lib/pdf.worker.min.mjs'];
const LIBS = ['pdf.min.mjs', 'pdf.worker.min.mjs', 'pdf-lib.min.js', 'fontkit.umd.min.js', 'NotoSansArabic-Regular.ttf', 'NotoNaskhArabic-Regular.ttf', 'FoxitDingbats.pfb', 'FoxitSymbol.pfb', 'jbig2.wasm', 'openjpeg.wasm', 'qcms_bg.wasm'].map((f) => './lib/' + f);
// ملف وصل من قائمة «مشاركة» في أندرويد، ينتظر حتى يفتحه التطبيق
const SHARE_CACHE = 'pdfplus-share';
// موعد التقويم: التطبيق يحفظه هنا ثم يفتح رابطه
const CAL_CACHE = 'pdfplus-cal';
const oldLib = (u) => (LIB_NEW.includes(u) ? Promise.resolve() : caches.has(LIB_OLD).then((y) => (y ? caches.open(LIB_OLD).then((o) => o.match(u)) : undefined)));
const addLib = (c, u) => c.match(u).then((hit) => hit || oldLib(u).then((old) => (old ? c.put(u, old) : c.add(new Request(u, { cache: 'no-cache' })))));

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'no-cache' }))))
      // تعذّر تنزيل مكتبة لا يوقف التثبيت، وتُحفظ عند أول استخدام
      .then(() => caches.open(LIB_CACHE)).then((c) => Promise.all(LIBS.map((u) => addLib(c, u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('pdfplus-') && k !== CACHE_NAME && k !== LIB_CACHE && k !== SHARE_CACHE && k !== CAL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function takeShare(req) {
  try {
    const L = (await req.formData()).getAll('pdf').filter((f) => f && f.size);
    await caches.delete(SHARE_CACHE);
    const c = await caches.open(SHARE_CACHE);
    await Promise.all(L.map((f, i) => c.put('./shared/' + i, new Response(f, { headers: { 'content-type': 'application/pdf', 'x-name': encodeURIComponent(f.name || '') } }))));
  } catch (err) {}
  return Response.redirect('./?shared=1', 303);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method === 'POST' && req.url === new URL('./share', self.location.href).href) { e.respondWith(takeShare(req)); return; }
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.searchParams.has('u')) return; // فحص الإصدار الجديد يذهب للشبكة دائماً

  if (url.pathname.includes('/cal/')) { e.respondWith(caches.open(CAL_CACHE).then((c) => c.match(req.url)).then((hit) => hit || Response.redirect('./', 302))); return; }

  const lib = url.pathname.includes('/lib/');
  // الصفحة: الشبكة أولاً ثم الكاش (حتى تصل التحديثات بسرعة)
  if (req.mode === 'navigate' && !lib) {
    e.respondWith(
      fetch(req.url, { cache: 'no-cache' })
        .then((res) => {
          if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy))); }
          return res;
        })
        .catch(() => caches.open(CACHE_NAME).then((c) => c.match('./index.html')))
    );
    return;
  }

  // باقي الملفات: الكاش أولاً
  const name = lib ? LIB_CACHE : CACHE_NAME;
  e.respondWith(
    caches.open(name).then((c) => c.match(req, { ignoreSearch: lib }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); e.waitUntil(c.put(req, copy)); }
      return res;
    })))
  );
});
