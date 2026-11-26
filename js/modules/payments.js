/* المبيعات: يدوي (يضيفه الدعم) + تلقائي (من cash_incomes) + مقارنة */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  const MONTHS = ['ك٢', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'ت١', 'ت٢', 'ك١'];
  let tab = 'manual';

  // CRUD للمبيعات اليدوية (جدول sales)
  function manualCrud() {
    return MEC.crud({
      table: 'sales', singular: 'دفعة يدوية', addLabel: 'تسجيل دفعة',
      search: ['description', 'method'], searchPlaceholder: 'بحث…',
      order: { col: 'occurred_at', asc: false },
      afterLoad: () => MEC.loadStaffMap(),
      columns: [
        { key: 'occurred_at', label: 'التاريخ', render: (r) => fmt.date(r.occurred_at) },
        { key: 'description', label: 'الطالب / البيان', render: (r) => `<b>${esc(r.description || '—')}</b>` },
        { key: 'amount', label: 'المبلغ', render: (r) => `<b style="color:var(--success)">${fmt.money(r.amount)}</b>` },
        { key: 'method', label: 'الطريقة', render: (r) => esc(r.method || '—') },
        { key: 'staff_id', label: 'سجّلها', render: (r) => esc(MEC.staffName(r.staff_id)) },
      ],
      fields: async () => ([
        { name: 'description', label: 'اسم الطالب / البيان', required: true, full: true },
        { name: 'amount', label: 'المبلغ', type: 'number', required: true },
        { name: 'method', label: 'طريقة الدفع', placeholder: 'كاش / تحويل…' },
        { name: 'occurred_at', label: 'التاريخ', type: 'date' },
        { name: 'group_id', label: 'المجموعة (اختياري)', type: 'select', options: await MEC.opts.groups(true) },
      ]),
      beforeSave: (v) => { v.type = 'sale'; v.staff_id = MEC.auth.user.id; if (!v.occurred_at) v.occurred_at = new Date().toISOString(); return v; },
      formSize: 'lg',
      empty: { icon: 'dollar', title: 'لا توجد دفعات يدوية بعد', sub: 'سجّل أول دفعة استلمتها من طالب' },
    });
  }

  async function render(host) {
    host.innerHTML = '';
    const finance = MEC.auth.can.canFinance;

    // ملخّص المقارنة (للمالية فقط)
    if (finance) {
      const sum = document.createElement('div'); sum.className = 'card pad'; sum.style.marginBottom = '16px';
      sum.innerHTML = `<div class="section-title" style="margin-bottom:12px">مقارنة المبيعات — يدوي مقابل تلقائي (${new Date().getFullYear()})</div><canvas id="cmpChart" height="90"></canvas><div id="cmpTot" class="row" style="gap:14px;margin-top:12px;flex-wrap:wrap"></div>`;
      host.appendChild(sum);
      drawCompare();
    }

    // تبويبات
    const tabs = document.createElement('div'); tabs.className = 'tabs';
    const items = [['manual', 'يدوي']];
    if (finance) items.push(['auto', 'تلقائي']);
    items.forEach(([k, l]) => { const t = document.createElement('div'); t.className = 'tab' + (tab === k ? ' active' : ''); t.textContent = l; t.onclick = () => { tab = k; render(host); }; tabs.appendChild(t); });
    if (finance) host.appendChild(tabs);

    const box = document.createElement('div'); host.appendChild(box);
    if (tab === 'auto' && finance) autoList(box);
    else manualCrud().render(box);
  }

  async function drawCompare() {
    let rows = [];
    try { const { data, error } = await db.rpc('payments_compare'); if (error) throw error; rows = data || []; }
    catch (e) { const c = document.getElementById('cmpTot'); if (c) c.innerHTML = `<span class="muted">${esc(MEC.humanError(e))} — شغّل update2.sql</span>`; return; }
    const man = rows.reduce((s, r) => s + Number(r.manual || 0), 0);
    const auto = rows.reduce((s, r) => s + Number(r.auto || 0), 0);
    const tot = document.getElementById('cmpTot');
    if (tot) tot.innerHTML = `<div class="card" style="padding:10px 14px">${ui.badge('يدوي', 'blue')} <b>${fmt.money(man)}</b></div>
      <div class="card" style="padding:10px 14px">${ui.badge('تلقائي', 'green')} <b>${fmt.money(auto)}</b></div>
      <div class="card" style="padding:10px 14px">${ui.badge('الفرق', auto - man >= 0 ? 'amber' : 'red')} <b>${fmt.money(auto - man)}</b></div>`;
    if (typeof Chart === 'undefined') return;
    const ctx = document.getElementById('cmpChart'); if (!ctx) return;
    new Chart(ctx, {
      type: 'bar',
      data: { labels: rows.map((r) => MONTHS[r.month - 1]), datasets: [
        { label: 'يدوي', data: rows.map((r) => Number(r.manual || 0)), backgroundColor: '#3B82F6', borderRadius: 6 },
        { label: 'تلقائي', data: rows.map((r) => Number(r.auto || 0)), backgroundColor: '#10B981', borderRadius: 6 },
      ]},
      options: { plugins: { legend: { labels: { font: { family: 'Cairo' } } } }, scales: { x: { grid: { display: false }, ticks: { font: { family: 'Cairo', size: 10 } } }, y: { grid: { color: 'rgba(148,163,184,.15)' }, ticks: { font: { family: 'Cairo' } } } }, maintainAspectRatio: false },
    });
  }

  async function autoList(box) {
    ui.loading(box);
    try {
      const { data, error } = await db.rpc('subscriptions_list', { p_limit: 200 });
      if (error) throw error;
      const rows = data || [];
      box.innerHTML = '';
      const note = document.createElement('div'); note.className = 'muted'; note.style.cssText = 'font-weight:700;font-size:13px;margin-bottom:12px'; note.textContent = 'مقبوضات تلقائية من نظام الاشتراكات (cash_incomes) — للقراءة والمقارنة.';
      box.appendChild(note);
      if (!rows.length) { box.appendChild(ui.emptyState({ icon: 'dollar', title: 'لا توجد مقبوضات تلقائية' })); return; }
      box.appendChild(ui.table({
        columns: [
          { key: 'at', label: 'التاريخ', render: (r) => fmt.date(r.at) },
          { key: 'amount', label: 'المبلغ', render: (r) => `<b style="color:var(--success)">${fmt.money(r.amount)}</b>` },
          { key: 'source', label: 'المصدر', render: (r) => esc(r.source || '—') },
          { key: 'library_name', label: 'الجهة', render: (r) => r.library_name ? ui.badge(r.library_name, 'blue') : '—' },
          { key: 'code_desc', label: 'الوصف', render: (r) => esc(r.code_desc || r.note || '—') },
        ],
        rows,
      }));
    } catch (e) { box.innerHTML = ''; box.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) })); }
  }

  MEC.register('payments', { title: 'المبيعات', render });
})();
