/* الموجّه + القائمة الجانبية + تركيب اللوحات */
window.MEC = window.MEC || {};
(function () {
  MEC.modules = {};
  MEC.register = function (key, def) { MEC.modules[key] = def; };

  // بنية القائمة. gate: دالة تُرجع true إذا كان للموظف صلاحية الرؤية
  const can = () => MEC.auth.can;
  // الأدوار المحصورة (الأدمن) ما بتشوف صفحات الموظفين العامة ولا لوحة القيادة
  const notRestricted = () => !can().isRestricted;
  MEC.NAV = [
    { group: 'الرئيسية', items: [
      { key: 'dashboard', label: 'لوحة القيادة', icon: 'dashboard', gate: notRestricted },
    ]},
    { group: 'المحتوى الأكاديمي', items: [
      { key: 'academic', label: 'الجامعات والمحتوى', icon: 'building', gate: () => can().has('academic') },
      { key: 'bac', label: 'المنهاج المدرسي', icon: 'cap', gate: () => can().has('academic') },
    ]},
    { group: 'العمليات', items: [
      { key: 'cohorts', label: 'البرامج الفصلية', icon: 'calendar', gate: () => can().has('cohorts') },
      { key: 'groups', label: 'المجموعات', icon: 'users', gate: () => can().has('groups') },
      { key: 'students', label: 'العملاء والطلاب', icon: 'user', gate: () => can().has('students') },
      // كم واحد سجّل اليوم + فلترة وبحث بكل الحسابات (update28)
      { key: 'signups', label: 'التسجيلات والحسابات', icon: 'user', gate: () => can().canSupportOps },
      { key: 'accounts', label: 'حسابات التطبيق', icon: 'key', gate: () => can().canSupportOps },
      { key: 'publishing', label: 'خطة النشر', icon: 'megaphone', gate: () => can().has('publishing') },
      { key: 'publishers', label: 'طلبات الناشرين', icon: 'star', gate: () => can().canModerate },
      { key: 'pubfiles', label: 'ملفات الناشرين', icon: 'upload', gate: () => can().canModerate },
      { key: 'content_review', label: 'مراجعة المحتوى', icon: 'eye', gate: () => can().canModerate },
      { key: 'change_requests', label: 'طلبات التعديل', icon: 'edit', gate: () => can().canModerate },
      { key: 'purchases', label: 'طلبات الشراء (شام كاش)', icon: 'dollar', gate: () => can().canSupportOps },
      // مكتبة البكلوريا (الموقع): طلبات الدفع والاشتراكات للدعم والأدمن، والأسعار والإعدادات للأدمن بس (update29)
      { key: 'bac_store', label: 'اشتراكات مكتبة البكلوريا', icon: 'tag', gate: () => can().canSupportOps },
      // الإرجاع: الدعم والأدمن بيشوفوا وبيرفضوا (الموافقة للمالك والمدير العام — السيرفر بيقرّر)
      { key: 'refunds', label: 'طلبات الإرجاع', icon: 'refresh', gate: () => can().canSupportOps },
      // السحب = تحويل مصاري للناشر ← المالك والمدير العام بس
      { key: 'payouts', label: 'طلبات السحب', icon: 'wallet', gate: () => can().isAdmin },
      { key: 'problems', label: 'المشاكل والتذاكر', icon: 'alert', gate: notRestricted },
    ]},
    { group: 'المالية', items: [
      // المدخول = مبيع الأكواد (كل الأوقات) + مبيع الدورات الجديدة مع نسبتنا منها (update27)
      { key: 'income', label: 'المدخول', icon: 'pieChart', gate: () => can().canFinance },
      { key: 'treasury', label: 'الصندوق', icon: 'wallet', gate: () => can().canFinance },
      { key: 'revenue', label: 'الإيرادات', icon: 'trending', gate: () => can().canFinance },
      { key: 'payments', label: 'المبيعات (يدوي + تلقائي)', icon: 'dollar', gate: () => can().canFinance || can().has('payments_manual') },
      { key: 'subscriptions', label: 'الاشتراكات', icon: 'tag', gate: () => can().canFinance },
      { key: 'salaries', label: 'الرواتب', icon: 'wallet', gate: notRestricted },
    ]},
    { group: 'الفريق', items: [
      { key: 'employees', label: 'الموظفون', icon: 'users', gate: () => can().isAdmin },
      { key: 'reports', label: 'التقارير اليومية', icon: 'report', gate: notRestricted },
      { key: 'attendance', label: 'الدوام والساعات', icon: 'clock', gate: notRestricted },
      { key: 'activity', label: 'سجل النشاط', icon: 'activity', gate: () => can().isManager },
    ]},
    { group: 'الأدوات', items: [
      { key: 'storage', label: 'الملفات والتخزين', icon: 'folder', gate: () => can().has('storage') },
      { key: 'settings', label: 'الإعدادات', icon: 'settings', gate: () => can().isAdmin },
    ]},
  ];

  function visibleItems() {
    const out = [];
    MEC.NAV.forEach((g) => {
      const items = g.items.filter((it) => !it.gate || it.gate());
      if (items.length) out.push({ group: g.group, items });
    });
    return out;
  }

  MEC.renderSidebar = function () {
    const nav = document.querySelector('.nav');
    if (!nav) return;
    const cur = currentKey();
    nav.innerHTML = visibleItems().map((g) => `
      <div class="nav-group-title">${MEC.esc(g.group)}</div>
      ${g.items.map((it) => `
        <a class="nav-item ${it.key === cur ? 'active' : ''}" href="#/${it.key}" data-key="${it.key}">
          <span class="ico">${MEC.icon(it.icon)}</span>
          <span>${MEC.esc(it.label)}</span>
          <span class="badge-count hidden" data-badge="${it.key}"></span>
        </a>`).join('')}
    `).join('');
    // إغلاق القائمة على الجوال عند الاختيار
    nav.querySelectorAll('.nav-item').forEach((a) => a.addEventListener('click', () => {
      document.querySelector('.sidebar').classList.remove('open');
      document.querySelector('.sidebar-backdrop').classList.remove('show');
    }));
  };

  // وضع رقم على عنصر قائمة (مثل عدد المشاكل المفتوحة)
  MEC.setBadge = function (key, n) {
    const b = document.querySelector(`[data-badge="${key}"]`);
    if (!b) return;
    if (n && n > 0) { b.textContent = n > 99 ? '99+' : n; b.classList.remove('hidden'); }
    else b.classList.add('hidden');
  };

  // أول صفحة بعد الدخول: لوحة القيادة، وللأدمن المحصور «طلبات الناشرين» (أو أول صفحة مسموحة)
  MEC.homeKey = function () {
    const keys = visibleItems().flatMap((g) => g.items.map((i) => i.key));
    const pref = can().isRestricted ? 'publishers' : 'dashboard';
    return keys.includes(pref) ? pref : (keys[0] || 'dashboard');
  };

  function currentKey() {
    const h = (location.hash || '').replace(/^#\//, '');
    return h || MEC.homeKey();
  }

  async function mount() {
    const key = currentKey();
    const def = MEC.modules[key];
    const host = document.getElementById('content');
    const titleEl = document.querySelector('.topbar h1');
    const crumbEl = document.querySelector('.topbar .crumb');
    // تمييز العنصر الفعّال
    document.querySelectorAll('.nav-item').forEach((a) => a.classList.toggle('active', a.dataset.key === key));
    if (!def) { host.innerHTML = ''; host.appendChild(MEC.ui.emptyState({ title: 'الصفحة غير موجودة' })); return; }
    // منع الوصول لما لا صلاحية له
    const navItem = MEC.NAV.flatMap((g) => g.items).find((i) => i.key === key);
    // صفحة مسجّلة بلا عنصر بالقائمة (مثل #/payroll): الأدوار المحصورة ممنوعة منها
    if ((navItem && navItem.gate && !navItem.gate()) || (!navItem && can().isRestricted)) {
      // لوحة القيادة هي العنوان الافتراضي القديم ← منحوّل لأول صفحة مسموحة بدل رسالة المنع
      if (key === 'dashboard' && MEC.homeKey() !== 'dashboard') { location.replace('#/' + MEC.homeKey()); return; }
      host.innerHTML = '';
      host.appendChild(MEC.ui.emptyState({ icon: 'key', title: 'لا تملك صلاحية لهذه الصفحة' }));
      return;
    }
    if (titleEl) titleEl.textContent = def.title || (navItem && navItem.label) || '';
    if (crumbEl) crumbEl.textContent = def.crumb || '';
    if (host) { host.classList.remove('route-enter'); void host.offsetWidth; host.classList.add('route-enter'); }
    MEC.ui.loading(host);
    try { await def.render(host); }
    catch (e) { console.error(e); host.innerHTML = ''; host.appendChild(MEC.ui.emptyState({ icon: 'alert', title: 'خطأ في تحميل الصفحة', sub: MEC.humanError(e) })); }
  }

  MEC.startRouter = function () {
    window.addEventListener('hashchange', () => { MEC.renderSidebar(); mount(); });
    if (!location.hash) location.hash = '#/' + MEC.homeKey();
    MEC.renderSidebar();
    mount();
  };
  MEC.go = function (key) { location.hash = '#/' + key; };
})();
