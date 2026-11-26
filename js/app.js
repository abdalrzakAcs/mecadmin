/* الإقلاع: الثيم + شاشة الدخول + الهيكل العام */
(function () {
  const icon = MEC.icon, esc = MEC.esc;

  // ───── الثيم ─────
  MEC.toggleTheme = function () {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    setTheme(dark ? 'light' : 'dark');
  };
  function setTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('mec-theme', t); } catch (e) {}
    const btn = document.getElementById('theme-btn');
    if (btn) btn.innerHTML = icon(t === 'dark' ? 'sun' : 'moon');
  }
  function initTheme() { let t = 'light'; try { t = localStorage.getItem('mec-theme') || 'light'; } catch (e) {} setTheme(t); }

  // ───── شاشة الدخول ─────
  function showLogin(prefillMsg) {
    document.getElementById('app').classList.remove('show');
    const scr = document.getElementById('login-screen');
    scr.classList.remove('hidden');
    scr.innerHTML = `
      <div class="login-orb a"></div><div class="login-orb b"></div><div class="login-orb c"></div>
      <div class="login-card">
        <div class="login-logo"><img src="assets/logo.png" alt="logo"></div>
        <div class="login-title">My Exams<span class="shine"></span></div>
        <div class="login-sub">لوحة الإدارة · للموظفين فقط</div>
        ${prefillMsg ? `<div class="badge amber" style="margin-bottom:14px">${esc(prefillMsg)}</div>` : ''}
        <form id="login-form" style="text-align:right">
          <div class="field"><label>البريد الإلكتروني</label>
            <input class="input" type="email" name="email" placeholder="you@email.com" required autocomplete="username"></div>
          <div class="field"><label>كلمة السر</label>
            <input class="input" type="password" name="password" placeholder="••••••••" required autocomplete="current-password"></div>
          <button class="btn btn-primary" type="submit" style="width:100%;height:48px;margin-top:6px" id="login-btn">${icon('logout')}دخول</button>
        </form>
        <div class="muted" style="font-size:11.5px;margin-top:18px">محمي بنظام صلاحيات Supabase · جلستك مشفّرة</div>
      </div>`;
    const form = scr.querySelector('#login-form');
    const btn = scr.querySelector('#login-btn');
    form.onsubmit = async (e) => {
      e.preventDefault();
      const email = form.email.value, pass = form.password.value;
      btn.disabled = true; btn.innerHTML = '<span class="spinner" style="width:18px;height:18px;border-width:2px;border-top-color:#fff;border-color:rgba(255,255,255,.4)"></span> جارٍ الدخول';
      try {
        await MEC.auth.login(email, pass);
        enterApp();
      } catch (err) {
        if (err.message === 'SCHEMA_MISSING') { showSchemaMissing(); return; }
        MEC.ui.toast(MEC.humanError(err), 'error');
        btn.disabled = false; btn.innerHTML = `${icon('logout')}دخول`;
      }
    };
  }

  function showSchemaMissing() {
    const scr = document.getElementById('login-screen');
    scr.classList.remove('hidden');
    document.getElementById('app').classList.remove('show');
    scr.innerHTML = `
      <div class="login-card" style="width:min(560px,94vw);text-align:right">
        <div class="login-logo" style="margin-inline:auto"><img src="assets/logo.png"></div>
        <div class="login-title" style="display:block;text-align:center">إعداد أخير مطلوب</div>
        <div class="login-sub" style="text-align:center">جداول لوحة الإدارة غير منشأة بعد</div>
        <div style="background:var(--brand-soft);border-radius:14px;padding:16px;font-weight:700;line-height:2;font-size:14px">
          ١) افتح Supabase ← <b>SQL Editor</b><br>
          ٢) الصق محتوى الملف <b>database/schema.sql</b> ثم Run<br>
          ٣) أنشئ حسابك من <b>Authentication ← Add user</b><br>
          ٤) شغّل <b>database/make_me_owner.sql</b> بعد وضع بريدك فيه<br>
          ٥) ارجع هنا وسجّل الدخول
        </div>
        <button class="btn btn-primary" style="width:100%;margin-top:18px" onclick="location.reload()">${icon('refresh')}حاولت — أعد المحاولة</button>
      </div>`;
  }

  // ───── الهيكل العام ─────
  function buildShell() {
    const s = MEC.auth.staff;
    const initial = ((s && s.full_name) || '?').trim().charAt(0);
    const app = document.getElementById('app');
    app.innerHTML = `
      <div class="sidebar">
        <div class="sidebar-head">
          <img src="assets/logo.png" alt="logo">
          <div><div class="b">My Exams</div><div class="s">لوحة الإدارة</div></div>
        </div>
        <div class="nav"></div>
        <div style="padding:12px;border-top:1px solid var(--border-2)">
          <button class="btn btn-ghost" id="logout-btn" style="width:100%">${icon('logout')}تسجيل الخروج</button>
        </div>
      </div>
      <div class="sidebar-backdrop"></div>
      <div class="main">
        <div class="topbar">
          <button class="icon-btn menu-toggle" id="menu-btn">${icon('menu')}</button>
          <div><h1>لوحة القيادة</h1><div class="crumb"></div></div>
          <div class="spacer"></div>
          <button class="icon-btn" id="notif-btn" title="الإشعارات" style="position:relative">${icon('bell')}<span id="notif-badge" class="badge-count hidden" style="position:absolute;top:-5px;inset-inline-end:-5px;min-width:18px;height:18px;font-size:10px"></span></button>
          <button class="icon-btn" id="theme-btn" title="الوضع الليلي">${icon('moon')}</button>
          <div class="avatar-chip">
            <span class="av">${esc(initial)}</span>
            <div><div class="nm">${esc((s && s.full_name) || 'موظف')}</div><div class="rl">${esc(MEC.auth.roleLabel)}</div></div>
          </div>
        </div>
        <div class="content" id="content"></div>
      </div>`;
    // أحداث
    app.querySelector('#logout-btn').onclick = async () => { await MEC.auth.logout(); location.reload(); };
    app.querySelector('#theme-btn').onclick = MEC.toggleTheme;
    app.querySelector('#notif-btn').onclick = () => { if (MEC.notif) MEC.notif.openPanel(); };
    const sidebar = app.querySelector('.sidebar'), backdrop = app.querySelector('.sidebar-backdrop');
    app.querySelector('#menu-btn').onclick = () => { sidebar.classList.toggle('open'); backdrop.classList.toggle('show'); };
    backdrop.onclick = () => { sidebar.classList.remove('open'); backdrop.classList.remove('show'); };
    setTheme(document.documentElement.getAttribute('data-theme') || 'light');

    // موجة ضغط لطيفة على الأزرار (تُحترَم تفضيلات تقليل الحركة)
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) document.addEventListener('pointerdown', (e) => {
      const btn = e.target.closest && e.target.closest('.btn'); if (!btn) return;
      const r = btn.getBoundingClientRect(); const d = Math.max(r.width, r.height);
      const span = document.createElement('span'); span.className = 'ripple';
      span.style.width = span.style.height = d + 'px';
      span.style.left = (e.clientX - r.left - d / 2) + 'px';
      span.style.top = (e.clientY - r.top - d / 2) + 'px';
      btn.appendChild(span); span.addEventListener('animationend', () => span.remove());
    }, { passive: true });

    // ظل ناعم للشريط العلوي عند التمرير
    const topbar = app.querySelector('.topbar');
    const onScroll = () => topbar && topbar.classList.toggle('scrolled', window.scrollY > 4);
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  }

  function enterApp() {
    document.getElementById('login-screen').classList.add('hidden');
    const app = document.getElementById('app');
    app.classList.add('show');
    buildShell();
    loadSettings();
    MEC.startRouter();
    if (MEC.notif) MEC.notif.refreshBadge();
    if (MEC.pubBadge) MEC.pubBadge();   // رقم طلبات الناشرين المعلّقة
    if (MEC.purchasesBadge) MEC.purchasesBadge();   // رقم طلبات الشراء المعلّقة
    if (MEC.reviewBadge) MEC.reviewBadge();   // رقم المحتوى المنتظر المراجعة
    if (MEC.changeRequestsBadge) MEC.changeRequestsBadge();   // رقم طلبات الحذف والتعديل المعلّقة
    if (MEC.purchaseWatch) MEC.purchaseWatch.start();   // تنبيه فوري بأي صفحة: «طلب شراء جديد» + صورة الإشعار
    if (MEC.moneyWatch) MEC.moneyWatch.start();   // وطلبات الإرجاع والسحب (+ رقمي «طلبات الإرجاع» و«طلبات السحب»)
  }

  async function loadSettings() {
    try {
      const { data } = await MEC.db.from('ops_settings').select('value').eq('key', 'general').maybeSingle();
      if (data && data.value && data.value.currency) MEC.config.CURRENCY = data.value.currency;
    } catch (e) {}
  }

  // ───── Service Worker (تعمل القشرة بلا إنترنت — البيانات الحيّة تبقى بحاجة لاتصال) ─────
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol === 'file:') return;   // SW لا يعمل عبر file:// — استخدم خادماً محلياً
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch((e) => { console.warn('SW', e); });
    });
    // ملاحظة: لا نُعيد التحميل تلقائياً عند تغيّر الـSW (يتفادى أي حلقة إعادة تحميل).
    // بس لما نسخة جديدة تنزل بالخلفية وتستلم، منعرض شريط «حدّث» — وإلا الموظف بيضل شايف القديمة
    // وما بيعرف إنو في تحديث (صار فعلاً: صفحة «المدخول» انتشرت وما بيّنت).
    const hadController = !!navigator.serviceWorker.controller;   // في نسخة قديمة مفتوحة؟ (أول تثبيت = لأ)
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) MEC.showUpdateBar(); });
  }

  // شريط «نزلت نسخة جديدة»: مرة وحدة، وبيحدّث بكبسة (ما بيحدّث لحالو حتى ما يضيع شغل مفتوح)
  MEC.showUpdateBar = function () {
    if (document.getElementById('mec-update-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'mec-update-bar';
    bar.style.cssText = 'position:fixed;inset-inline:12px;bottom:14px;z-index:9999;margin-inline:auto;max-width:520px;background:var(--card);border:1px solid var(--border-2);border-inline-start:4px solid var(--brand);border-radius:14px;box-shadow:var(--shadow-lg, 0 10px 30px rgba(0,0,0,.18));padding:12px 14px;display:flex;align-items:center;gap:10px;font-weight:800;font-size:14px';
    bar.innerHTML = `<span style="color:var(--brand)">${icon('refresh')}</span><span>نزلت نسخة جديدة من اللوحة</span><span class="spacer"></span><button class="btn btn-primary btn-sm" data-go>حدّث هلق</button><button class="icon-btn" data-x title="بعدين">${icon('x')}</button>`;
    bar.querySelector('[data-go]').onclick = () => location.reload();
    bar.querySelector('[data-x]').onclick = () => bar.remove();
    document.body.appendChild(bar);
  };

  // ───── الإقلاع ─────
  async function boot() {
    initTheme();
    registerSW();
    if (MEC.offline || !MEC.db) {
      const scr = document.getElementById('login-screen');
      scr.classList.remove('hidden');
      scr.innerHTML = `<div class="login-card" style="text-align:center"><div class="login-logo" style="margin-inline:auto"><img src="assets/logo.png"></div>
        <div class="login-title" style="display:block">تعذّر الاتصال</div>
        <div class="login-sub">لم يتم تحميل مكتبة Supabase</div>
        <div style="background:var(--brand-soft);border-radius:14px;padding:16px;font-weight:700;line-height:1.9;font-size:13.5px">تأكد من اتصالك بالإنترنت ثم أعد فتح الصفحة. اللوحة تحتاج إنترنت بسيط للاتصال بقاعدة البيانات.</div>
        <button class="btn btn-primary" style="width:100%;margin-top:18px" onclick="location.reload()">إعادة المحاولة</button></div>`;
      return;
    }
    try {
      const ok = await MEC.auth.init();
      if (ok) enterApp();
      else showLogin();
    } catch (e) {
      if (e.message === 'SCHEMA_MISSING') showSchemaMissing();
      else showLogin();
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
