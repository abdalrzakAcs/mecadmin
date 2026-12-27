/* وهمي «اشتراكات مكتبة البكلوريا» — للفحص المحلي بس، قبل تطبيق update29.
   بيشتغل فقط إذا: hostname = localhost أو 127.0.0.1  و  ?mock=1 بالرابط. غير هيك: ما بيعمل ولا شي.
   بوضع الوهمي:
   - كل بيانات الشاشة بالذاكرة (localStorage 'mec-bac-mock-v1' لتنشارك بين تبويبين وتنفحص «القبول مرتين»).
     ?reset=1 بيرجّع البذرة.
   - دخول وهمي (بلا Supabase): الدور من ?role= (owner افتراضياً؛ support/ops_admin/manager للفحص).
   - أي نداء حي من اللوحة كلها بينحجب (rpc/from/storage/channel + fetch/WebSocket لعنوان القاعدة) وبينعدّ بالشريط.
   أشكال JSON = البند 3.6 من DESIGN.md بالحرف. ولا اسم أو رقم حقيقي هون. */
(function () {
  const host = location.hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1';
  const q = new URLSearchParams(location.search);
  if (!isLocal || q.get('mock') !== '1') return;

  window.MEC = window.MEC || {};
  MEC.mockMode = true;
  MEC.mockBlocked = [];

  // ───────── حجب أي نداء حي ─────────
  const BLOCKED = { data: null, error: { code: 'MOCK_BLOCKED', message: 'وضع وهمي: النداءات الحيّة محجوبة' } };
  const noteBlocked = (what) => { MEC.mockBlocked.push(what); try { MEC.mockBanner && MEC.mockBanner(); } catch (e) {} };
  const dead = new Proxy(function () {}, {
    get(_t, prop) {
      if (prop === 'then') return (res, rej) => Promise.resolve(BLOCKED).then(res, rej);
      return dead;
    },
    apply() { return dead; },
  });
  const blockFn = (name) => function () { noteBlocked(name); return dead; };
  if (MEC.db) {
    ['rpc', 'from', 'channel', 'removeChannel', 'removeAllChannels', 'schema'].forEach((k) =>
      Object.defineProperty(MEC.db, k, { value: blockFn(k), configurable: true, writable: true }));
    Object.defineProperty(MEC.db, 'storage', { value: { from: blockFn('storage') }, configurable: true });
    Object.defineProperty(MEC.db, 'auth', {
      value: {
        getSession: async () => ({ data: { session: null }, error: null }),
        signOut: async () => ({ error: null }),
        signInWithPassword: async () => { noteBlocked('auth.signIn'); return BLOCKED; },
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      },
      configurable: true,
    });
  }
  const dbHost = (() => { try { return new URL(MEC.config.SUPABASE_URL).host; } catch (e) { return '__none__'; } })();
  const isDb = (u) => { try { return new URL(String(u), location.href).host === dbHost; } catch (e) { return false; } };
  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (isDb(url)) { noteBlocked('fetch'); return Promise.reject(new TypeError('mock: live blocked')); }
    return origFetch.apply(this, arguments);
  };
  const OrigWS = window.WebSocket;
  if (OrigWS) window.WebSocket = function (url, p) {
    if (isDb(url)) { noteBlocked('websocket'); throw new Error('mock: live blocked'); }
    return new OrigWS(url, p);
  };
  MEC.log = async function () { /* وهمي: ما في سجل نشاط حي */ };

  // ───────── دخول وهمي ─────────
  // ?clean=1 (بالوهمي بس): لقطات نضاف للعرض — بلا شريط، بلا كلمة «وهمي»، وبلا نافذة طلب التنبيهات
  const CLEAN = q.get('clean') === '1';
  if (CLEAN) { try { localStorage.setItem('mec-notif-asked', '1'); } catch (e) {} }
  const ROLE = ['owner', 'admin', 'manager', 'support', 'ops_admin'].includes(q.get('role')) ? q.get('role') : 'owner';
  const ME = { id: '00000000-0000-4000-8000-00000000a001', email: 'staff.mock@example.test' };
  const st = { role: ROLE };
  const can = {
    get isOwner() { return ['owner', 'admin'].includes(st.role); },
    get isAdmin() { return ['owner', 'admin'].includes(st.role); },
    get isManager() { return ['owner', 'admin', 'manager'].includes(st.role); },
    get isSupport() { return st.role === 'support'; },
    get isOps() { return ['owner', 'admin', 'manager', 'support'].includes(st.role); },
    get canFinance() { return ['owner', 'admin', 'accountant'].includes(st.role); },
    get canPublishApprove() { return ['owner', 'admin', 'manager'].includes(st.role); },
    get isOpsAdmin() { return st.role === 'ops_admin'; },
    get isRestricted() { return ((MEC.config && MEC.config.RESTRICTED_ROLES) || []).includes(st.role); },
    get canModerate() { return ['owner', 'admin', 'ops_admin'].includes(st.role); },
    get canSupportOps() { return ['owner', 'admin', 'support', 'ops_admin'].includes(st.role); },
    has() { return ['owner', 'admin'].includes(st.role); },
    role(list) { return list.includes(st.role); },
  };
  MEC.auth = {
    get user() { return ME; },
    get staff() { return { id: ME.id, full_name: CLEAN ? 'إدارة المنصة' : 'موظف تجريبي', role: st.role, active: true }; },
    get role() { return st.role; },
    get roleLabel() { return ((MEC.config && MEC.config.ROLES && MEC.config.ROLES[st.role]) || st.role) + (CLEAN ? '' : ' · وهمي'); },
    init: async () => true,
    login: async () => ({}),
    logout: async () => {},
    can,
  };
  if (!location.hash) history.replaceState(null, '', location.pathname + location.search + '#/bac_store');

  // شريط ثابت: «وضع وهمي» + عدد النداءات الحيّة المحجوبة
  MEC.mockBanner = function () {
    if (!document.body || CLEAN) return;
    let b = document.getElementById('mec-mock-banner');
    if (!b) {
      b = document.createElement('div');
      b.id = 'mec-mock-banner';
      b.style.cssText = 'position:fixed;bottom:10px;inset-inline-start:10px;z-index:99999;background:#1f2937;color:#fff;' +
        'font:800 12px Cairo,sans-serif;padding:6px 12px;border-radius:10px;opacity:.92;pointer-events:none';
      document.body.appendChild(b);
    }
    b.textContent = 'وضع وهمي محلي · ولا شي حي · الدور: ' + st.role + ' · نداءات حيّة محجوبة: ' + MEC.mockBlocked.length;
  };
  document.addEventListener('DOMContentLoaded', () => MEC.mockBanner());

  // ───────── البيانات ─────────
  const KEY = 'mec-bac-mock-v1';
  const DAY = 86400000;
  const iso = (ms) => new Date(ms).toISOString();
  const now = () => Date.now();
  let seq = 0;
  const uuid = () => {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    seq++; return '00000000-0000-4000-8000-' + String(Date.now() + seq).slice(-12).padStart(12, '0');
  };
  const U = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

  function seed() {
    const t = now();
    const books = [
      ['math', 'الرياضيات'], ['physics', 'الفيزياء'], ['chemistry', 'الكيمياء'], ['science', 'العلوم'],
      ['arabic', 'اللغة العربية'], ['english', 'اللغة الإنكليزية'], ['french', 'اللغة الفرنسية'], ['religion', 'التربية الدينية'],
    ].map(([k, n], i) => ({ id: U(100 + i), key: k, name: n }));
    const bundleId = U(200);
    const products = [{
      id: bundleId, kind: 'bundle', book_id: null, title: 'باقة البكالوريا الكاملة',
      features: ['القوانين كاملة مع الحاسبة التفاعلية', 'كل أوراق الدورات مع الحلول والسلالم', 'أسئلة ومسائل كل الدروس'],
      is_active: true, in_bundle: true, order_index: 0, created_at: iso(t - 9 * DAY), updated_at: iso(t - 9 * DAY),
    }].concat(books.map((b, i) => ({
      id: U(210 + i), kind: 'book', book_id: b.id, title: 'مادة ' + b.name, features: [],
      is_active: b.key === 'physics', in_bundle: true, order_index: i + 1,
      created_at: iso(t - 9 * DAY), updated_at: iso(t - 9 * DAY),
    })));
    const physId = U(211);
    const plan = (n, product_id, label, days, price, idx, active) => ({
      id: U(300 + n), product_id, label, duration_days: days, price, currency: 'ل.س', is_active: active !== false,
      order_index: idx, created_at: iso(t - 8 * DAY), updated_at: iso(t - 8 * DAY),
    });
    const plans = [
      plan(1, bundleId, 'أسبوع', 7, 25000, 0), plan(2, bundleId, 'شهر', 30, 75000, 1), plan(3, bundleId, 'مدى الحياة', null, 300000, 2),
      plan(4, physId, 'أسبوع', 7, 10000, 0), plan(5, physId, 'شهر', 30, 30000, 1), plan(6, physId, 'فصل دراسي', 120, 80000, 2, false),
    ];
    const users = [1, 2, 3, 4, 5, 6].map((n) => ({
      id: U(900 + n), name: CLEAN ? ['أحمد السيد', 'سارة خليل', 'محمد العلي', 'ليان حداد', 'عمر النجار', 'ريم عيسى', 'يزن قاسم', 'نور الأحمد'][(n - 1) % 8] : 'طالب تجريبي ' + n, email: 'student' + n + '@example.test',
    }));
    const order = (n, u, p, pl, status, ago, extra) => {
      const prod = products.find((x) => x.id === p), pp = plans.find((x) => x.id === pl);
      return Object.assign({
        id: U(400 + n), user_id: users[u].id, product_id: p, plan_id: pl,
        snap_kind: prod.kind, snap_title: prod.title, snap_plan_label: pp.label, snap_duration_days: pp.duration_days,
        snap_price: pp.price, snap_currency: pp.currency,
        snap_book_ids: prod.kind === 'bundle' ? books.map((b) => b.id) : [prod.book_id],
        snap_features: prod.features, receipt_path: users[u].id + '/bac/' + U(500 + n) + '.jpg',
        receipt_sha256: 'sha-mock-' + n, sham_ref: '', status, reject_reason: '', decided_by: null, decided_at: null,
        entitlement_id: null, created_at: iso(t - ago),
      }, extra || {});
    };
    const orders = [
      order(1, 0, physId, U(305), 'pending', 25 * 60000, { sham_ref: '458120937' }),
      order(2, 1, bundleId, U(302), 'pending', 3 * 3600000, { receipt_sha256: 'sha-mock-shared' }),
      order(3, 2, bundleId, U(303), 'pending', 5 * 3600000, { receipt_sha256: 'sha-mock-shared' }),
      order(4, 3, physId, U(304), 'pending', 26 * 3600000),
      order(5, 4, bundleId, U(302), 'approved', 4 * DAY, { decided_by: ME.id, decided_at: iso(t - 4 * DAY + 3600000), entitlement_id: U(600 + 1) }),
      order(6, 5, physId, U(305), 'rejected', 6 * DAY, { decided_by: ME.id, decided_at: iso(t - 6 * DAY + 3600000), reject_reason: 'ما لقينا التحويل بحساب شام كاش' }),
      order(7, 5, physId, U(304), 'approved', 20 * DAY, { decided_by: ME.id, decided_at: iso(t - 20 * DAY), entitlement_id: U(600 + 2) }),
      order(8, 2, bundleId, U(303), 'approved', 40 * DAY, { decided_by: ME.id, decided_at: iso(t - 40 * DAY), entitlement_id: U(600 + 3) }),
    ];
    const ent = (n, o, starts, expires, extra) => {
      const od = orders.find((x) => x.id === o);
      return Object.assign({
        id: U(600 + n), user_id: od.user_id, order_id: od.id, product_id: od.product_id, scope: od.snap_kind,
        book_ids: od.snap_book_ids, starts_at: iso(starts), expires_at: expires == null ? null : iso(expires),
        revoked_at: null, revoked_by: null, revoke_reason: '', created_at: iso(starts),
      }, extra || {});
    };
    const entitlements = [
      ent(1, U(405), t - 4 * DAY, t + 26 * DAY),
      ent(2, U(407), t - 20 * DAY, t - 13 * DAY),
      ent(3, U(408), t - 40 * DAY, null),
    ];
    // منح ملغى (إرجاع) بلا طلب ظاهر بالقائمة
    const o9 = order(9, 3, bundleId, U(301), 'approved', 10 * DAY, { decided_by: ME.id, decided_at: iso(t - 10 * DAY), entitlement_id: U(604) });
    orders.push(o9);
    entitlements.push(ent(4, o9.id, t - 10 * DAY, t - 3 * DAY + 7 * DAY,
      { revoked_at: iso(t - 9 * DAY), revoked_by: ME.id, revoke_reason: 'إرجاع المبلغ بطلب الطالب' }));
    const settings = {
      id: 1, web_enabled: false, bundle_enabled: true, single_enabled: true, free_preview: true,
      sham_cash_number: 'TEST-0000-0000', sham_cash_name: 'حساب تجريبي',
      pay_instructions: 'حوّل المبلغ لحساب شام كاش، وارفع صورة إشعار التحويل (نص تجريبي).',
      bundle_cta: 'اشترك في باقة البكالوريا الكاملة لكل المواد',
      bundle_features: ['كل مواد البكالوريا المعروضة', 'القوانين والحاسبة التفاعلية', 'أوراق الدورات مع الحلول'],
      single_features: ['كل ميزات مادة {subject}: القوانين والدورات والأسئلة والحاسبة'],
      locked_note: 'هذه الميزة متاحة للمشتركين', updated_at: iso(t - 9 * DAY), updated_by: null,
    };
    return { books, products, plans, users, orders, entitlements, settings };
  }

  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.settings) return s; } catch (e) {}
    const s = seed(); save(s); return s;
  }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  // كل عملية بتقرا الحالة من جديد (حتى تبويب تاني يشوف شو صار بالأول)
  const S = () => load();
  if (q.get('reset') === '1') { save(seed()); }

  const clone = (x) => JSON.parse(JSON.stringify(x));
  const ok = (data) => Promise.resolve({ data: clone(data), error: null });
  const err = (code, message) => Promise.resolve({ data: null, error: { code, message } });
  const isAdmin = () => can.isAdmin;
  const isStaffOps = () => can.canSupportOps;
  const denied = () => err('42501', 'permission denied for table (وهمي)');

  function entState(e) {
    const t = now();
    if (e.revoked_at) return 'revoked';
    if (Date.parse(e.starts_at) > t) return 'scheduled';
    if (e.expires_at && Date.parse(e.expires_at) <= t) return 'expired';
    return 'active';
  }
  const userOf = (s, id) => s.users.find((u) => u.id === id) || { name: '—', email: '' };
  function activeAccess(s, uid) {
    return s.entitlements.filter((e) => e.user_id === uid && entState(e) === 'active').map((e) => {
      const o = s.orders.find((x) => x.id === e.order_id) || {};
      return { entitlement_id: e.id, scope: e.scope, title: o.snap_title || '', plan_label: o.snap_plan_label || '',
        expires_at: e.expires_at, lifetime: e.expires_at == null };
    });
  }
  const match = (needle, ...hay) => !needle || hay.some((h) => String(h || '').toLowerCase().includes(needle));

  const RPC = {
    admin_bac_pending_count() {
      if (!isStaffOps()) return ok(0);
      return ok(S().orders.filter((o) => o.status === 'pending').length);
    },
    admin_bac_orders(a) {
      if (!isStaffOps()) return err('42501', 'غير مصرح');
      const s = S(), status = (a && a.p_status) || 'pending', needle = String((a && a.p_search) || '').trim().toLowerCase();
      const rows = s.orders
        .filter((o) => status === 'all' || o.status === status)
        .map((o) => {
          const u = userOf(s, o.user_id);
          return Object.assign({}, o, {
            buyer_name: u.name, buyer_email: u.email,
            dup_receipt: !!o.receipt_sha256 && s.orders.some((x) => x.id !== o.id && x.receipt_sha256 === o.receipt_sha256),
            active_access: activeAccess(s, o.user_id),
          });
        })
        .filter((o) => match(needle, o.buyer_name, o.buyer_email, o.snap_title, o.sham_ref, o.snap_plan_label))
        .sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at))
        .slice(0, (a && a.p_limit) || 200);
      return ok(rows);
    },
    admin_bac_decide(a) {
      if (!isStaffOps()) return err('42501', 'غير مصرح');
      const s = S(), o = s.orders.find((x) => x.id === a.p_order_id);
      if (!o) return ok({ success: false, code: 'not_found', message: 'الطلب غير موجود' });
      const approve = a.p_approve === true, reason = String(a.p_reason || '').trim();
      if (o.status === 'approved' && approve) return ok({ success: true, already: true, entitlement_id: o.entitlement_id });
      if (o.status !== 'pending') return ok({ success: false, code: 'already_decided', message: 'الطلب مبتوت فيه من قبل' });
      if (!approve && !reason) return ok({ success: false, code: 'reason_required', message: 'سبب الرفض إلزامي' });
      const t = now();
      if (!approve) {
        Object.assign(o, { status: 'rejected', reject_reason: reason, decided_by: ME.id, decided_at: iso(t) });
        save(s);
        return ok({ success: true, status: 'rejected', message: 'انرفض الطلب وانبعت إشعار للطالب بالسبب' });
      }
      let start = t;
      s.entitlements.forEach((e) => {
        if (e.user_id === o.user_id && e.product_id === o.product_id && entState(e) === 'active' && e.expires_at) {
          start = Math.max(start, Date.parse(e.expires_at));
        }
      });
      const e = {
        id: uuid(), user_id: o.user_id, order_id: o.id, product_id: o.product_id, scope: o.snap_kind,
        book_ids: o.snap_book_ids.slice(), starts_at: iso(start),
        expires_at: o.snap_duration_days == null ? null : iso(start + o.snap_duration_days * DAY),
        revoked_at: null, revoked_by: null, revoke_reason: '', created_at: iso(t),
      };
      s.entitlements.push(e);
      Object.assign(o, { status: 'approved', entitlement_id: e.id, decided_by: ME.id, decided_at: iso(t) });
      save(s);
      return ok({ success: true, status: 'approved', entitlement_id: e.id, starts_at: e.starts_at, expires_at: e.expires_at,
        message: 'انقبل الدفع وتفعّل الاشتراك' });
    },
    admin_bac_entitlements(a) {
      if (!isStaffOps()) return err('42501', 'غير مصرح');
      const s = S(), needle = String((a && a.p_search) || '').trim().toLowerCase(), activeOnly = a && a.p_active_only !== false;
      const rows = s.entitlements.map((e) => {
        const u = userOf(s, e.user_id), o = s.orders.find((x) => x.id === e.order_id) || {};
        return Object.assign({}, e, { buyer_name: u.name, buyer_email: u.email, title: o.snap_title || '',
          plan_label: o.snap_plan_label || '', price: o.snap_price, currency: o.snap_currency, state: entState(e) });
      })
        .filter((r) => !activeOnly || r.state === 'active' || r.state === 'scheduled')
        .filter((r) => match(needle, r.buyer_name, r.buyer_email, r.title, r.plan_label))
        .sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at))
        .slice(0, (a && a.p_limit) || 300);
      return ok(rows);
    },
    admin_bac_revoke(a) {
      if (!isAdmin()) return ok({ success: false, code: 'forbidden', message: 'الإلغاء للأدمن بس' });
      const reason = String(a.p_reason || '').trim();
      if (!reason) return ok({ success: false, code: 'reason_required', message: 'سبب الإلغاء إلزامي' });
      const s = S(), e = s.entitlements.find((x) => x.id === a.p_entitlement_id);
      if (!e) return ok({ success: false, code: 'not_found', message: 'الاشتراك غير موجود' });
      if (e.revoked_at) return ok({ success: false, code: 'already_revoked', message: 'ملغى من قبل' });
      Object.assign(e, { revoked_at: iso(now()), revoked_by: ME.id, revoke_reason: reason });
      save(s);
      return ok({ success: true, message: 'انلغى الاشتراك' });
    },
  };

  const planCheck = (p) => {
    if (p.price != null && !(Number(p.price) > 0)) return 'new row violates check constraint "bac_plans_price_check"';
    if (p.duration_days != null && !(p.duration_days >= 1 && p.duration_days <= 3650))
      return 'new row violates check constraint "bac_plans_duration_days_check"';
    return '';
  };

  // ?scenario=missing: بيحاكي القاعدة قبل update29 (الدوال والجداول مو موجودة) لفحص رسالة «بدها update29»
  if (q.get('scenario') === 'missing') {
    const miss = () => err('PGRST202', 'Could not find the function (وهمي: قبل update29)');
    const missT = () => err('PGRST205', 'Could not find the table (وهمي: قبل update29)');
    MEC.bacMock = { rpc: miss, settings: missT, saveSettings: missT, products: missT, saveProduct: missT,
      plans: missT, addPlan: missT, savePlan: missT, signedUrl: missT };
    return;
  }

  MEC.bacMock = {
    rpc(fn, args) {
      const f = RPC[fn];
      if (!f) return err('PGRST202', 'Could not find the function public.' + fn + ' (وهمي)');
      return f(args || {});
    },
    settings() { return isStaffOps() ? ok(S().settings) : denied(); },
    saveSettings(patch) {
      if (!isAdmin()) return ok(null);   // متل RLS: تعديل بلا صلاحية = صفر صفوف
      const s = S(); Object.assign(s.settings, clone(patch), { updated_at: iso(now()), updated_by: ME.id }); save(s);
      return ok(s.settings);
    },
    products() {
      if (!isStaffOps()) return denied();
      return ok(S().products.slice().sort((a, b) => a.order_index - b.order_index));
    },
    saveProduct(id, patch) {
      if (!isAdmin()) return ok(null);
      const s = S(), p = s.products.find((x) => x.id === id);
      if (!p) return ok(null);
      Object.assign(p, clone(patch), { updated_at: iso(now()) }); save(s);
      return ok(p);
    },
    plans() {
      if (!isStaffOps()) return denied();
      return ok(S().plans.slice().sort((a, b) => (a.order_index - b.order_index) || a.created_at.localeCompare(b.created_at)));
    },
    addPlan(row) {
      if (!isAdmin()) return denied();
      const bad = planCheck(row); if (bad) return err('23514', bad);
      const s = S(), t = iso(now());
      const p = Object.assign({ id: uuid(), currency: 'ل.س', is_active: true, order_index: 0, created_at: t, updated_at: t }, clone(row));
      s.plans.push(p); save(s);
      return ok(p);
    },
    savePlan(id, patch) {
      if (!isAdmin()) return ok(null);
      const bad = planCheck(patch); if (bad) return err('23514', bad);
      const s = S(), p = s.plans.find((x) => x.id === id);
      if (!p) return ok(null);
      Object.assign(p, clone(patch), { updated_at: iso(now()) }); save(s);
      return ok(p);
    },
    // صورة إيصال وهمية محلية (data:) — ولا طلب شبكة
    signedUrl(path) {
      const s = S(), o = s.orders.find((x) => x.receipt_path === path);
      const amount = o ? Number(o.snap_price).toLocaleString('en-US') + ' ' + o.snap_currency : '';
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="560" viewBox="0 0 420 560">' +
        '<rect width="420" height="560" rx="18" fill="#f8fafc" stroke="#cbd5e1"/>' +
        '<rect x="0" y="0" width="420" height="90" rx="18" fill="#0f766e"/>' +
        '<text x="210" y="56" font-family="Cairo,Tahoma" font-size="26" fill="#fff" text-anchor="middle">إيصال تحويل تجريبي</text>' +
        '<text x="210" y="190" font-family="Cairo,Tahoma" font-size="22" fill="#334155" text-anchor="middle">شام كاش (وهمي)</text>' +
        '<text x="210" y="260" font-family="Tahoma" font-size="30" fill="#0f172a" text-anchor="middle" font-weight="bold">' + amount + '</text>' +
        '<text x="210" y="330" font-family="Tahoma" font-size="15" fill="#64748b" text-anchor="middle">' + (o && o.sham_ref ? o.sham_ref : 'MOCK') + '</text>' +
        '<text x="210" y="500" font-family="Cairo,Tahoma" font-size="16" fill="#94a3b8" text-anchor="middle">صورة للفحص فقط</text></svg>';
      return Promise.resolve({ data: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), error: null });
    },
  };
})();
