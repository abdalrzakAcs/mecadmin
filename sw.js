/* My Exams · لوحة الإدارة — Service Worker
   - Cache-first لقشرة التطبيق (HTML/CSS/JS/المكتبات المحلية/اللوغو) → تعمل بلا إنترنت.
   - Supabase: الشبكة فقط دائماً (البيانات الحيّة تحتاج اتصالاً).
   - عند أي تحديث للملفات: ارفع رقم النسخة CACHE لإجبار إعادة التخزين. */
const CACHE = 'mec-admin-v21';
const SUPABASE_HOST = 'nfqlfgiujcsccktqcpuh.supabase.co';

const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './assets/logo.png',
  './assets/logo-full.png',
  './assets/vendor/supabase.js',
  './assets/vendor/chart.js',
  './js/config.js',
  './js/icons.js',
  './js/supabase.js',
  './js/ui.js',
  './js/helpers.js',
  './js/period.js',
  './js/crud.js',
  './js/import.js',
  './js/tree.js',
  './js/questions.js',
  './js/notifications.js',
  './js/auth.js',
  './js/router.js',
  './js/purchase_alerts.js',
  './js/money_alerts.js',
  './js/app.js',
  './js/modules/dashboard.js',
  './js/modules/academic.js',
  './js/modules/bac.js',
  './js/modules/bac_store_mock.js',
  './js/modules/bac_store.js',
  './js/modules/cohorts.js',
  './js/modules/groups.js',
  './js/modules/students.js',
  './js/modules/treasury.js',
  './js/modules/income.js',
  './js/modules/revenue.js',
  './js/modules/payments.js',
  './js/modules/subscriptions.js',
  './js/modules/payroll.js',
  './js/modules/salaries.js',
  './js/modules/employees.js',
  './js/modules/problems.js',
  './js/modules/reports.js',
  './js/modules/publishing.js',
  './js/modules/publishers.js',
  './js/modules/content_review.js',
  './js/modules/change_requests.js',
  './js/modules/signups.js',
  './js/modules/accounts.js',
  './js/modules/pubfiles.js',
  './js/modules/purchases.js',
  './js/modules/refunds.js',
  './js/modules/payouts.js',
  './js/modules/attendance.js',
  './js/modules/activity.js',
  './js/modules/storage.js',
  './js/modules/settings.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // تخزين متسامح: لا يفشل التثبيت لو سقط ملف واحد
    await Promise.allSettled(SHELL.map((u) => cache.add(new Request(u, { cache: 'reload' }))));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // نسخ اللوحة القديمة بس: اللوحة على mysyrianexams.com/admin بتشارك الدومين مع موقع الطلاب
    await Promise.all(keys.filter((k) => k.startsWith('mec-admin-') && k !== CACHE).map((k) => caches.delete(k)));
    // لا نستخدم clients.claim() عمداً — يبدأ التحكّم عند التحميل التالي (يتفادى حلقة إعادة تحميل)
  })());
});

self.addEventListener('message', (event) => { if (event.data === 'SKIP_WAITING') self.skipWaiting(); });

// ضغطة على إشعار جهاز («طلب شراء جديد» أو «طلب إرجاع/سحب جديد»): منرجّع تبويب اللوحة لقدّام
// ومنفتح الطلب (وإذا مسكّر منفتحه). الصفحة من قائمة بيضا بس — أي شي تاني بيروح لطلبات الشراء
const OPEN_ROUTES = ['refunds', 'payouts', 'bac_store'];
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const id = data.id || null;
  const route = OPEN_ROUTES.includes(data.route) ? data.route : 'purchases';
  const msg = route === 'purchases' ? { type: 'MEC_OPEN_PURCHASE', id } : { type: 'MEC_OPEN_ROUTE', route, id };
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if (!c.url.startsWith(self.registration.scope)) continue; // تبويب موقع الطلاب على نفس الدومين مو لوحة
      try {
        if ('focus' in c) await c.focus();
        c.postMessage(msg);
        return;
      } catch (e) { /* جرّب التبويب التالي */ }
    }
    if (self.clients.openWindow) await self.clients.openWindow('./#/' + route);
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return; // الكتابة دائماً للشبكة (Supabase)
  let url;
  try { url = new URL(req.url); } catch (e) { return; }

  // Supabase: الشبكة فقط (بيانات/مصادقة/تخزين/realtime)
  if (url.hostname === SUPABASE_HOST || url.hostname.endsWith('.supabase.co')) return;

  // خطوط Google: stale-while-revalidate كي تعمل Cairo بلا إنترنت بعد أول تحميل
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(req));
    return;
  }

  // أصول من نفس الأصل: cache-first
  if (url.origin === self.location.origin) { event.respondWith(cacheFirst(req)); return; }

  event.respondWith(fetch(req).catch(() => caches.match(req)));
});

async function cacheFirst(req) {
  const cached = await caches.match(req);
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res && res.ok && res.type === 'basic') { (await caches.open(CACHE)).put(req, res.clone()); }
    return res;
  } catch (e) {
    if (req.mode === 'navigate') { const shell = await caches.match('./index.html'); if (shell) return shell; }
    throw e;
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(req);
  const network = fetch(req).then((res) => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; }).catch(() => null);
  return cached || network || fetch(req);
}
