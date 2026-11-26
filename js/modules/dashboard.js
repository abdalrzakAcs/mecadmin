/* لوحة القيادة: ملخّص مالي وتشغيلي + رسم بياني + آخر النشاطات */
(function () {
  const db = MEC.db, ui = MEC.ui, icon = MEC.icon, esc = MEC.esc, fmt = MEC.fmt;

  async function render(host) {
    host.innerHTML = '';
    const greet = document.createElement('div');
    greet.style.cssText = 'margin-bottom:18px';
    const name = (MEC.auth.staff && MEC.auth.staff.full_name) || 'صديقي';
    greet.innerHTML = `<div style="font-size:22px;font-weight:900">أهلاً ${esc(name)} 👋</div>
      <div class="muted" style="font-weight:700;margin-top:2px">هذه نظرة سريعة على عملك اليوم</div>`;
    host.appendChild(greet);

    // ── الإحصاءات ──
    const grid = document.createElement('div');
    grid.className = 'stat-grid';
    host.appendChild(grid);

    let ov = {};
    try { const { data } = await db.rpc('ops_overview'); ov = data || {}; } catch (e) { ov = {}; }
    let tr = {};
    try { const { data } = await db.rpc('treasury_overview'); tr = data || {}; } catch (e) { tr = {}; }
    let rev = {};
    try { const { data } = await db.rpc('revenue_overview'); rev = data || {}; } catch (e) { rev = {}; }
    let app = {};
    try { const { data } = await db.rpc('get_stats_overview'); app = (data && data[0]) || {}; } catch (e) { app = {}; }
    // طلبات الإرجاع والسحب المعلّقة (update23؛ كل جزء حسب صلاحية الموظف) — وقبلها عدد الإرجاع بس من الجدول مباشرة
    let money = {};
    try {
      const { data, error } = await db.rpc('admin_money_pending');
      if (!error && data) money = data;
      else if (error && /PGRST202|42883|could not find the function/i.test((error.message || '') + ' ' + (error.code || ''))
               && MEC.auth.can.canSupportOps) {
        const { count, error: e2 } = await db.from('content_reports').select('id', { count: 'exact', head: true })
          .in('reason', ['refund', 'cancel']).eq('status', 'open');
        if (!e2) money = { refunds_count: count || 0 };
      }
    } catch (e) { money = {}; }

    // مدخول هذا الشهر = مبيع الأكواد + مبيع الدورات (update27). قبل تشغيل الملف منرجع لإيراد الأكواد القديم
    let inc = null;
    if (MEC.auth.can.canFinance && MEC.incomeDates) {
      try {
        const t = MEC.incomeDates.today();
        const { data, error } = await db.rpc('income_report', { p_from: MEC.incomeDates.monthStart(MEC.incomeDates.monthOf(t)), p_to: t });
        if (!error && data && data.ok) inc = data;
      } catch (e) { inc = null; }
    }
    const incCodes = inc ? Number((inc.codes || {}).amount || 0) : 0;
    const incGross = inc ? Number((inc.courses || {}).gross || 0) : 0;
    // حصتنا = حصتنا من الأكواد (بعد خصم الشركاء) + نسبتنا من الدورات
    const incCodesOurs = inc && (inc.codes || {}).ours != null ? Number(inc.codes.ours) : incCodes;
    const incOurs = inc ? incCodesOurs + Number((inc.courses || {}).platform || 0) : 0;

    const monthNet = (inc ? incOurs : Number(rev.month_revenue || 0)) - Number(tr.month_expense || 0);
    const cards = [];
    if (MEC.auth.can.canFinance) {
      cards.push({ c: 'var(--brand)', i: 'wallet', money: true, v: tr.balance || 0, l: 'الرصيد بالصندوق' });
      if (inc) cards.push({ c: 'var(--success)', i: 'pieChart', money: true, v: incCodes + incGross, l: 'مدخول هذا الشهر (أكواد + دورات)', go: 'income' });
      else cards.push({ c: 'var(--success)', i: 'tag', money: true, v: rev.month_revenue || 0, l: 'إيراد الأكواد هذا الشهر' });
      cards.push({ c: 'var(--danger)', i: 'dollar', money: true, v: tr.month_expense || 0, l: 'مصاريف هذا الشهر' });
      cards.push({ c: 'var(--info)', i: 'pieChart', money: true, v: monthNet, l: inc ? 'صافي هذا الشهر (حصتنا − المصاريف)' : 'صافي هذا الشهر' });
    }
    // كم واحد سجّل اليوم (update28) — ضغطة بتفتح صفحة التسجيلات
    if (MEC.auth.can.canSupportOps) {
      try {
        const { data, error } = await db.rpc('signups_report', { p_limit: 0 });
        if (!error && data && data.ok && data.counts) {
          cards.push({ c: 'var(--brand)', i: 'user', v: data.counts.today || 0, l: 'سجّلوا اليوم', go: 'signups' });
          cards.push({ c: 'var(--success)', i: 'calendar', v: data.counts.last7 || 0, l: 'سجّلوا آخر ٧ أيام', go: 'signups' });
        }
      } catch (e) { /* قبل تشغيل الملف: بلا بطاقة */ }
    }
    cards.push({ c: 'var(--info)', i: 'users', v: ov.groups_count || 0, l: 'مجموعات نشطة' });
    cards.push({ c: 'var(--violet)', i: 'user', v: ov.members_count || 0, l: 'طلاب في المجموعات' });
    cards.push({ c: 'var(--warning)', i: 'alert', v: ov.open_problems || 0, l: 'مشاكل مفتوحة' });
    if (app.users_count != null) cards.push({ c: '#0EA5E9', i: 'user', v: app.users_count || 0, l: 'مستخدمو التطبيق' });
    if (app.universities_count != null) cards.push({ c: '#14B8A6', i: 'building', v: app.universities_count || 0, l: 'جامعات في التطبيق' });

    cards.forEach((card) => {
      const el = document.createElement('div');
      el.className = 'stat';
      el.style.setProperty('--c', card.c);
      el.innerHTML = `<div class="ico-box">${icon(card.i)}</div>
        <div class="val">0</div><div class="lbl">${esc(card.l)}</div>`;
      if (card.go) { el.style.cursor = 'pointer'; el.onclick = () => MEC.go(card.go); }
      grid.appendChild(el);
      ui.countUp(el.querySelector('.val'), Math.round(Number(card.v || 0)), { money: card.money, short: card.money });
    });

    // ── مدخول هذا الشهر: الأكواد لحال، والدورات لحال مع نسبتنا منها (ضغطة بتفتح صفحة المدخول) ──
    if (inc) {
      const incPlatform = Number((inc.courses || {}).platform || 0);
      const box = document.createElement('div');
      box.className = 'card pad';
      box.id = 'dash-income';
      box.style.cssText = 'margin-top:16px;border-inline-start:4px solid var(--success);cursor:pointer';
      box.innerHTML = `<div class="row" style="margin-bottom:6px;gap:8px">
          <div class="section-title">مدخول هذا الشهر</div><span class="spacer"></span>
          <span class="muted" style="font-weight:800;font-size:12.5px;display:flex;align-items:center;gap:4px">${icon('eye')}بالأيام والشهر وكل الأوقات</span>
        </div>
        <div style="font-weight:800;font-size:14.5px;line-height:2.1">
          مبيع الأكواد: <b style="color:var(--info)">${esc(fmt.money(incCodes))}</b>
          ${incCodes && incCodesOurs !== incCodes ? `<span class="muted" style="font-size:12.5px">(حصتنا منها ${esc(fmt.money(incCodesOurs))})</span>` : ''}<br>
          الدورات: هيك بايعين <b style="color:var(--info)">${esc(fmt.money(incGross))}</b>
          · وهي نسبتنا منها <b style="color:var(--success)">${esc(fmt.money(incPlatform))}</b><br>
          الصافي إلنا: <b style="color:var(--success);font-size:16px">${esc(fmt.money(incOurs))}</b>
        </div>`;
      box.onclick = () => MEC.go('income');
      host.appendChild(box);
    }

    // ── صف: رسم المبيعات + التنبيهات ──
    const twocol = document.createElement('div');
    twocol.className = 'dash-two';
    twocol.style.marginTop = '18px';
    host.appendChild(twocol);

    // رسم بياني للمبيعات آخر 30 يوم (للمالية)
    const chartCard = document.createElement('div');
    chartCard.className = 'card pad';
    chartCard.innerHTML = `<div class="row" style="margin-bottom:14px"><div><div class="section-title">الدخل والمصاريف — هذه السنة</div></div></div>
      <canvas id="salesChart" height="120"></canvas>`;
    if (MEC.auth.can.canFinance) twocol.appendChild(chartCard);

    // قائمة التنبيهات
    const alerts = document.createElement('div');
    alerts.className = 'card pad';
    alerts.innerHTML = `<div class="section-title" style="margin-bottom:12px">يحتاج انتباهك</div><div id="alerts-list"></div>`;
    twocol.appendChild(alerts);
    renderAlerts(ov, money);

    if (MEC.auth.can.canFinance) drawSalesChart();

    // تحديث الشارات في القائمة
    MEC.setBadge('problems', ov.open_problems);
    MEC.setBadge('publishing', ov.pending_posts);

    // ── آخر النشاطات ──
    const recent = document.createElement('div');
    recent.className = 'card pad';
    recent.style.marginTop = '16px';
    recent.innerHTML = `<div class="section-title" style="margin-bottom:6px">آخر النشاطات</div><div id="recent-list"></div>`;
    host.appendChild(recent);
    renderRecent();
  }

  function renderAlerts(ov, money) {
    const host = document.getElementById('alerts-list');
    const items = [];
    money = money || {};
    const refunds = Number(money.refunds_count || 0), payouts = Number(money.payouts_count || 0);
    if (refunds > 0) items.push({ i: 'refresh', c: 'var(--danger)', t: `${refunds} طلب إرجاع بانتظار القرار`, go: 'refunds' });
    if (money.can_payouts && payouts > 0) items.push({ i: 'wallet', c: 'var(--warning)', t: `${payouts} طلب سحب بانتظار التحويل`, go: 'payouts' });
    if (ov.pending_posts) items.push({ i: 'megaphone', c: 'var(--brand)', t: `${ov.pending_posts} منشور بانتظار موافقتك`, go: 'publishing' });
    if (ov.open_problems) items.push({ i: 'alert', c: 'var(--danger)', t: `${ov.open_problems} مشكلة مفتوحة`, go: 'problems' });
    if (MEC.auth.can.canFinance && ov.pending_salaries) items.push({ i: 'wallet', c: 'var(--warning)', t: `${ov.pending_salaries} راتب غير مدفوع`, go: 'salaries' });
    if (!items.length) { host.innerHTML = `<div class="muted" style="padding:14px 0;font-weight:700">كل شيء على ما يرام ✨</div>`; return; }
    host.innerHTML = items.map((it) => `
      <div class="list-row" style="cursor:pointer" data-go="${it.go}">
        <span style="color:${it.c}">${icon(it.i)}</span>
        <span style="font-weight:800;font-size:13.5px">${esc(it.t)}</span>
        <span class="spacer"></span><span class="muted">${icon('chevron')}</span>
      </div>`).join('');
    host.querySelectorAll('[data-go]').forEach((r) => r.onclick = () => MEC.go(r.dataset.go));
  }

  async function renderRecent() {
    const host = document.getElementById('recent-list');
    try {
      const { data } = await db.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(10);
      if (!data || !data.length) { host.innerHTML = `<div class="muted" style="padding:14px 0;font-weight:700">لا يوجد نشاط بعد</div>`; return; }
      // أسماء الموظفين
      const ids = [...new Set(data.map((d) => d.staff_id).filter(Boolean))];
      let names = {};
      if (ids.length) { const { data: st } = await db.from('staff').select('id,full_name').in('id', ids); (st || []).forEach((s) => names[s.id] = s.full_name); }
      const ACT = { create: 'أضاف', update: 'عدّل', delete: 'حذف', login: 'سجّل دخول', logout: 'سجّل خروج' };
      // باقي الأسماء (وافق/رفض، إرجاع/سحب أرباح/شراء…) من سجل النشاط (activity.js)
      const L = MEC.activityLabels || {};
      const actName = (a) => ACT[a] || (L.act && L.act(a)) || a;
      const entName = (e) => (L.ent && L.ent(e)) || e || '';
      host.innerHTML = data.map((d) => `
        <div class="list-row">
          <span class="dot"></span>
          <span style="font-weight:800;font-size:13px">${esc(names[d.staff_id] || 'موظف')}</span>
          <span class="muted" style="font-weight:700;font-size:13px">${esc(actName(d.action))} ${esc(entName(d.entity))}</span>
          <span class="spacer"></span>
          <span class="muted" style="font-size:12px">${fmt.ago(d.created_at)}</span>
        </div>`).join('');
    } catch (e) { host.innerHTML = `<div class="muted" style="padding:14px 0">—</div>`; }
  }

  async function drawSalesChart() {
    if (typeof Chart === 'undefined') return;
    const ctx = document.getElementById('salesChart');
    if (!ctx) return;
    let months = [];
    try { const { data } = await db.rpc('treasury_year'); months = data || []; } catch (e) { months = []; }
    const M = ['ك٢', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'ت١', 'ت٢', 'ك١'];
    const labels = months.map((m) => M[m.month - 1] || m.month);
    new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: 'مبيعات الأكواد', data: months.map((m) => Number(m.code_income || 0)), backgroundColor: '#10B981', borderRadius: 6 },
          { label: 'مصاريف', data: months.map((m) => Number(m.expense || 0)), backgroundColor: '#EF4444', borderRadius: 6 },
        ],
      },
      options: { plugins: { legend: { labels: { font: { family: 'Cairo' } } } }, scales: { x: { grid: { display: false }, ticks: { font: { family: 'Cairo', size: 10 } } }, y: { grid: { color: 'rgba(148,163,184,.15)' }, ticks: { font: { family: 'Cairo' } } } }, maintainAspectRatio: false },
    });
  }

  MEC.register('dashboard', { title: 'لوحة القيادة', render });
})();
