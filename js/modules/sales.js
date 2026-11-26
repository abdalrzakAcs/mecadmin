/* المبيعات والأرباح: مبيعات + مصاريف + ملخّص */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  let tab = 'sales';

  async function render(host) {
    host.innerHTML = '';
    // ملخّص الشهر
    const sum = document.createElement('div');
    sum.className = 'stat-grid';
    sum.style.marginBottom = '18px';
    host.appendChild(sum);
    try {
      const { data } = await db.rpc('ops_overview');
      const ov = data || {};
      const profit = Number(ov.sales_total || 0) - Number(ov.refunds_total || 0) - Number(ov.expenses_total || 0);
      [['var(--success)', 'dollar', ov.sales_total, 'مبيعات الشهر'],
       ['var(--danger)', 'wallet', ov.expenses_total, 'مصاريف الشهر'],
       ['var(--brand)', 'trending', profit, 'صافي الربح']].forEach(([c, i, v, l]) => {
        const el = document.createElement('div'); el.className = 'stat'; el.style.setProperty('--c', c);
        el.innerHTML = `<div class="ico-box">${icon(i)}</div><div class="val">0</div><div class="lbl">${l}</div>`;
        sum.appendChild(el); ui.countUp(el.querySelector('.val'), Math.round(Number(v || 0)), { money: true });
      });
    } catch (e) {}

    // تبويبات
    const tabs = document.createElement('div'); tabs.className = 'tabs';
    [['sales', 'المبيعات'], ['expenses', 'المصاريف']].forEach(([k, l]) => {
      const t = document.createElement('div'); t.className = 'tab' + (tab === k ? ' active' : ''); t.textContent = l;
      t.onclick = () => { tab = k; render(host); }; tabs.appendChild(t);
    });
    host.appendChild(tabs);
    const box = document.createElement('div'); host.appendChild(box);
    (tab === 'sales' ? salesCrud() : expensesCrud()).render(box);
  }

  function salesCrud() {
    return MEC.crud({
      table: 'sales', singular: 'عملية بيع', addLabel: 'تسجيل عملية',
      search: ['description', 'method'], searchPlaceholder: 'بحث…',
      order: { col: 'occurred_at', asc: false },
      afterLoad: () => MEC.loadStaffMap(),
      columns: [
        { key: 'occurred_at', label: 'التاريخ', render: (r) => fmt.date(r.occurred_at) },
        { key: 'description', label: 'البيان', render: (r) => `<b>${esc(r.description || '—')}</b>` },
        { key: 'amount', label: 'المبلغ', render: (r) => `<b style="color:${r.type === 'refund' ? 'var(--danger)' : 'var(--success)'}">${r.type === 'refund' ? '-' : ''}${fmt.money(r.amount, r.currency)}</b>` },
        { key: 'type', label: 'النوع', render: (r) => ui.badge(r.type === 'refund' ? 'استرجاع' : 'بيع', r.type === 'refund' ? 'red' : 'green') },
        { key: 'method', label: 'الطريقة', render: (r) => esc(r.method || '—') },
        { key: 'staff_id', label: 'الموظف', render: (r) => esc(MEC.staffName(r.staff_id)) },
      ],
      fields: async () => ([
        { name: 'description', label: 'البيان', required: true, full: true, placeholder: 'اشتراك مادة الكيمياء…' },
        { name: 'amount', label: 'المبلغ', type: 'number', required: true },
        { name: 'currency', label: 'العملة', value: MEC.config.CURRENCY },
        { name: 'type', label: 'النوع', type: 'select', options: [{ value: 'sale', label: 'بيع' }, { value: 'refund', label: 'استرجاع' }] },
        { name: 'method', label: 'طريقة الدفع', placeholder: 'كاش / تحويل…' },
        { name: 'occurred_at', label: 'التاريخ', type: 'date' },
        { name: 'group_id', label: 'المجموعة (اختياري)', type: 'select', options: await MEC.opts.groups(true) },
        { name: 'customer_id', label: 'العميل (اختياري)', type: 'select', options: await MEC.opts.customers(true) },
      ]),
      beforeSave: (v) => { if (!v.staff_id) v.staff_id = MEC.auth.user.id; if (!v.occurred_at) v.occurred_at = new Date().toISOString(); return v; },
      formSize: 'lg',
      empty: { icon: 'dollar', title: 'لا توجد عمليات بيع بعد', sub: 'سجّل أول عملية بيع' },
    });
  }

  function expensesCrud() {
    return MEC.crud({
      table: 'expenses', singular: 'مصروف', addLabel: 'تسجيل مصروف',
      search: ['description', 'category'], searchPlaceholder: 'بحث…',
      order: { col: 'occurred_at', asc: false },
      canWrite: () => MEC.auth.can.canFinance,
      columns: [
        { key: 'occurred_at', label: 'التاريخ', render: (r) => fmt.date(r.occurred_at) },
        { key: 'description', label: 'البيان', render: (r) => `<b>${esc(r.description || '—')}</b>` },
        { key: 'category', label: 'التصنيف', render: (r) => r.category ? ui.badge(r.category, 'blue') : '—' },
        { key: 'amount', label: 'المبلغ', render: (r) => `<b style="color:var(--danger)">${fmt.money(r.amount, r.currency)}</b>` },
      ],
      fields: () => ([
        { name: 'description', label: 'البيان', required: true, full: true },
        { name: 'amount', label: 'المبلغ', type: 'number', required: true },
        { name: 'currency', label: 'العملة', value: MEC.config.CURRENCY },
        { name: 'category', label: 'التصنيف', placeholder: 'إعلانات / رواتب / استضافة…' },
        { name: 'occurred_at', label: 'التاريخ', type: 'date' },
      ]),
      beforeSave: (v) => { if (!v.staff_id) v.staff_id = MEC.auth.user.id; if (!v.occurred_at) v.occurred_at = new Date().toISOString(); return v; },
      empty: { icon: 'wallet', title: 'لا توجد مصاريف بعد' },
    });
  }

  MEC.register('sales', { title: 'المبيعات والأرباح', render });
})();
